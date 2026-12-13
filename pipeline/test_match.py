import json
from pathlib import Path

import export_cards
from match import Matcher, norm_num
from settings import LOT_WORDS

ROOT = Path(__file__).resolve().parent.parent
J = json.loads((ROOT / "public" / "cards.json").read_text())
SETS = [{"id": s["id"], "name": s["name"], "code": s["code"]} for s in J["sets"]]
CARDS = [{"id": f"{c['s']}:{c['n']}", "set_id": c["s"], "number": c["n"], "name": c["name"],
          "printings": c["v"], "editions": [e for e in c["ed"] if e]} for c in J["cards"]]
M = Matcher(CARDS, SETS)


def m(title):
    r = M.match(title, LOT_WORDS)
    return r and (r[0]["id"], r[1], r[3], r[4])


def test_norm():
    assert norm_num("naruto n064 kakashi") == "N-064"
    assert norm_num("J 1002") == "J-1002"
    assert norm_num("N-US-12") == "N-US-012"
    assert norm_num("PR US 5") == "PRUS005"


def test_basic_match():
    cid, conf, printing, ed = m("Naruto CCG Naruto Uzumaki N-001 1st Edition Path to Hokage Diamond Foil")
    assert cid == "1:N-001" and conf >= 0.85 and printing == "Diamond foil" and ed == "1st Edition"


def test_wrong_name_rejected():
    assert m("Naruto CCG Gaara N-001 rare") is None


def test_lots_and_multi_card_skipped():
    assert m("Naruto CCG lot of 50 cards N-001") is None
    assert m("Naruto CCG N-001 Naruto Uzumaki + N-002 Sasuke Uchiha") is None


def test_grades_not_numbers():
    assert norm_num("PSA 10 GEM MINT CGC 9") is None


def test_export_keeps_format():
    sets = [{"id": "1", "name": "X", "code": None, "released": None, "foils": [], "first_edition": "Yes",
             "unlimited": "Yes", "notes": None, "card_count": 1, "rarity_counts": {"Rare": 1, "Common": 2},
             "kind": "Main", "sort": 0, "source": "RetroTCG"}]
    cards = [{"id": "1:N-001", "set_id": "1", "number": "N-001", "name": "A", "type": "Ninja", "rarity": "Rare",
              "rarity_code": "R", "printings": ["Normal"], "editions": [], "note": None, "sort": 0}]
    scans = [{"id": 1, "card_id": "1:N-001", "public": True, "quality": "placeholder", "printing": "Normal",
              "image_url": "storage:scans/ebay/1_N-001/9.jpg"},
             {"id": 2, "card_id": "1:N-001", "public": True, "quality": "slab", "printing": "Normal",
              "image_url": "storage:scans/psa/1.jpg"},
             {"id": 3, "card_id": "1:N-001", "public": False, "quality": "clean", "image_url": "x"}]
    out = export_cards.build(sets, cards, scans, lambda p: "U/" + p)
    assert out["sets"][0]["rar"] == {"Common": 2, "Rare": 1} and out["sets"][0]["code"] == ""
    assert out["cards"][0]["ed"] == [""] and out["cards"][0]["img"] == "U/psa/1.jpg"
    assert list(out["cards"][0]) == ["s", "n", "name", "t", "r", "src", "v", "ed", "img"]


def test_bare_number_needs_full_name():
    r = M.match("Naruto CCG The Third Hokage 968 S19 1st Edition Super Rare Foil", LOT_WORDS, allow_bare=True)
    assert r and r[0]["id"] == "19:N-968" and r[4] == "1st Edition"
    assert M.match("Naruto CCG 2006 Bandai Kakashi Hatake card", LOT_WORDS, allow_bare=True) is None
    assert M.match("Naruto CCG The Third Hokage 968", LOT_WORDS) is None     # off unless asked


def test_a05_display_without_card_skipped():
    assert m("Naruto CCG Naruto Uzumaki N-001 acrylic display stand card not included") is None
    assert m("Naruto CCG Naruto Uzumaki N-001 display case only") is None


