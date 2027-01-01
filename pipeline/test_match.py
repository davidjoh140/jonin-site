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


def test_r_promos_go_to_the_r_card():
    # real titles that were filed under PR005 / PR009 (Dec 22)
    assert m("Shonen Jump's Naruto CCG Naruto Uzumaki PR 005R 1st Edition Promo English (2002)")[0] == "P:PR005R"
    assert m("Naruto CCG Naruto Uzumaki PR005R Diamond Foil Promo Card")[::2] == ("P:PR005R", "Diamond foil")
    assert m("Naruto CCG Kakashi Hatake Ninja Card PR 009R English 2002 Regular 6/3 1st Ed")[0] == "P:PR009R"
    assert m("Naruto Uzumaki Naruto CCG Promo Card PR-005 1st Edition 2002 English")[0] == "P:PR005"
    assert m("Kakashi Hatake PR009 Rare Promo Naruto CCG")[0] == "P:PR009"


def test_r_card_with_only_foil_in_the_list_needs_the_foil_in_the_title():
    # Own card list, so adding versions to a real card can't break this (it runs before every price sweep).
    def r(printings, title):
        cards = [dict(c, printings=printings) if c["id"] == "P:PR007R" else c for c in CARDS]
        return Matcher(cards, SETS).match(title, LOT_WORDS)[0]["id"]
    plain, foil = "Naruto CCG - Sakura Haruno PR 007R - Non-Foil Promo Card", "Naruto CCG Sakura Haruno PR 007R Diamond Foil Promo"
    assert r(["Diamond foil"], plain) == "P:PR007" and r(["Diamond foil"], foil) == "P:PR007R"
    assert r(["Promo", "Diamond foil"], plain) == "P:PR007R" and r(["Promo", "Diamond foil"], foil) == "P:PR007R"
    assert r(["Promo", "Diamond foil"], "Naruto CCG Sakura Haruno PR007 Shonen Jump Promo Card") == "P:PR007"


def test_bare_us_number_finds_the_card():
    for t in KIBA_TITLES:
        r = M.match(t, LOT_WORDS, allow_bare=True)
        assert r and r[0]["id"] == "6:N-US-010", t
    assert M.match(KIBA_TITLES[0], LOT_WORDS)[3] == "Diamond foil"


def test_bare_us_needs_the_name():
    assert M.match("Naruto CCG US010 Diamond Foil 1st Edition", LOT_WORDS, allow_bare=True) is None
    assert M.match("Naruto CCG Kiba US010 Foil", LOT_WORDS, allow_bare=True) is None       # half the name
    assert M.match("Naruto CCG Kibo Inuzuka US010", LOT_WORDS, allow_bare=True) is None    # short words need exact spelling


# Dec 13 title survey (60 random cards): real single cards the matcher missed.
OTHER_WAYS = [
    ("11:J-375", "Shadow Possession Jutsu #375 - Naruto CCG Bandai 2002 Common Light Play"),
    ("23:M-823", "Naruto CCG - #823 - The Man Who Died Twice - 1st Edition - Uncommon"),
    ("21:M-761", "Naruto Ccg Passing Fates N-761 Lp 1st Edition Foil Bandai Vintage"),   # wrong letter
    ("7:N-C-004", "Naruto CCG Shikamaru Nara C004 - Common - 1st Edition LP"),
    ("27:C-060", "NARUTO CCG TCG: Madara Uchiha N060"),
    ("P:PRUS008", "Naruto CCG, Gaara of the Desert, us008, MP, Foil"),
    ("3:J-108", "Naruto Card Game Jutsu-108 Rare Byakugan"),
    ("21:N-1129", "Bandai Naruto CCG Sasuke Uchiha Ninja S21 #1129 2007 English"),
    ("2:N-046", "Naruto CCG Naruto Uzumaki 046 Wavy Foil"),                       # reprint told apart by foil
]


def test_number_written_another_way():
    for cid, t in OTHER_WAYS:
        r = M.match(t, LOT_WORDS, allow_bare=True)
        assert r and r[0]["id"] == cid, t


def test_another_way_still_needs_name_and_one_card():
    assert M.match("Naruto CCG #375 Common Light Play", LOT_WORDS, allow_bare=True) is None
    assert M.match("Naruto CCG Kidomaru, Jirobo, Sakon, N-148, N-149,N-150 1st Edition LP", LOT_WORDS, allow_bare=True) is None
    assert M.match("Naruto Kayou Naruto Uzumaki NR-UR-046 Holo Trading Card", LOT_WORDS, allow_bare=True) is None
    assert M.match("2026 Kayou NREA01 EN Shikamaru Nara #002LS SP TGA Gem Mint 10", LOT_WORDS, allow_bare=True) is None


