"""Card Ladder import rules, on the titles from David's Dec 1 test batch."""
from import_cardladder import to_sale
from test_match import CARDS, M

BY_ID = {c["id"]: c for c in CARDS}


def raw(item, title, typ="Auction", price=8.0):
    return {"item_id": item, "title": title, "sold_on": "2026-12-01", "sale_type": typ, "price": price}


def test_single_card_goes_in_approved():
    s, why = to_sale(raw("336919295075", "Naruto CCG - Reunion with the Former Teacher M-209 - 1st Ed Diamond Foil",
                         "Best Offer", 8.49), M, BY_ID)
    assert why is None and s["card_id"] == "7:M-209" and s["edition"] == "1st Edition"
    assert s["status"] == "approved" and s["price_basis"] == "offer_accepted" and s["external_id"] == "ebay:v1|336919295075|0"


def test_no_1st_means_unlimited():
    s, _ = to_sale(raw("336896699461", "Naruto CCG Unexpected Result M-US001 - Diamond Foil", "Best Offer", 6.76), M, BY_ID)
    assert s["card_id"] == "6:M-US-001" and s["edition"] == "Unlimited"


def test_lots_skipped():
    for t in ["Naruto ccg Karin 925 & Formation of The Hebi 691 Rainbow Rare 1st Nm/Lp",
              "Naruto ccg Suigetsu Hozuki 924 & Suigetsu’s Joy 714 Rainbow Rare 1st Nm/Lp",
              "Naruto ccg x3 Jugo 926/ 983/ 1078 1st Edition Nm/Lp",
              "Naruto ccg Sasuke/ Karin/ Jugo/ Suigetsu 1st edition Nm/Lp"]:
        s, why = to_sale(raw("1", t), M, BY_ID)
        assert s is None and why.startswith("skipped"), t


def test_years_are_not_card_numbers():
    s, _ = to_sale(raw("2", "2011 Naruto CCG S22 Zabuza Momochi N1249 First Edition PSA 9 Mint Rare"), M, BY_ID)
    assert s and s["grader"] == "PSA"


def test_non_ebay_sales_go_in_with_their_site():
    r = dict(raw("other:fanatics buy now:abc", "2009 Naruto CCG Series 12 A New Chronicle 1st Edition Zetsu #N482 PSA 9 MINT"),
             source="FANATICS BUY NOW")
    s, why = to_sale(r, M, BY_ID)
    assert why is None and s["source"] == "Fanatics" and s["url"] is None
    assert s["external_id"] == "cardladder:other:fanatics buy now:abc" and s["grader"] == "PSA"


def test_same_card_price_day_is_a_duplicate():
    from import_cardladder import same_day_key
    a = {"card_id": "23:N-1173", "printing": "Flat foil", "edition": "1st Edition", "grader": "Raw", "grade": "",
         "price": "30.0", "sold_at": "2026-11-25T18:03:00+00:00"}
    b = dict(a, price=30, sold_at="2026-11-25T12:00:00+00:00")
    assert same_day_key(a) == same_day_key(b)
    assert same_day_key(a) != same_day_key(dict(b, grade="9", grader="PSA"))


def test_series_numbers_and_grades_are_not_lots():
    from import_cardladder import card_numbers
    for t in ["2008 NARUTO CCG SER 11: APPROACHING WIND #N414 SASUKE UCHIHA & OROCHIMARU PSA 9",
              "2012 NARUTO CCG SERIES 26: AVENGER'S WRATH #N1500 THE 1ST HOKAGE PSA 10",
              "2010 NARUTO CCG SERIES 19: PATH OF PAIN 1ST ED #N1000 PAIN (DEVA PATH) PSA 9",
              "NARUTO CCG - PSA MAGAZINE PROMO - NARUTO UZUMAKI 003 - TAG 10",
              "Naruto CCG S20 Orochimaru 1081 PSA 8",
              "Bandai Naruto CCG Promo Naruto Uzumaki the Fourth Hokage 1123 Ninja 6/3"]:
        assert len(card_numbers(t)) == 1, (t, card_numbers(t))
    assert len(card_numbers("Naruto ccg Karin 925 & Formation of The Hebi 691 Rainbow Rare 1st Nm/Lp")) == 2
    assert len(card_numbers("Naruto ccg x3 Jugo 926/ 983/ 1078 1st Edition Nm/Lp")) == 3


