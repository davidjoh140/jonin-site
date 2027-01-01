from datetime import datetime, timedelta, timezone

import collect_sales as cs
import prices
from test_match import M

T = datetime(2026, 11, 25, 18, 0, tzinfo=timezone.utc)
TWO = {"printings": ["Normal", "Flat foil"], "editions": ["1st Edition", "Unlimited"]}
MANY = {"printings": ["Normal", "Flat foil", "Diamond foil", "Wavy foil"], "editions": ["1st Edition", "Unlimited"]}


def test_grades():
    assert prices.parse_grade("Naruto N-019 PSA 10 Gem Mint") == ("PSA", "10")
    assert prices.parse_grade("PSA GEM MINT 10 Sasuke") == ("PSA", "10")
    assert prices.parse_grade("BGS 9.5 Gaara N-100") == ("BGS", "9.5")
    assert prices.parse_grade("Beckett 10 Black Label Itachi") == ("BGS", "10 Black Label")
    assert prices.parse_grade("CGC 9 Kakashi") == ("CGC", "9")
    assert prices.parse_grade("Jiraiya PR059 CGC 10 Pristine") == ("CGC", "10 Pristine")
    assert prices.parse_grade("Jiraiya PR 059 Promo Foil CGC PRISTINE 10 TOP POP") == ("CGC", "10 Pristine")
    assert prices.parse_grade("CGC 10 PRISTINE 2026 Naruto Boruto NREA-PR-001") == ("CGC", "10 Pristine")
    assert prices.parse_grade("Kakashi CGC 10 Gem Mint") == ("CGC", "10")
    assert prices.parse_grade("Kakashi CGC 10 via Pristine Auction") == ("CGC", "10")
    assert prices.parse_grade("Naruto PSA 10 ready! N-019") == ("Raw", "")
    assert prices.parse_grade("Naruto N-019 1st edition NM") == ("Raw", "")
    assert prices.parse_grade("Naruto N-1002 holo") == ("Raw", "")


def test_printing():
    assert prices.parse_printing("Naruto N-001 non-foil", TWO) == ("Normal", False)
    assert prices.parse_printing("Naruto N-001 holo foil", TWO) == ("Flat foil", False)
    assert prices.parse_printing("Naruto N-001", TWO) == (prices.UNKNOWN, False)     # A05: no guessing
    prices.cfg.ASSUME_NORMAL_IF_NO_FOIL = True                                         # the old placeholder still works
    try:
        assert prices.parse_printing("Naruto N-001", TWO) == ("Normal", True)
    finally:
        prices.cfg.ASSUME_NORMAL_IF_NO_FOIL = False
    assert prices.parse_printing("Naruto N-001 wavy foil", MANY) == ("Wavy foil", False)
    assert prices.parse_printing("Naruto N-001 flat foil", MANY) == ("Flat foil", False)
    SET9 = {"printings": ["Normal", "Prism foil", "Spiral foil"], "editions": ["1st Edition", "Unlimited"]}
    assert prices.parse_printing("Gaara N-400 prism foil", SET9) == ("Prism foil", False)
    assert prices.parse_printing("Gaara N-400 diamond spiral foil", SET9) == ("Spiral foil", False)
    assert prices.parse_printing("Gaara N-400 checkered foil", SET9) == ("Prism foil", False)
    assert prices.parse_printing("Naruto N-001 foil", MANY) == (prices.UNKNOWN, False)
    assert prices.parse_printing("anything", {"printings": ["Super Rare"]}) == ("Super Rare", False)
    assert prices.parse_printing("PR-063 Full Art Foil", {"printings": ["Normal"]}) == (prices.UNKNOWN, False)


