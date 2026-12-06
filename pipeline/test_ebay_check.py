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
