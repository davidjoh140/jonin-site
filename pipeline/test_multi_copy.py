"""Multi-copy listings (Dec 8): every sold copy becomes its own sale row, counted once."""
import collect_sales as cs
import prices


class FakeSupa:
    def __init__(self):
        self.rows = []

    def insert(self, table, rows, **kw):
        self.rows += rows


def run(li, rec, known=None, mp=None):
    fake = FakeSupa()
    mp.setattr(cs, "supa", fake)
    stats = {"pending": 0, "approved": 0, "duplicate_skipped": 0}
    _, sale = prices.settle(li, rec, cs.now())
    cs.record_copies(li, sale, rec, known if known is not None else set(), stats, cs.now())
    return fake.rows, stats


LI = {"external_id": "ebay:v1|198843593527|0", "kind": "FIXED_PRICE", "price": 9.99, "card_id": "21:N-1165",
      "printing": "Flat foil", "edition": "1st Edition", "confidence": 0.9, "match_reason": "number N-1165"}


def test_sold_out_three_copies(monkeypatch):
    rows, stats = run(LI, {"sold": True, "price": 9.99, "qty_sold": 3, "best_offer_accepted": False}, mp=monkeypatch)
    assert [r["external_id"] for r in rows] == ["ebay:v1|198843593527|0", "ebay:v1|198843593527|0#q2",
                                                 "ebay:v1|198843593527|0#q3"]
    assert len({prices.sale_key(r["external_id"]) for r in rows}) == 3
    assert stats["pending"] == 3 and all("copy" in r["match_reason"] for r in rows)


def test_only_new_copies_after_partial(monkeypatch):
    rows, _ = run(dict(LI, qty_sold=2), {"sold": True, "price": 9.99, "qty_sold": 3, "best_offer_accepted": False}, mp=monkeypatch)
    assert [r["external_id"] for r in rows] == ["ebay:v1|198843593527|0#q3"]
    rows, _ = run(dict(LI, qty_sold=3), {"sold": True, "price": 9.99, "qty_sold": 3, "best_offer_accepted": False}, mp=monkeypatch)
    assert rows == []


def test_single_copy_unchanged(monkeypatch):
    rows, _ = run(LI, {"sold": True, "price": 9.99, "qty_sold": 1, "best_offer_accepted": False}, mp=monkeypatch)
    assert [r["external_id"] for r in rows] == [LI["external_id"]] and "copy" not in rows[0]["match_reason"]


def test_known_sale_not_doubled(monkeypatch):
    rows, stats = run(LI, {"sold": True, "price": 9.99, "qty_sold": 2, "best_offer_accepted": False},
                      known={prices.sale_key(LI["external_id"])}, mp=monkeypatch)
    assert [r["external_id"] for r in rows] == ["ebay:v1|198843593527|0#q2"] and stats["duplicate_skipped"] == 1