def test_promo_plain_default():
    """David, Dec 22: a promo title that doesn't mention foil is the plain one. Real titles."""
    p, U = prices.parse_printing, prices.UNKNOWN
    PS = {"printings": ["Promo", "Diamond foil"], "set_id": "P"}
    WAVY = {"printings": ["Promo", "Diamond foil", "Wavy foil"], "set_id": "P"}
    assert p("Bandai Naruto CCG Kakashi Hatake Promo PS 004 EN", PS) == ("Promo", True)
    assert p("Naruto Bandai CCG Kakashi Hatake #PS-004 Non-Foil Ninja EN MINT", PS) == ("Promo", False)
    assert p("Naruto Ccg Kakashi Hatake PS004 Lp Promo Non Foil Bandai Vintage", PS) == ("Promo", False)
    assert p("Naruto CCG Naruto Uzumaki PS 001 Original Gencon Promo Diamond Foil Damaged", PS) == ("Diamond foil", False)
    assert p("Naruto Uzumaki PR 005R Wavy Holo Foil Naruto CCG", WAVY) == ("Wavy foil", False)
    # one foil kind: "foil" means that one (both photos show Diamond); more than one kind: still unknown
    assert p("Naruto ccg Iruka Umino Pr 008 Promo foil MP", PS) == ("Diamond foil", False)
    assert p("Naruto Collectible Card Game Iruka Umino Ninja Card PR008 Promo Foil 3/2", PS) == ("Diamond foil", False)
    assert p("Naruto PR 005R Promo Foil", WAVY) == (U, False)
    assert p("Iruka Umino PR 008R Wavy Foil LP 1st edition", PS) == (U, False)             # not a foil this card is listed in
    assert p("Iruka Umino PR 008R Wavy LP 1st edition", PS) == (U, False)
    # set cards that also have a promo version are not touched
    assert p("Naruto Uzumaki N-256", {"printings": ["Normal", "Diamond foil", "Wavy foil", "Promo"]}) == (U, False)
    assert prices.version_from_specs({"Finish": "Diamond Foil"}, PS)[1] == "Diamond foil"
    assert prices.version_from_specs({"Features": "Promo"}, PS)[1] is None


SR_BG = {"printings": ["Super Rare", "Black & Gold foil"], "editions": ["1st Edition", "Unlimited"]}


def test_black_and_gold():
    p = prices.parse_printing
    assert p("Naruto CCG Tsunade N-843 Black & Gold Super Rare 1st Edition", SR_BG) == ("Black & Gold foil", False)
    assert p("Naruto Ccg Two Tails 734 1st Edition Black And Gold Foil LP", SR_BG) == ("Black & Gold foil", False)
    assert p("Naruto CCG 734 Two 2 Tails Gold & Black Foil Holo 1st Edition", SR_BG) == ("Black & Gold foil", False)
    assert p("Naruto CCG Kakuzu 786 Black/Gold SR", SR_BG) == ("Black & Gold foil", False)
    assert p("Naruto CCG Sakura N-840 Unlimited Super Rare", SR_BG) == ("Super Rare", False)
    assert p("Naruto CCG Sakura N-840 1st Edition Gold Foil Super Rare", SR_BG) == (prices.UNKNOWN, False)  # could be either
    assert p("Naruto CCG Sakura N-840 1st Edition BGS 10 Black Label", SR_BG)[0] != "Black & Gold foil"
    assert prices.parse_edition("Tsunade N-843 Black & Gold", SR_BG, "Black & Gold foil") == ("1st Edition", False)
    # B&G + Unlimited is a contradiction: held for review, not priced (David, 2026-11-30)
    assert prices.parse_edition("Tsunade N-843 Black & Gold Unlimited", SR_BG, "Black & Gold foil") == (prices.UNKNOWN, False)
    assert prices.parse_edition("Kakuzu 786 Black Gold SR UNL NM", SR_BG, "Black & Gold foil") == (prices.UNKNOWN, False)
    # the tin's Black & Gold comes in both editions, so Unlimited there is fine
    TIN_BG = {"printings": ["Black & Gold"], "editions": ["1st Edition", "Unlimited"]}
    assert prices.parse_edition("Kankuro N-461 Black & Gold Unlimited tin", TIN_BG, "Black & Gold") == ("Unlimited", False)
    assert prices.parse_edition("Tsunade N-843", SR_BG, "Super Rare") == (prices.UNKNOWN, False)


def test_edition():
    assert prices.parse_edition("N-001 1st Edition", TWO) == ("1st Edition", False)
    assert prices.parse_edition("N-001 1st ed", TWO) == ("1st Edition", False)
    assert prices.parse_edition("N-001 unlimited", TWO) == ("Unlimited", False)
    assert prices.parse_edition("N-001", TWO) == (prices.UNKNOWN, False)             # A05: no guessing
    assert prices.parse_edition("N-001", {"editions": []}) == ("", False)


def L(**k):
    base = {"kind": "AUCTION", "price": 42.0, "bids": 3, "ends_at": (T - timedelta(minutes=5)).isoformat(),
            "seen_at": (T - timedelta(minutes=12)).isoformat(), "confidence": 0.9, "printing": "Normal",
            "edition": "Unlimited"}
    base.update(k)
    return base


def test_nothing_auto_approved_by_default():
    assert prices.settle(L(), None, T)[1]["status"] == "pending"


