from datetime import datetime, timedelta, timezone

import check_130point as c


def test_item_id_from_external_id_and_url():
    assert c.item_id({"external_id": "ebay:v1|188824292300|0"}) == "188824292300"
    assert c.item_id({"external_id": "ebay:287696790640"}) == "287696790640"
    assert c.item_id({"external_id": "", "url": "https://www.ebay.com/itm/Naruto-CCG-Obito-/920162234724"}) == "920162234724"
    assert c.item_id({"external_id": "x", "url": "https://example.com"}) is None


def test_parse_price():
    assert c.parse_price("Naruto PR 059  Best Offer Accepted  Sale Price: $45.00  List Price: $59.49") == 45.0
    assert c.parse_price("Sale Price 1,250.00 USD") == 1250.0
    assert c.parse_price("Best Offer Accepted $30.50") == 30.5
    assert c.parse_price("List Price: $59.49") is None
    assert c.parse_price("") is None


def test_due_skips_found_maxed_and_recent():
    now = datetime(2026, 11, 29, tzinfo=timezone.utc)
    old = (now - timedelta(days=2)).isoformat()
    recent = (now - timedelta(hours=3)).isoformat()
    sales = [{"id": i} for i in range(1, 7)]
    checks = {
        1: {"result": "found", "tries": 1, "checked_at": old},
        2: {"result": "not_found", "tries": 5, "checked_at": old},
        3: {"result": "not_found", "tries": 1, "checked_at": recent},
        4: {"result": "not_found", "tries": 2, "checked_at": old},
        5: {"result": "too_old", "tries": 1, "checked_at": old},
    }
    assert [s["id"] for s in c.due(sales, checks, now)] == [4, 6]
