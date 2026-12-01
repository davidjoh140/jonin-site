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


def test_non_ebay_skipped():
    s, why = to_sale(raw("other:fanatics:abc", "Naruto CCG Shukaku NUS103 PSA 8"), M, BY_ID)
    assert s is None and "not an eBay" in why


def test_same_card_price_day_is_a_duplicate():
    from import_cardladder import same_day_key
    a = {"card_id": "23:N-1173", "printing": "Flat foil", "edition": "1st Edition", "grader": "Raw", "grade": "",
         "price": "30.0", "sold_at": "2026-11-25T18:03:00+00:00"}
    b = dict(a, price=30, sold_at="2026-11-25T12:00:00+00:00")
    assert same_day_key(a) == same_day_key(b)
    assert same_day_key(a) != same_day_key(dict(b, grade="9", grader="PSA"))