def test_settle_auction_without_ebay_record(monkeypatch):
    monkeypatch.setattr(prices.cfg, "SALES_AUTO_APPROVE_CONFIDENCE", 0.85)
    state, sale = prices.settle(L(), None, T)
    assert state == "sold" and sale["price"] == 42.0 and sale["price_basis"] == "last_seen_bid"
    assert sale["status"] == "pending"   # a last seen bid always waits for David, even with auto-approve on
    assert prices.settle(L(bids=0), None, T) == ("unsold", None)


def test_settle_with_ebay_record():
    state, sale = prices.settle(L(kind="FIXED_PRICE"), {"sold": True, "price": 55.0}, T)
    assert state == "sold" and sale["price_basis"] == "final" and sale["sale_type"] == "buy_it_now"
    _, sale = prices.settle(L(kind="FIXED_PRICE"), {"sold": True, "price": 55.0, "best_offer_accepted": True}, T)
    assert sale["sale_type"] == "best_offer" and sale["status"] == "pending"
    assert prices.settle(L(), {"sold": False}, T) == ("unsold", None)


def test_settle_unknown_version_waits(monkeypatch):
    monkeypatch.setattr(prices.cfg, "SALES_AUTO_APPROVE_CONFIDENCE", 0.85)
    _, sale = prices.settle(L(printing=prices.UNKNOWN), None, T)
    assert sale["status"] == "pending"
    _, sale = prices.settle(L(confidence=0.75), None, T)
    assert sale["status"] == "pending"


def test_ended_is_not_sold():
    """C04: a Buy It Now that ends or vanishes without eBay saying it sold is not a sale."""
    assert prices.settle(L(kind="FIXED_PRICE"), None, T) == ("gone", None)
    assert prices.settle(L(kind="FIXED_PRICE", best_offer=True), None, T) == ("gone", None)
    assert prices.settle(L(kind="FIXED_PRICE"), {"sold": False, "price": 30.0, "qty_sold": 0}, T) == ("unsold", None)
    assert prices.settle(L(bids=0), None, T) == ("unsold", None)       # auction ended with no bids


def test_grades_found_in_real_titles():
    assert prices.parse_grade("Sasori (Childhood) - N-664 LP - 1st Edition FORETOLD PROPHECY Naruto SGC GM 10") == ("SGC", "10")
    assert prices.parse_grade("2012 Naruto CCG S26 N1512 SUPER RARE FOIL Madara Uchiha GEM MT 10 PSA91664224") == ("PSA", "10")
    assert prices.parse_grade("Naruto CCG N-001 Mint 9 condition, not graded") == ("Raw", "")
    # David, 2026-11-29: "PSA 10 contender" is raw, counted as NM unless the title says another condition
    t = "Naruto CCG Foil Kakashi Hatake Chibi Card PR-071 PSA 10 CONTENDER"
    assert prices.parse_grade(t) == ("Raw", "") and prices.parse_condition(t) == ("NM", "title")
    assert prices.parse_condition("Kakashi PR-071 LP PSA 10 contender") == ("LP", "title")


def test_what_counts_as_a_sale_price():
    """A02 placeholder: final sales, accepted offers with a known amount and hand entries count."""
    c = prices.counts_as_sale_price
    assert c({"price_basis": "final", "price": 10}) and c({"price_basis": "offer_accepted", "price": 10})
    assert c({"price_basis": "sold", "price": 10})
    for basis in ("listed", "unconfirmed", "last_seen_bid", "", None):
        assert not c({"price_basis": basis, "price": 10})
    assert not c({"price_basis": "final", "price": 0})


def test_sale_key_counts_each_ebay_item_once():
    k = prices.sale_key
    assert k("ebay:v1|267847241022|0") == k("ebay:267847241022") == k("ebay:v1|267847241022") == "ebay:267847241022"
    assert k("ebay:v1|123|456") == "ebay:123|456" != k("ebay:v1|123|0")    # variations are separate sales
    assert k(None) is None and k("") is None


