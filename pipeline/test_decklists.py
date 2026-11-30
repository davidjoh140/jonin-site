"""Decklists (deck_cards, 2026-11-30): sealed pages get "inside", card pages get "dk"."""
import sys

import build_pages as B
import export_cards
import sealed_export
import sealed_pages as SP

PRODUCTS = [
    {"id": "1-starter-naruto", "set_id": "1", "name": "The Path to Hokage starter deck: Naruto", "kind": "starter", "slug": "naruto"},
    {"id": "1-starter-naruto-1", "set_id": "1", "name": "The Path to Hokage starter deck: Naruto #1", "kind": "starter",
     "slug": "naruto-1", "parent_id": "1-starter-naruto"},
    {"id": "1-starter-naruto-2", "set_id": "1", "name": "The Path to Hokage starter deck: Naruto #2", "kind": "starter",
     "slug": "naruto-2", "parent_id": "1-starter-naruto"},
    {"id": "3-gaara", "set_id": "3", "name": "Curse of the Sand theme deck: Gaara", "kind": "theme", "slug": "gaara"},
]


def row(p, cid, qty, sec="main", sort=0, name="X", src="bandaicg"):
    return {"product_id": p, "card_id": cid, "number": cid.split(":")[-1] if cid else None, "name": name, "qty": qty,
            "section": sec, "sort": sort, "source": src}


DECKS = [row("1-starter-naruto-1", "1:N-025", 1), row("1-starter-naruto-1", "1:J-001", 2, sort=1),
         row("1-starter-naruto-1", "1:J-012", 2, "sideboard"),
         row("1-starter-naruto-2", "1:N-025", 1), row("1-starter-naruto-2", "1:J-001", 2, sort=1),
         row("1-starter-naruto-2", "1:J-008", 2, "sideboard"),
         row("3-gaara", "1:J-001", 1, "sideboard red"), row("3-gaara", "3:N-112", 1, sort=3),
         row("3-gaara", None, 2, "sideboard red", name="Yukie Fukikaze")]


def test_sections_main_first_in_source_order():
    d = sealed_export.decklists(PRODUCTS, DECKS)
    assert [s[0] for s in d["3-gaara"]["secs"]] == ["main", "sideboard red"]
    assert d["1-starter-naruto-1"]["secs"][0][1] == [["1:N-025", "X", 1, "N-025"], ["1:J-001", "X", 2, "J-001"]]
    assert d["3-gaara"]["secs"][1][1][1] == ["", "Yukie Fukikaze", 2, ""]


def test_parent_shows_the_main_deck_its_versions_share():
    d = sealed_export.decklists(PRODUCTS, DECKS)
    assert d["1-starter-naruto"]["shared"] and [s[0] for s in d["1-starter-naruto"]["secs"]] == ["main"]
    other = [r for r in DECKS if not (r["product_id"] == "1-starter-naruto-2" and r["card_id"] == "1:J-001")]
    assert "1-starter-naruto" not in sealed_export.decklists(PRODUCTS, other)   # mains differ: no shared list


def test_export_inside_and_card_dk():
    out = sealed_export.build(PRODUCTS, [], [], [], [], deck_cards=DECKS)["products"]
    assert "inside" in next(p for p in out if p["id"] == "3-gaara")
    cards = [{"id": "1:J-001", "set_id": "1", "number": "J-001", "name": "Kunai"},
             {"id": "1:J-002", "set_id": "1", "number": "J-002", "name": "Cross-Shaped Shuriken"}]
    data = export_cards.build([{"id": "1", "name": "The Path to Hokage", "kind": "Main"}], cards, products=PRODUCTS, deck_cards=DECKS)
    by = {c["n"]: c for c in data["cards"]}
    assert by["J-001"]["dk"] == ["1-starter-naruto-1", "1-starter-naruto-2", "3-gaara"]
    assert "dk" not in by["J-002"]


def test_inside_block_links_known_cards():
    SP.setup(sys.modules["build_pages"])
    B.CARD_INDEX["1:J-001"] = {"s": "1", "n": "J-001", "name": "Kunai"}
    ps = sealed_export.build(PRODUCTS, [], [], [], [], deck_cards=DECKS)["products"]
    for p in ps:
        p["parent"] = p.get("parent") or ""
    html = SP.inside_block(next(p for p in ps if p["id"] == "3-gaara"), ps)
    assert 'href="/card/1-j-001/">Kunai</a>' in html and "Sideboard (red)" in html and "Yukie Fukikaze" in html
    shared = SP.inside_block(next(p for p in ps if p["id"] == "1-starter-naruto"), ps)
    assert "same main deck" in shared and "Naruto #1" in shared