def test_pop_cert_and_seller_codes_are_not_lots():
    from import_cardladder import card_numbers
    singles = ["NARUTO CCG S27 THE 4TH HOKAGE SUPER RARE #1590 HEROS ASCENSION POP 22 PSA 10",
               "Madara Uchiha N1685 Naruto Ccg 28: Ultimate Ninja Storm 3 Naruto PSA 10 *773",
               "2011 NARUTO CCG SET 20 | PSA 10 | POP 29 # 1067 JIRAIYA (SAGE MODE) 1ST EDITION",
               "Amaterasu - 823 - NM - 1st Edition Foil - S21 - Naruto CCG - D4-16",
               "Zabuza Momochi 1249 PSA 7 Near Mint Naruto CCG Super Rare Full Art 69 Cert #",
               "2012 Naruto CCG SET 24 Naruto (Sage Mode ) N1395 PSA 9 Cert 85020297 Pop 8!",
               "PSA 8: 2011 NARUTO CCG S 21: SHATTERED TRUTH | 1ST EDITION MADARA UCHIHA N1111",
               "2012 NARUTO CCG TOURNAMENT PACK 4 #N711 OBITO UCHIHA PSA 10",
               "PSA 10 Sakura Haruno Super Rare N-1655 UNS3 Naruto CCG",
               "2013 Naruto CCG Madara Uchiha Super Rare N1685 UNS3 BGS 10-1 of only 2 forsale",
               "Naruto CCG Set 17 N825 The First Hokage - 1st Ed Black And Gold PSA Mint 9 pop 1",
               "2012 NARUTO CCG SERIRS 27: HERO’S ASCENSION THE FOURTH HOKAGE SUPER RARE PSA 10",
               "2012 Naruto CCG S26 N1513 The 6th Hokage Super Rare PSA GEM MT 10 71577848",
               "Naruto CCG Card #772 Set 19: Rinnegan. 1st Edition. PSA Grade 9.",
               "Naruto CCG Sakura Haruno 120 CoS Diamond Foil 1st Edition PSA 10 Gem Mint Pop 1"]
    for t in singles:
        assert len(card_numbers(t)) <= 1, (t, card_numbers(t))
    for t in ["2007-2008 Naruto CCG Kabuto Yakushi SEQUENTIAL PSA 10 SET #NUS032 #N416 #N152",
              "2009 Naruto CCG Sasuke Uchiha #670 and Naruto Uzumaki #669 PSA 9 Mint",
              "BANDAI Naruto CCG - Naruto PR 061 & Sasuke PR 062 - SEQUENTIAL PSA 10 1-of-1 SET",
              "PSA 10 2008 NARUTO CCG UNSTOPPABLE FORCE TINS #NUS122 & #NUS123 *SEQUENTIAL PSA*"]:
        assert len(card_numbers(t)) > 1, (t, card_numbers(t))


def test_slabs_then_newest_go_first():
    from import_cardladder import queue_order
    rows = [{"title": "Naruto CCG Kakuzu 1001", "sold_on": "2026-12-31"}, {"title": "Naruto CCG N482 PSA 9", "sold_on": "2026-12-01"},
            {"title": "Naruto CCG N482 BGS 9", "sold_on": "2026-12-20"}, {"title": "Naruto CCG Karin 925", "sold_on": "2026-12-05"}]
    assert [r["sold_on"] for r in queue_order(rows)] == ["2026-12-20", "2026-12-01", "2026-12-31", "2026-12-05"]


def test_one_sale_on_two_sites_is_held():
    from import_cardladder import CROSS_MARK, cross_site
    e = {"id": 1, "source": "eBay", "status": "approved", "card_id": "20:N-1096", "grader": "PSA", "grade": "10",
         "price": "15000.0", "sold_at": "2026-12-31T18:03:20+00:00", "match_reason": ""}
    f = dict(e, id=2, source="Fanatics", price=15000, sold_at="2026-12-30T12:00:00+00:00")
    assert cross_site([e, f]) == [(f, e)]
    for other in (dict(f, grade="9"), dict(f, price=14000), dict(f, sold_at="2026-12-20T12:00:00+00:00"),
                  dict(f, match_reason=CROSS_MARK), dict(f, source="Private"), dict(f, source="eBay")):
        assert cross_site([e, other]) == []
    assert cross_site([dict(e, status="rejected"), f]) == []


def test_only_certain_cards_go_straight_in():
    from import_cardladder import unsure
    s = {"title": "Naruto CCG Jiraiya #127 1st Edition Foil", "match_reason": "number N-127 (written another way), full name",
         "confidence": 0.75, "printing": "Super Rare", "edition": "1st Edition", "grader": "Raw", "grade": "", "price": 100.0}
    assert unsure(s, "5") is None and unsure(s, "5", (40, 90)) is None
    assert unsure(dict(s, match_reason="number N-127, name 100%", confidence=0.9), "5") is None
    assert unsure(dict(s, title="Naruto CCG N482 PSA 9", grader="PSA", grade="9"), "12") is None
    for bad, setid in ((dict(s, match_reason="bare number N-127, name 50%"), "5"), (dict(s, printing="?"), "5"),
                       (dict(s, edition="Unlimited"), "20"),
                       (dict(s, title="PSA Naruto CCG Toad Sages PR-080 GEM MT 10 Holo"), "P"),
                       (dict(s, title="Naruto CCG, Sasuke Uchiha, US123, MP/LP, Foil, (3)"), "U")):
        assert unsure(bad, setid), bad
    assert unsure(s, "5", (5, 20)) and unsure(s, "5", (400, 900))