def test_sweep_skips_a_sale_already_recorded(monkeypatch):
    """A04: the price sweep doesn't add a second row for an eBay item already in sales under another id form."""
    ended = dict(L(kind="AUCTION"), external_id="ebay:v1|999|0", card_id="1:N-001", title="t", state="active",
                 currency="USD", grader="Raw", grade="", url="u1", image_url=None, match_reason="", condition="NM",
                 condition_source="title")
    inserted, updated = [], []

    class R:
        stats = None
        def __enter__(self): return self
        def __exit__(self, *a): return False
    tables = {"sales": [{"external_id": "ebay:999"}], "listings": [ended]}
    monkeypatch.setattr(cs.supa, "Run", lambda name: R())
    monkeypatch.setattr(cs.supa, "select", lambda t, q=None: [] if t in ("cards", "sets", "products") else
                        list(tables.get(t, [])))
    monkeypatch.setattr(cs.supa, "insert", lambda t, rows, **k: inserted.append((t, rows)))
    monkeypatch.setattr(cs.supa, "update", lambda t, m, v: updated.append((t, m, v)))
    monkeypatch.setattr(cs.supa, "upsert", lambda *a, **k: None)
    monkeypatch.setattr(cs.supa, "upsert_skipping_conflicts", lambda *a, **k: 0)
    monkeypatch.setattr(cs.supa, "rpc", lambda *a, **k: 0)
    monkeypatch.setattr(cs, "ebay_token", lambda: "tok")
    monkeypatch.setattr(cs, "search", lambda *a, **k: iter(()))
    monkeypatch.setattr(cs, "last_full_sweep", lambda: T)
    monkeypatch.setattr(cs, "user_token", lambda: None)
    monkeypatch.setattr(cs, "settle_sealed", lambda *a, **k: None)
    monkeypatch.setattr(cs, "fill_thumbs", lambda *a, **k: 0)
    monkeypatch.setattr(cs, "now", lambda: T)
    cs.main()
    assert not [r for t, r in inserted if t == "sales"]
    assert ("listings", {"external_id": "ebay:v1|999|0"}, {"state": "sold"}) in updated


def item(title, **k):
    it = {"itemId": "v1|1234|0", "title": title, "price": {"value": "30.00", "currency": "USD"},
          "buyingOptions": ["FIXED_PRICE"], "itemWebUrl": "https://www.ebay.com/itm/1234",
          "image": {"imageUrl": "https://i.ebayimg.com/images/g/x/s-l225.jpg"}}
    it.update(k)
    return it


def test_to_listing():
    row = cs.to_listing(item("Naruto CCG Naruto Uzumaki N-001 1st Edition Path to Hokage Diamond Foil PSA 9"), M, T)
    assert row["card_id"] == "1:N-001" and row["printing"] == "Diamond foil" and row["edition"] == "1st Edition"
    assert (row["grader"], row["grade"]) == ("PSA", "9") and row["price"] == 30.0 and row["kind"] == "FIXED_PRICE"
    assert row["image_url"].endswith("s-l1600.jpg")
    a = cs.to_listing(item("Naruto CCG Naruto Uzumaki N-001 1st Edition Diamond Foil", buyingOptions=["AUCTION"],
                           currentBidPrice={"value": "12.50", "currency": "USD"}, bidCount=4), M, T)
    assert a["kind"] == "AUCTION" and a["price"] == 12.5 and a["bids"] == 4
    assert cs.to_listing(item("Naruto CCG N-001 Naruto Uzumaki proxy custom"), M, T) is None
    assert cs.to_listing(item("Naruto CCG lot of 50 cards N-001"), M, T) is None
    assert cs.to_listing(item("Naruto Uzumaki NRSA-PR-015 Naruto Kayou promo"), M, T) is None


def test_condition():
    pc = prices.parse_condition
    assert pc("Naruto CCG Minato N-1122 Lp 1st Edition Foil") == ("LP", "title")
    assert pc("Kakashi N-396 First Edition Near Mint") == ("NM", "title")
    assert pc("Neji N-513 Common 1st Edition Foil Played - LP/MP") == ("MP", "title")   # worst of two
    assert pc("Sasuke PR088 PSA 10 GEM MINT") == ("", "graded")
    assert pc("Naruto N-001 foil", "400015") == ("LP", "ebay")
    assert pc("Naruto N-001 foil", "400010") == ("NM", "ebay")
    assert pc("Naruto N-001 foil", None, "Card is in heavily played condition, see photos") == ("HP", "description")
    assert pc("Naruto N-001 foil", None, "Grading scale: NM, LP, MP, HP") == (prices.UNKNOWN, "")
    assert pc("Naruto N-001 foil") == (prices.UNKNOWN, "")
    assert pc("Hidden Lotus J-US005 Rare Unlimited Diamond Foil LP/MP Pi") == ("MP", "title")


