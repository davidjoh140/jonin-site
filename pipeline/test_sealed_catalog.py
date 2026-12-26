"""Sealed catalog redesign (2026-12-01): export fields (families, photo kind, year) and the /sealed/ page builder."""
import json
import re
import sys

import build_pages as B
import sealed_export
import sealed_pages as SP

SP.setup(sys.modules[B.__name__])

SETS = [{"id": "1", "name": "The Path to Hokage", "rel": "Apr 28, 2006", "kind": "Main", "symbol": ""},
        {"id": "T2", "name": "Untouchables (tin)", "rel": "", "kind": "Tin", "symbol": ""}]
PRODUCTS = [
    {"id": "1-booster-box", "set_id": "1", "name": "The Path to Hokage booster box", "kind": "booster_box", "slug": "pth-box",
     "image_url": "https://jonin.cards/img/sealed/1-booster-box.webp", "public": True},
    {"id": "1-booster-pack", "set_id": "1", "name": "The Path to Hokage booster pack", "kind": "booster_pack", "slug": "pth-pack",
     "public": False},
    {"id": "1-booster-pack-gold", "set_id": "1", "name": "The Path to Hokage booster pack: Gold Naruto art", "kind": "booster_pack",
     "slug": "pth-pack-gold", "parent_id": "1-booster-pack", "art": "Gold Naruto", "public": True,
     "image_url": "https://img.jonin.cards/site/sealed/x.webp"},
    {"id": "1-booster-pack-silver", "set_id": "1", "name": "The Path to Hokage booster pack: Silver Naruto art", "kind": "booster_pack",
     "slug": "pth-pack-silver", "parent_id": "1-booster-pack", "art": "Silver Naruto", "public": True},
    {"id": "t2-tin", "set_id": "T2", "name": "Untouchables tin", "kind": "tin", "slug": "untouchables-tin", "public": True},
]
SALES = [{"product_id": "1-booster-pack", "price": 120, "edition": "", "sold_at": "2026-11-30T10:00:00Z", "url": "https://www.ebay.com/itm/1"},
         {"product_id": "1-booster-pack-gold", "price": 300, "edition": "1st Edition", "sold_at": "2026-11-01T10:00:00Z", "url": ""}]
LISTINGS = [{"product_id": "1-booster-pack", "price": 99, "title": "pack", "url": "https://www.ebay.com/itm/2"},
            {"product_id": "1-booster-pack-silver", "price": 80, "title": "silver", "url": "https://www.ebay.com/itm/3",
             "image_url": "https://i.ebayimg.com/images/g/a/s-l225.jpg"}]
SOURCES = [{"r2_url": "https://img.jonin.cards/site/sealed/x.webp", "source_url": "community:5:u/a/1.jpg"}]


def data():
    return sealed_export.build(PRODUCTS, SETS, [], SALES, LISTINGS, image_sources=SOURCES)


def test_only_public_products_and_hidden_parent_becomes_family():
    d = data()
    assert [p["id"] for p in d["products"]] == ["1-booster-box", "1-booster-pack-gold", "1-booster-pack-silver", "t2-tin"]
    (f,) = d["families"]
    assert f["id"] == "1-booster-pack" and f["kids"] == ["1-booster-pack-gold", "1-booster-pack-silver"]
    # the family keeps only the sales / listings that don't name an art: no double counting with its arts
    assert [x[0] for x in f["recent"]] == [120.0] and f["live_n"] == 1 and f["stats"]["n"] == 1


def test_photo_kind_year_family_and_community_credit():
    by = {p["id"]: p for p in data()["products"]}
    assert by["1-booster-box"]["photo"] == "picked" and by["1-booster-box"]["year"] == "2006"
    assert by["1-booster-pack-silver"]["photo"] == "listing"          # borrowed from its own listing, not picked
    assert by["t2-tin"]["photo"] == "" and by["t2-tin"]["year"] == ""
    assert by["1-booster-pack-gold"]["family"] == "The Path to Hokage booster pack"
    assert by["1-booster-pack-gold"]["credit"] == "Community photo"
    assert by["1-booster-pack-gold"]["stats"]["n"] == 1               # its own sale only


def test_year_of():
    assert sealed_export.year_of("Mid 2008 (approx.)") == "2008" and sealed_export.year_of("") == ""


def setup_pages(tmp_path, monkeypatch, d):
    f = tmp_path / "sealed.json"
    f.write_text(json.dumps(d))
    monkeypatch.setattr(SP, "DATA", str(f))
    monkeypatch.setattr(SP, "_FAMS", None)
    monkeypatch.setattr(SP, "_BY_SET", None)
    for k in ("hsearch", "igh", "cssv", "premv", "fbv", "acctv"):     # filled in by build_pages.main()
        monkeypatch.setattr(B, "HEAD", B.HEAD.replace("{" + k + "}", "x"))
    monkeypatch.setattr(B, "FOOT", B.FOOT.replace("{hsv}", "x").replace("{fbv}", "x"))
    return {s["id"]: s for s in SETS}


def test_index_lists_every_product_once_with_family_box(tmp_path, monkeypatch):
    d = data()
    sets = setup_pages(tmp_path, monkeypatch, d)
    html = SP.index_page(SP.load(), sets)
    assert html.count("<h1") == 1 and "Naruto CCG Sealed Products</h1>" in html
    for p in d["products"]:
        assert html.count(f'class="sxt" data-id="{p["id"]}"') == 1
        assert f'href="/sealed/{p["slug"]}/"' in html
    assert html.count('class="sxfam"') == 1 and 'data-n="2"' in html
    assert "Version not stated: last verified sale $120" in html
    assert 'id="set-1"' in html and 'id="set-t2"' in html                # set pages link to /sealed/#set-<id>
    # not enough verified sales: catalog title, no sale sort, no "has verified sales" filter
    assert "Price Guide" not in html.split("</title>")[0]
    assert 'value="hi"' not in html and 'name="sold"' not in html
    ld = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', html).group(1))
    items = ld["@graph"][0]["mainEntity"]
    assert items["numberOfItems"] == 4 and "offers" not in json.dumps(ld)
    # personal data is never in the built page
    assert 'id="smine" hidden' in html and "collection_sealed" not in html


def test_listing_photo_is_labelled_and_never_a_category_photo(tmp_path, monkeypatch):
    d = data()
    sets = setup_pages(tmp_path, monkeypatch, d)
    html = SP.index_page(SP.load(), sets)
    assert "Listing photo" in html
    nav = html.split('class="sxcats"')[1].split("</nav>")[0]
    assert "ebayimg" not in nav


def test_category_pages_need_enough_products():
    ps = [{"kind": "booster_box"}] * SP.CATEGORY_MIN + [{"kind": "tin"}] * 4
    cats = SP.category_pages(ps)
    assert list(cats) == ["booster_box"] and cats["booster_box"][0] == "booster-boxes"


def test_category_slugs_never_clash_with_product_slugs():
    words = {v[0] for v in SP.CATEGORY.values()}
    prods = json.load(open(SP.DATA))["products"] if __import__("os").path.isfile(SP.DATA) else []
    assert not words & {p["slug"] for p in prods}


def test_variant_label():
    assert SP.variant_label({"art": "Gold Naruto", "kind": "booster_pack", "name": "x"}) == "Gold Naruto art"
    assert SP.variant_label({"art": "", "kind": "starter", "name": "Quest for Power starter deck A-1",
                             "family": "Quest for Power starter decks"}) == "A-1"
    assert SP.variant_label({"art": "Sasuke", "kind": "starter", "name": "x: Sasuke"}) == "Sasuke"