def test_a05_japanese_skipped():
    assert m("PSA 10 Naruto Uzumaki #N001 Naruto Shippuden S1 Japanese Gem Mint Card 2007") is None
    assert m("Naruto TCG Uzumaki Naruto N-325 2005 Japanese Naruto CCG TCG") is None
    assert M.match("Naruto ccg Legacy of the Hero 117 Promo Japanese Text Diamond Foil Nm/Lp", LOT_WORDS, allow_bare=True) is None
    assert m("Naruto Card Game Naruto Shinobi-19 UR N-019 FOIL 1st Set Bandai 2002 JP") is None
    assert m("Naruto Uzumaki PR忍-1 (PR-1) NARUTO Card Game Japan Bandai TCG Promo Vintage") is None
    assert M.match("Naruto CCG Playing Possum Jutsu 術 167 Wavy Foil 1st Edition First LP", LOT_WORDS, allow_bare=True)[0]["id"] == "6:J-167"


def test_untouchables_alt_art_goes_to_tin():
    cid, conf, _, _ = m("Ino Yamanaka Naruto TCG Alternate Art Alt PROMO N-531 Stranger? CCG Card")
    assert cid == "T2:N-531" and conf >= 0.85
    cid, _, _, _ = m("Naruto CCG Kisame Hoshigaki N-324 Alt Art Untouchables tin")
    assert cid == "T2:N-324"
    r = m("Naruto CCG Ino Yamanaka N-531 1st Edition Fateful Reunion")
    assert r and r[0] == "13:N-531"


def test_printed_number_twins():
    # PR025B / PR018B / PR026B are Jonin labels; eBay titles use the printed number, so the name decides.
    assert m("Bandai Naruto CCG Sasuke Uchiha & Kakashi Hatake PR025 Promo Foil English 2002")[0] == "P:PR025B"
    assert m("Naruto CCG Sasuke Uchiha & Kakashi Hatake PR-025 Holo Ninja Card 2006 Vintage")[0] == "P:PR025B"
    assert m("Naruto CCG Sasuke Uchiha & Kakashi Hatake PR 025 Foil LP")[1] >= 0.85
    assert m("To the Same Place PR025 Promotional Cards Mission Naruto CCG Bandai")[0] == "P:PR025"
    assert m("Naruto CCG PR018 \"Naruto vs Sasuke\" Hologram Card 2002 English Sealed!!")[0] == "P:PR018"
    assert m("Naruto Collectible Card Game: The Tactic Against Sharingan Eye PR 026 Holo Promo")[0] == "P:PR026"
    assert m("Rock Lee & Might Guy PR 024 Foil Promo Naruto CCG Light Play")[0] == "P:PR024B"


# Dec 13: Kiba Inuzuka N-US010 showed 1 live listing of ~30 on eBay. Most titles write the number without its N.
KIBA_TITLES = [
    "Naruto Ccg Kiba Inuzuka US010 Diamond Foil 1st Edition DMG Bandai Vintage",
    "Naruto Ccg Kiba Inuzuki us010 Standard Promo Version Mint R1/1",       # typo in the name
    "Naruto CCG Diamond Holo 1st ED Ninja Card - Kiba Inuzuka US010 (English)",
    "2006 Naruto CCG: Ninja Clash Naruto CCG Kiba Inuzuka US010 NM",
    "Naruto #US010 Kiba Inuzuka CCG Card Game",
    "NARUTO CCG KIBA INUZUKA RARE US10 WAVY FOIL MAN BEAST CLONE 1st Ed",
    "Naruto CCG Kiba Inuzuka US-010 Rare 1st Edition 2007 NM",
    "Kiba Inuzuka - N-US010 - Common - 1st Edition - Eternal Rivalry",
]


def test_bare_us_number_finds_the_card():
    for t in KIBA_TITLES:
        r = M.match(t, LOT_WORDS, allow_bare=True)
        assert r and r[0]["id"] == "6:N-US-010", t
    assert M.match(KIBA_TITLES[0], LOT_WORDS)[3] == "Diamond foil"


def test_bare_us_needs_the_name():
    assert M.match("Naruto CCG US010 Diamond Foil 1st Edition", LOT_WORDS, allow_bare=True) is None
    assert M.match("Naruto CCG Kiba US010 Foil", LOT_WORDS, allow_bare=True) is None       # half the name
    assert M.match("Naruto CCG Kibo Inuzuka US010", LOT_WORDS, allow_bare=True) is None    # short words need exact spelling