def test_common_uncommon_without_foil_word_is_normal():
    # David 2026-11-30: a Common/Uncommon title that doesn't say foil is a normal copy; other rarities wait
    from prices import parse_printing, UNKNOWN
    two = ["Normal", "Flat foil"]
    assert parse_printing("Iruka Umino (Childhood) (N-708) LP Naruto CCG", {"printings": two, "rarity": "Common"}) == ("Normal", True)
    assert parse_printing("HAKU N-017 UNCOMMON THE PATH TO HOKAGE", {"printings": ["Normal", "Diamond foil", "Wavy foil"],
                                                                     "rarity": "Uncommon"}) == ("Normal", True)
    assert parse_printing("Chase 402 NM 1st Edition FOIL", {"printings": two, "rarity": "Common"}) == ("Flat foil", False)
    assert parse_printing("Kakashi N-109 NM", {"printings": two, "rarity": "Rare"}) == (UNKNOWN, False)


def test_version_from_specs():
    # A05 (2026-12-01): eBay item details fill a missing edition / foil, without assuming anything.
    from prices import version_from_specs
    c = {"editions": ["1st Edition", "Unlimited"], "printings": ["Normal", "Diamond foil", "Wavy foil"], "rarity": "Rare"}
    assert version_from_specs({"Edition": "1st Edition", "Finish": "Diamond Foil"}, c) == ("1st Edition", "Diamond foil")
    assert version_from_specs({"Features": "Unlimited", "Finish": "Non-Foil"}, c) == ("Unlimited", "Normal")
    assert version_from_specs({"Finish": "Foil"}, c) == (None, None)                 # several foil kinds: can't tell
    assert version_from_specs({"Set": "Unlimited Power", "Character": "1st Hokage"}, c) == (None, None)   # not version details
    assert version_from_specs({}, c) == (None, None)
    assert version_from_specs({"variety": "1ST EDITION", "brand": "NARUTO CCG"}, c) == ("1st Edition", None)   # PSA label


def test_usd_price_uses_converted_price_for_foreign_sellers():
    import xml.etree.ElementTree as ET
    from collect_sales import usd_price
    ns = 'xmlns="urn:ebay:apis:eBLBaseComponents"'
    cad = ET.fromstring(f'<SellingStatus {ns}><CurrentPrice currencyID="CAD">99.99</CurrentPrice>'
                        f'<ConvertedCurrentPrice currencyID="USD">70.18</ConvertedCurrentPrice></SellingStatus>')
    assert usd_price(cad) == (70.18, "USD")
    usd = ET.fromstring(f'<SellingStatus {ns}><CurrentPrice currencyID="USD">12.5</CurrentPrice>'
                        f'<ConvertedCurrentPrice currencyID="USD">12.5</ConvertedCurrentPrice></SellingStatus>')
    assert usd_price(usd) == (12.5, "USD")
    bare = ET.fromstring(f'<SellingStatus {ns}><CurrentPrice currencyID="CAD">20</CurrentPrice></SellingStatus>')
    assert usd_price(bare) == (20.0, "CAD")


def test_edition_rules_dec5():
    mid = {"id": "18:N-912", "set_id": "18", "printings": ["Normal"], "editions": ["1st Edition", "Unlimited"]}
    early = {"id": "4:N-100", "set_id": "4", "printings": ["Normal"], "editions": ["1st Edition", "Unlimited"]}
    late = {"id": "27:N-1600", "set_id": "27", "printings": ["Normal"], "editions": ["Unlimited"]}
    assert prices.parse_edition("Gama 912 foil", mid) == ("1st Edition", True)        # 13-25: no edition = 1st
    assert prices.parse_edition("Gama 912 foil Unlimited", mid) == ("Unlimited", False)
    assert prices.parse_edition("Hashirama 1st Hokage N-100", early) == (prices.UNKNOWN, False)
    assert prices.parse_edition("First Place promo N-100", early) == (prices.UNKNOWN, False)
    assert prices.parse_edition("N-1600 1st edition", late) == ("Unlimited", False)   # 26-28 Unlimited only
    assert prices.default_edition(mid) == "1st Edition"
    assert prices.default_edition(early) == "Unlimited"
    assert prices.default_edition({"id": "18:X", "editions": ["1st Edition", "Unlimited"]}) == "1st Edition"


