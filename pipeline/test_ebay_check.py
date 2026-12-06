from datetime import datetime, timezone

import ebay_check as ec

NOW = datetime(2026, 12, 6, tzinfo=timezone.utc)


def test_verdict():
    assert ec.verdict(None) == "error"
    assert ec.verdict({"missing": True}) == "missing"
    assert ec.verdict({"qty_sold": 1, "live": False}) == "sold"
    assert ec.verdict({"qty_sold": 2, "live": True}) == "sold"        # multi-quantity listing still up
    assert ec.verdict({"qty_sold": 0, "live": False}) == "not_sold"   # ended or taken down
    assert ec.verdict({"qty_sold": 0, "live": True}) == "not_sold"


def test_decide_not_sold():
    assert ec.decide("approved", "not_sold", False)[0] == "pending"    # David: back to Price checks
    assert ec.decide("pending", "not_sold", False)[0] == "rejected"
    assert ec.decide("rejected", "not_sold", False)[0] is None


def test_decide_missing():
    assert ec.decide("approved", "missing", True)[0] == "rejected"     # David: older than 90 days left out
    assert ec.decide("pending", "missing", True)[0] == "rejected"
    assert ec.decide("approved", "missing", False)[0] == "pending"
    assert ec.decide("pending", "missing", False)[0] is None


def test_decide_sold_changes_nothing():
    assert ec.decide("approved", "sold", True) == (None, None)


def test_too_old():
    assert ec.too_old("2026-08-01T12:00:00+00:00", NOW)
    assert not ec.too_old("2026-11-01T12:00:00+00:00", NOW)


def test_gate_old_needs_no_call():
    assert ec.card_ladder_gate(None, "ebay:v1|1|0", "2026-08-01", NOW).startswith("skipped: older")
    assert ec.card_ladder_gate(None, "ebay:v1|1|0", "2026-11-30", NOW) == "retry"


# ---- condition scan (David, Dec 6): title beats eBay's condition field, but a disagreement gets flagged
import prices


def got(title_cond, ebay):
    return {"summary": {"_condition": title_cond, "_ebay_cond": ebay}}


def test_scan_fills_unknown_from_ebay_field():
    upd = prices.condition_scan({"condition": "?", "condition_source": "", "grader": ""}, got(("LP", "ebay"), "LP"))
    assert upd == {"ebay_cond": "LP", "condition": "LP", "condition_source": "ebay"}


def test_scan_title_wins_but_flags():
    sale = {"condition": "LP", "condition_source": "title", "grader": "", "match_reason": "exact number"}
    upd = prices.condition_scan(sale, got(("LP", "title"), "NM"))
    assert "condition" not in upd
    assert upd["match_reason"] == "exact number · condition check: Title says LP, eBay's condition field says NM"
    assert prices.condition_scan({**sale, "match_reason": upd["match_reason"]}, got(("LP", "title"), "NM")) == {"ebay_cond": "NM"}


def test_scan_agree_no_flag():
    assert prices.condition_scan({"condition": "NM", "condition_source": "title"}, got(("NM", "title"), "NM")) == {"ebay_cond": "NM"}


def test_scan_never_overwrites_david_but_flags():
    upd = prices.condition_scan({"condition": "MP", "condition_source": "david"}, got(("NM", "ebay"), "NM"))
    assert "condition" not in upd and "Your pick says MP" in upd["match_reason"]


def test_scan_slab_untouched():
    assert prices.condition_scan({"grader": "PSA", "grade": "10", "condition": ""}, got(("", "graded"), "")) == {"ebay_cond": ""}


def test_scan_no_answer():
    assert prices.condition_scan({"condition": "?"}, None) == {}


def test_scan_no_field_stays_unknown():
    assert prices.condition_scan({"condition": "?", "condition_source": ""}, got(("?", ""), "")) == {"ebay_cond": ""}