# Dec 16: the Organized Play winner promo of Itachi Uchiha N-1511 shares number and name with the Avenger's Wrath card.
def test_promo_twin_goes_to_promo_card():
    for t in ['Naruto CCG "Itachi Uchiha" 1st Place Winner Foil Promo Card (N-1511) Bandai',
              "Naruto CCG Itachi Uchiha 1ST PLACE WINNER Foil Promo Card (N-1511)",
              "Itachi Uchiha 1511 1st Place Tournament Winner promo Bandai Naruto Card CCG",
              "BGS 9.5 Itachi Uchiha 1511 1st Place Tournament Winner Bandai Naruto Card CCG",
              "2012 Naruto CCG Itachi Uchiha S26 N1511 Promo Foil Organized Play PSA 9",
              "2012 Bandai Naruto CCG | ITACHI UCHIHA #N1511 S26 Winner| PSA 10 | LOW POP"]:
        r = M.match(t, LOT_WORDS, allow_bare=True)
        assert r and r[0]["id"] == "P:N-1511", t
    for t in ["Naruto CCG Itachi Uchiha N-1511 Avenger's Wrath Rare Flat Foil NM",
              "Itachi Uchiha - N-1511 - Rare - Unlimited Edition Avenger's Wrath NM/LP - Naruto",
              "Naruto CCG TCG Bandai Itachi Uchiha 1511 FOIL Near Mint S26"]:
        r = M.match(t, LOT_WORDS, allow_bare=True)
        assert r and r[0]["id"] == "26:N-1511", t


# Dec 16 cleanup: promo twins sorted by David. (title, card it belongs to)
PROMO_TWIN_CASES = [
    ("Might Guy (1456) (S25) - Promo Foil - English Naruto TCG", "P:N-1456"),
    ("Naruto CCG Might Guy (The Blue Beast) 1456 Full Art Foil (LP/NM)", "P:N-1456"),
    ("Bandai Naruto CCG Might Guy 1456 Kage Summit Super Rare Foil English 2007 NM", "P:N-1456"),
    ("Naruto CCG FOIL Might Guy (The Blue Beast) 1456 m/nm / unplayed", "P:N-1456"),
    ("PSA 9 Might Guy 1456 Foil Bandai Naruto Card CCG", "P:N-1456"),
    ("Might Guy 1456 Naruto Bandai CCG Card Kage Summit", "25:N-1456"),
    ("Shikamaru Nara 1494 S26 Promo Foil Avengers Wrath Naruto Ccg", "P:N-1494"),
    ("2012 Naruto CCG Series 26: Avenger's Wrath Organized Play Shikamaru Nara #N1494 PSA 9 MINT", "P:N-1494"),
    ('Naruto CCG "Sakura Haruno & Tsunade" Foil GenCon Indy Promo Card (N-685) Bandai', "P:N-685"),
    ("Naruto CCG Sakura Haruno & Tsunade Alt Foil GenCon Indy Promo Card N-685 Bandai", "P:N-685"),
    ("Sakura Haruno & Tsunade N685 Naruto CCG FOIL Super Rare LP", "15:N-685"),
    ("Naruto Ccg Sakura Haruno And Tsunade N-685 Lp 1st Edition Super Rare Bandai...", "15:N-685"),
    ("Naruto Bandai CCG TCG  - Sakura Haruno Foil Full Art 1413 Cherry Blossom NM", "P:N-1413"),
    ("Naruto Ccg Sakura Haruno 1413 S24 Sages Legacy Promo Foil", "P:N-1413"),
    ("Naruto Ccg Sakura Haruno N-120 Lp Wavy Foil Gold Text Bandai Vintage", "P:N-120"),
    ("Naruto CCG Sakura Haruno N-120 -Promo Wavy Foil Uncommon Vintage Bandai", "3:N-120"),
    ("Naruto Uzumaki 046 Bandai Naruto CCG Promo Card Wavy Foil NM", "2:N-046"),
    ("Naruto CCG Naruto Uzumaki N-046 Wavy Foil Coils of the Snake Bandai Vintage LP", "2:N-046"),
    ("Naruto ccg Ointment 102 (Hinata) Wavy Foil Promo Nm/Lp", "P:M-102"),
    ("Naruto CCG Ointment 102 Curse of the Sand Common LP English 1st Edition", "3:M-102"),
    ("2007 Naruto CCG: Revenge and Rebirth 1st Edition High-Speed Body #M138", "4:M-138"),
]


def test_promo_twin_cases():
    bad = []
    for t, want in PROMO_TWIN_CASES:
        r = M.match(t, LOT_WORDS, allow_bare=True)
        got = r and r[0]["id"]
        if got != want:
            bad.append((t, want, got))
    assert not bad, bad