def test_foil_text_is_not_a_foil():
    """David, 2026-12-06: 'Gold Text' / 'Rainbow Text' / 'Foil Name' is a Rare's shiny name, not a foil card."""
    nf = {"printings": ["Normal", "Flat foil"], "rarity": "Rare"}
    dw = {"printings": ["Normal", "Diamond foil", "Wavy foil"], "rarity": "Rare"}
    for t in ["Sand Shower Barrage J944 1st Edition Foil Text Rare LP", "Bad Dream 463 Rainbow Holo Foil Text",
              "Itachi & Sasuke Foil Lettering 1055", "Monkey King Enma N-965 Rainbow Text", "Chidori Gold Foil Text"]:
        assert prices.parse_printing(t, nf) == ("Normal", True), t
    assert prices.parse_printing("Secret Conspiracy 125 Gold Text Rare", dw) == ("Normal", True)
    assert prices.parse_printing("Combined Transformation US031 (Foil Name)", dw) == ("Normal", True)
    assert prices.parse_printing("Some card Rainbow Text", {"printings": ["Normal"]}) == ("Normal", False)
    # another foil word still counts
    assert prices.parse_printing("Toad Sage #118 Diamond Foil Name", dw) == ("Diamond foil", False)
    assert prices.parse_printing("5th Kazekage Foil & Gold Text #1660", nf) == ("Flat foil", False)
    assert prices.parse_printing("Flat Foil Chidori 976 gold text", nf) == ("Flat foil", False)
    assert prices.parse_printing("Kakashi Black & Gold text", {"printings": ["Super Rare", "Black & Gold foil"]}) \
        == ("Black & Gold foil", False)
    assert prices.strip_foil_text("Pressure 479 Rainbow Text Rare").split() == ["PRESSURE", "479", "RARE"]


def test_card_name_is_not_a_foil():
    """Dec 22 2026: "Water Shock Wave" was read as Wavy foil."""
    import prices
    c = {"id": "4:J-153", "name": "Water Style: Water Shock Wave", "rarity": "Rare", "printings": ["Normal", "Diamond foil", "Wavy foil"]}
    assert prices.parse_printing("Naruto CCG Water Shock Wave #153 1st Ed", c)[0] != "Wavy foil"
    assert prices.parse_printing("Naruto CCG Water Style: Water Shock Wave Wavy Foil #153", c) == ("Wavy foil", False)
    assert prices.parse_printing("Water Shock Wave Diamond foil", c) == ("Diamond foil", False)


def test_special_printings_of_set_cards():
    """Full art promos, alternate arts and prize cards (David, Jan 1 2027), checked against listing photos."""
    fa = {"id": "25:N-1439", "set_id": "25", "name": "Sasuke Uchiha", "rarity": "Common", "printings": ["Normal", "Flat foil", "Promo"], "editions": ["1st Edition"]}
    p = lambda t, c: prices.parse_printing(t, c)[0]
    assert p("2012 NARUTO CCG SERIES 25: KAGE SUMMIT ORGANIZED PLAY #N1439 SASUKE UCHIHA PSA 9", fa) == "Promo"
    assert p("Naruto CCG, Sasuke Uchiha, 1439, MP/LP, Foil", fa) == "Promo"           # no stamp named: the full art
    assert p("Naruto CCG Sasuke Uchiha 1439 1st Edition Foil", fa) == "Flat foil"
    assert p("Naruto CCG Sasuke Uchiha 1439", fa) == "Normal"
    tt = dict(fa, id="TP4:N-1335", set_id="TP4", name="Tenten", printings=["Normal", "Flat foil", "Full Art"])
    assert p("Naruto Bandai CCG TCG - Tenten Foil Full Art 1335 TP4 LP Endless Arsenal", tt) == "Full Art"
    s26 = dict(fa, id="26:N-1521", set_id="26", name="Anko Mitarashi", editions=["Unlimited"])
    assert p("Naruto CCG Anko Mitarashi 1521 Foil", s26) != "Promo"                    # set 26 has no stamp to go by
    alt = dict(fa, id="5:N-187", set_id="5", name="Naruto Uzumaki", printings=["Normal", "Diamond foil", "Wavy foil", "Promo"])
    assert p("Naruto CCG Promo - Naruto Uzumaki 187 -Alternate Art", alt) == "Promo"
    assert p("Naruto CCG Naruto Uzumaki N-187 Diamond Foil", alt) == "Diamond foil"
    assert p("Naruto Uzumaki N-187 Promo Naruto Card Game", alt) == "?"
    lee = dict(fa, id="13:N-571", set_id="13", name="Rock Lee", printings=["Normal", "Flat foil", "1st Place prize"])
    assert p("Naruto CCG Rock Lee 1st Place Winner Foil Promo Card N-571", lee) == "1st Place prize"
