"""Regression tests: no production credentials or network calls required."""
import record_sales_audit as ra


def sale(id, card_id="20:N-1096", price=100, status="approved",
         price_basis="final", external_id=None, **more):
    result = {"id": id, "card_id": card_id, "price": price, "currency": "USD",
              "status": status, "price_basis": price_basis,
              "external_id": external_id, "source": "eBay",
              "url": "https://example.org/sale"}
    result.update(more)
    return result


def test_highest_historical_sale_per_card():
    rows, stats = ra.audit([
        sale(1, price=100, sold_at="2026-01-01"),
        sale(2, price=30, sold_at="2026-11-01"),
        sale(3, card_id="P:PR087", price=90),
    ], [{"id": "20:N-1096", "name": "Pain"},
        {"id": "P:PR087", "name": "Naruto"}], [])
    assert [(r["card_id"], r["price_usd"]) for r in rows] == [
        ("20:N-1096", "100"), ("P:PR087", "90")]
    assert rows[0]["next_lower_sale_usd"] == "30"
    assert stats["priced_card_identities"] == 2


def test_excludes_rejected_list_prices_and_other_currencies():
    rows, _ = ra.audit([
        sale(1, price=10000, status="rejected"),
        sale(2, price=9000, price_basis="listed"),
        sale(3, price=200, currency="EUR"),
        sale(4, price=50),
    ], [], [])
    assert len(rows) == 1 and rows[0]["price_usd"] == "50"


def test_missing_best_offer_evidence_does_not_discard_prior_approval():
    row = sale(1, price=26000, price_basis="offer_accepted")
    rows, _ = ra.audit([row], [], [])
    assert "accepted_offer_evidence_not_attached" in rows[0]["research_flags"]
    assert rows[0]["payment_evidence"] == "not_independently_confirmed"
    rows, _ = ra.audit([row], [], [{"sale_id": 1, "result": "found", "found": 26000}])
    assert "accepted_offer_evidence_not_attached" not in rows[0]["research_flags"]


def test_duplicate_ebay_import_prefers_previously_approved_copy():
    rows, _ = ra.audit([
        sale(1, price=10, external_id="ebay:v1|123456789012|0", status="approved"),
        sale(2, price=1000, external_id="ebay:123456789012", status="pending"),
    ], [], [])
    assert rows[0]["sale_id"] == 1
    assert rows[0]["next_lower_sale_usd"] == ""


def test_pending_not_automatically_approved_or_paid():
    rows, _ = ra.audit([sale(1, price=100, status="pending")], [], [])
    assert "not_previously_approved" in rows[0]["research_flags"]
    assert "payment_not_independently_confirmed" in rows[0]["research_flags"]


def test_ebay_variation_id_is_preserved():
    assert ra.canonical_sale_key("ebay:v1|123|0") == "ebay:123"
    assert ra.canonical_sale_key("ebay:v1|123|456") == "ebay:123|456"
