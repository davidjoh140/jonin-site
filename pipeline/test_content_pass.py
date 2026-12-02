"""Content pass (Dec 1): /help/ data coverage, sealed no-sale descriptions."""
import build_pages as B
import sealed_pages as SP
from export_cards import sales_coverage


def sale(i, card, source="eBay", **kw):
    return dict(id=i, card_id=card, price=kw.get("price", 10), status="approved", source=source,
                sold_at=kw.get("sold_at", "2026-11-25T00:00:00"), printing=kw.get("printing", "Normal"),
                edition=kw.get("edition", "Unlimited"), grader=kw.get("grader", "Raw"), grade="")


def test_coverage_counts_only_counted_sales():
    c = sales_coverage([sale(1, "A", sold_at="2025-12-03T00:00:00"), sale(2, "A", "Fanatics", grader="PSA"),
                        sale(3, "B", edition="?"), sale(4, "C", price=0)], 100, pending=5)
    assert c["sales"] == 2 and c["cards"] == 1 and c["total_cards"] == 100
    assert c["sources"] == {"eBay": 1, "Fanatics": 1} and c["graded"] == 1 and c["raw"] == 1
    assert c["first"] == "2025-12-03" and c["last"] == "2026-11-25" and c["pending"] == 5


def test_coverage_block_empty_without_data():
    assert B.coverage_block({}) == ""
    html = B.coverage_block({"sales": 3, "cards": 2, "total_cards": 10, "sources": {"eBay": 3}, "graded": 1, "raw": 2,
                             "first": "2025-12-03", "last": "2026-12-01", "pending": 0})
    assert 'id="coverage"' in html and "<b>2</b> of the 10 cards" in html and "December 3, 2025" in html
    assert "waiting to be checked" not in html


def test_no_sale_descriptions_short_and_factual():
    ps = [{"name": "X booster pack: Naruto art", "kind": "booster_pack", "parent": "x-pack", "set_name": "X",
           "released": "", "inside": None, "confirmed": False, "contents": ""},
          {"name": "X booster pack: Sasuke art", "kind": "booster_pack", "parent": "x-pack", "set_name": "X",
           "released": "", "inside": None, "confirmed": False, "contents": ""},
          {"name": "X starter deck", "kind": "starter", "parent": "", "set_name": "X", "released": "May 1, 2008",
           "inside": {"secs": [["main", [["1:N-1", "A", 3, "N-1"], ["1:N-2", "B", 37, "N-2"]]]]}, "confirmed": True,
           "contents": "1 deck"}]
    a, _, c = (SP.no_sale_desc(p, ps, "2008") for p in ps)
    assert "One of 2 pack arts" in a and "(2008)" in a
    assert "Full 40-card deck list" in c and "(May 1, 2008)" in c
    assert all(len(d) <= 160 and "sold prices" not in d for d in (a, c))