# Dec 31: another game's promo codes end in a number that looks like a Bandai promo (NREA-PR-001 -> PR001).
def test_other_game_promo_codes_are_not_bandai_promos():
    for t in ["Naruto Boruto Boruto Uzumaki Hologram Promo Trading Card PR NREA-PR-001",
              "Naruto Konan PR Non-Sport Trading Card Card Stock NRSA-PR-001",
              "Bolt Naruto Pr Nrea-Pr-001 English Version Earth Scroll",
              "Naruto Boruto Uzumaki Nrea-Earth Scroll Pr 001 Overseas Excl. Bx. Topper PSA 10",
              "CGC 10 PRISTINE 2026 Naruto ENG Boruto&Naruto Uzumaki NREA-PR-001 PR(1)",
              "NRSA-PR-005 - Naruto Uzumaki PR Promo Card"]:
        assert M.match(t, LOT_WORDS, allow_bare=True) is None, t
    for t in ["Naruto CCG Naruto Uzumaki PR-001 NM", "Bandai Naruto CCG Naruto Uzumaki PR-001 Promo Foil 2002 English LP",
              "NR Naruto CCG Naruto Uzumaki PR001 Promo"]:
        r = M.match(t, LOT_WORDS, allow_bare=True)
        assert r and r[0]["id"] == "P:PR001", t


def bare(title):
    r = M.match(title, LOT_WORDS, allow_bare=True)
    return r and r[0]["id"]


def test_tournament_pack_reprints():
    """TP1 reprints carry the original card's number; the title's TP1 / chibi decides (David, Jan 1 2027)."""
    assert bare("SUPER RARE Vintage Bandai Naruto CCG Naruto Chibi Foil TP1 N019 1st Edition NM! Uzumaki") == "TP1:N-019b"
    assert bare("Naruto Ccg Naruto Uzumaki 019 Lp-Mp 1st Edition Chibi Non Foil Rainbow Text") == "TP1:N-019b"
    assert bare("Danzo - N-600 - Rare - 1st Edition Tournament pack 1 NM/LP - Naruto") == "TP1:N-600b"
    assert bare("Kakashi Hatake - 333 - 1st Edition - Tournament Pack1 - Naruto") == "TP1:N-333b"
    assert bare("Naruto CCG Shikamaru Nara Flexibility Super Rare 1st Edition Card US015 Tp1") == "TP1:N-US-015b"
    # no TP1 and no chibi: still the original
    assert bare("Naruto CCG N-019 Naruto Uzumaki Super Rare Unlimited Foil") == "1:N-019"
    assert bare("Naruto CCG, Naruto Uzumaki, 019, 1st Edition, MP, Foil") == "1:N-019"
    assert bare("Naruto CCG Shikamaru Nara US015 1st Edition") == "6:N-US-015"
    # TP1 and TP2 share cards; the pack named decides
    assert bare("2007 Tournament Pack 1 Naruto CCG Hinata Hyuga 879 NM") == "TP1:N-879"
    assert bare("Naruto CCG Hinata Hyuga N-879 TP2 1st Edition") == "TP2:N-879"
    assert bare("Naruto CCG GenCon \"Sakura Haruno (N-419)\" SJC Chibi Promo Ninja Card Bandai") == "P:N-419-GENCON"
    assert bare("Bandai Naruto CCG TP2 Zabuza Momochi N875 1st Ed PSA Graded Foil POP 1") == "TP2:N-875"
    # no letter, no set and no TP1: can't tell, so it isn't guessed (a Japanese Kizuna promo is also "#019 Naruto")
    assert bare("2008 NARUTO CCG KIZUNA GET CAMPAIGN #019 NARUTO UZUMAKI/SASUKE UCHIHA PSA 10") is None
    assert bare("2012 NARUTO SHIPPUDEN CCG TOURNAMENT PACK SERIES 4 #N711 OBITO UCHIHA BGS 8.5") == "TP4:N-711"


def test_gen_con_and_set_27_reprints():
    extra = [{"id": f"P:{n}", "set_id": "P", "number": n, "name": nm, "printings": ["Promo"], "editions": []}
             for n, nm in (("N-419-GENCON", "Sakura Haruno"), ("N-548-GENCON", "Sasuke Uchiha"))] + \
            [{"id": "27:N-912", "set_id": "27", "number": "N-912", "name": "Gama", "printings": ["Normal"], "editions": ["Unlimited"]}]
    have = {c["id"] for c in extra}
    sets = [dict(s, kind="Promo") if s["id"] == "P" else s for s in SETS]
    mm = Matcher([c for c in CARDS if c["id"] not in have] + extra, sets)
    b = lambda t: mm.match(t, LOT_WORDS, allow_bare=True)[0]["id"]
    assert b("2009 Naruto CCG Sakura Haruno #N419 Promo Gen Con Indy Exclusive PSA 10 POP 1") == "P:N-419-GENCON"
    assert b("Naruto CCG Sakura Haruno N-419 Super Rare 1st Edition") == "11:N-419"
    assert b("Naruto Ccg Sasuke Uchiha N-548 Hp Chibi Super Rare Bandai Vintage") == "P:N-548-GENCON"
    assert b("Gama N-912 S27 - Naruto Card CCG TCG - NM") == "27:N-912"
    assert b("Gama N-912 1st Edition Naruto CCG") == "18:N-912"
    assert b("Gama 912 Naruto CCG") == "18:N-912"
