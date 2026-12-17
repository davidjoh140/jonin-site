from export_cards import top_sales, version_label, grade_ranges


def sale(i, card, price, **kw):
    return dict(id=i, card_id=card, price=price, status=kw.pop("status", "approved"), sold_at="2026-11-25T00:00:00",
                printing=kw.get("printing", "Normal"), edition=kw.get("edition", "Unlimited"),
                grader=kw.get("grader", "Raw"), grade=kw.get("grade", ""))


def test_one_spot_per_card_using_its_best_sale():
    t = top_sales([sale(1, "A", 50), sale(2, "A", 400, printing="Diamond foil"), sale(3, "B", 100)])
    assert t["A"][0] == 1 and t["A"][2] == "Unlimited · Diamond foil · Raw"
    assert t["B"][0] == 2


def test_skips_unapproved_and_unknown_versions():
    t = top_sales([sale(1, "A", 900, status="pending"), sale(2, "A", 900, printing="?"), sale(3, "A", 10)])
    assert t["A"][0] == 1 and t["A"][1] == 1   # band of the $10 sale


def test_version_label_graded():
    assert version_label({"edition": "1st Edition", "printing": "Flat foil", "grader": "PSA", "grade": "10"}) == \
        "1st Edition · Flat foil · PSA 10"


def test_attrs_only_approved():
    import export_cards as ec
    rows = [{"card_id": "1:N-1", "field": "element", "value": "Fire", "status": "approved"},
            {"card_id": "1:N-1", "field": "turn_cost", "value": "3", "status": "approved"},
            {"card_id": "1:N-1", "field": "village", "value": "Leaf", "status": "pending"},
            {"card_id": "1:N-2", "field": "hand_cost", "value": "x", "status": "approved"}]
    assert ec.attr_map(rows) == {"1:N-1": {"el": "Fire", "tc": 3}}


def test_load_skips_reviewed():
    import load_card_attrs as la
    rows = [["1:N-1", "element", "Fire", 0.99, True, [1, 2, 3, 4]],
            ["1:N-2", "element", "Water", 0.5, False, [1, 2, 3, 4]],
            ["1:N-3", "element", "Wind", 0.9, True, [1, 2, 3, 4]],
            ["9:X", "element", "Wind", 0.9, True, [1, 2, 3, 4]]]
    existing = {("1:N-1", "element"): {"status": "approved", "guess": "Earth", "sure": True},
                ("1:N-2", "element"): {"status": "pending", "guess": "Water", "sure": False}}
    sent = la.to_send(rows, existing, {"1:N-1", "1:N-2", "1:N-3"})
    assert [r["card_id"] for r in sent] == ["1:N-3"]


def test_price_range_typical_copy_of_most_common_version():
    from export_cards import price_range
    s = lambda p, g="Raw", st="approved", pr="Normal", ed="Unlimited": {"price": p, "grader": g, "status": st, "printing": pr, "edition": ed}
    # normal Unlimited raw, middle half of 8 sales; foil 1st Ed and graded sales ignored
    assert price_range([s(p) for p in (3, 12, 14, 15, 18, 20, 22, 400)] + [s(5000, "PSA"), s(900, pr="Diamond foil", ed="1st Edition")]) == ([12, 22], "raw", ("Normal", "Unlimited"))
    assert price_range([s(13.5, ed="1st Edition"), s(22, ed="1st Edition"), s(80, pr="Wavy foil")]) == ([13, 22], "raw", ("Normal", "1st Edition"))
    # raw and graded never mix (David, Dec 6 2026): slab-only cards get no raw range
    assert price_range([s(1247, "PSA")]) is None
    assert price_range([s(50, st="pending")]) is None
    # one-edition cards (promos, tins): edition "" stays "", never "Unlimited"
    assert price_range([s(19, ed=""), s(28, ed="")]) == ([19, 28], "raw", ("Normal", ""))


def test_graded_headline_is_psa_10_else_highest_psa_grade():
    from export_cards import graded_headline
    s = lambda p, g="PSA", gd="10", ed="Unlimited", pr="Normal": {"price": p, "grader": g, "grade": gd, "status": "approved", "printing": pr, "edition": ed}
    # PSA 10 wins; PSA 9, BGS 10 and raw sales don't move it
    assert graded_headline([s(500), s(600), s(90, gd="9"), s(3000, "BGS", "10"), s(5, "Raw", "")]) == ([500, 600], "PSA 10", ("Normal", "Unlimited"))
    # no PSA 10: the highest PSA grade with sales, labelled with that grade
    assert graded_headline([s(420, gd="9"), s(150, gd="8")]) == ([420, 420], "PSA 9", ("Normal", "Unlimited"))
    # BGS / CGC only: no headline (they show in the grade table)
    assert graded_headline([s(800, "BGS", "9.5"), s(300, "CGC", "10")]) is None
    assert graded_headline([s(5, "Raw", "")]) is None
    # one-edition cards keep edition ""
    assert graded_headline([s(1900, ed=""), s(2800, ed="")]) == ([1900, 2800], "PSA 10", ("Normal", ""))


def test_range_basis_counts_the_sales_behind_the_range():
    from export_cards import range_basis
    s = lambda p, d, g="Raw", ed="": {"price": p, "grader": g, "status": "approved", "printing": "Normal", "edition": ed, "sold_at": d}
    sales = [s(10, "2026-11-01T00:00:00"), s(12, "2026-11-14T00:00:00"), s(500, "2026-11-20", "PSA"), s(9, "2026-10-01", ed="1st Edition")]
    for x in sales:
        x["grade"] = "10" if x["grader"] == "PSA" else ""
    assert range_basis(sales, "raw", ("Normal", "")) == (2, "2026-11-14")
    assert range_basis(sales, "PSA 10", ("Normal", "")) == (1, "2026-11-20")


def test_card_history_keeps_raw_and_each_grade_apart():
    from export_cards import card_history
    s = lambda i, p, d, g="Raw", gd="": {"id": i, "card_id": "1:N-1", "price": p, "grader": g, "grade": gd, "status": "approved",
                                         "printing": "Normal", "edition": "Unlimited", "sold_at": d}
    sales = [s(1, 5, "2026-10-01"), s(2, 6, "2026-10-05"), s(3, 7, "2026-11-01"),
             s(4, 500, "2026-10-02", "PSA", "10"), s(5, 520, "2026-10-09", "PSA", "10"), s(6, 540, "2026-11-02", "PSA", "10"),
             s(7, 90, "2026-11-03", "PSA", "9")]                       # only 1 PSA 9 sale: no line
    h = card_history(sales)["1:N-1"]["l"]
    assert [l["g"] for l in h] == ["Raw", "PSA 10"]
    assert h[0]["s"] == [["2026-10-01", 5], ["2026-10-05", 6], ["2026-11-01", 7]]
    assert all(p >= 500 for _, p in h[1]["s"])


def test_sale_photos_come_down_after_the_window(tmp_path):
    from datetime import datetime, timezone
    import json
    import export_cards as ex
    now = datetime(2026, 11, 29, tzinfo=timezone.utc)
    site, raw = tmp_path / "sales", tmp_path / "raw"
    site.mkdir(); raw.mkdir()
    for n in ("kakashi-pr-071-psa-10-5.jpg", "naruto-n-1-raw-6.jpg", "7.jpg"):
        (site / n).write_bytes(b"x"); (raw / n).write_bytes(b"x")
    tiles = tmp_path / "tiles.json"
    tiles.write_text(json.dumps({"kakashi-pr-071-psa-10-5.jpg": {"status": "ok"}, "naruto-n-1-raw-6.jpg": {"status": "ok"}}))
    sales = [{"id": 5, "sold_at": "2026-11-14T00:00:00", "image_url": "https://i.ebayimg.com/a.jpg"},   # recent: kept
             {"id": 6, "sold_at": "2026-08-01", "image_url": "https://i.ebayimg.com/b.jpg"}]            # 120 days: removed
    # sale 7 is no longer in the approved list: removed
    assert ex.prune_sale_photos(sales, now, dirs=(site, raw), tiles=tiles) == 4
    assert sorted(p.name for p in site.iterdir()) == ["kakashi-pr-071-psa-10-5.jpg"]
    assert json.loads(tiles.read_text()) == {"kakashi-pr-071-psa-10-5.jpg": {"status": "ok"}}
    assert ex.photo_in_window({"sold_at": "2026-11-14"}, now) and not ex.photo_in_window({"sold_at": "2026-08-01"}, now)
    assert ex.photo_in_window({"sold_at": "2026-08-01", "source": "Private"}, now)
    assert ex.sale_photo({"id": 6, "sold_at": "2026-08-01", "image_url": "https://i.ebayimg.com/b.jpg"}) == ""


def test_grade_ranges_rough_band_per_grade():
    S = lambda p, g='Raw', gr='', ed='Unlimited': dict(card_id='X', price=p, status='approved', grader=g, grade=gr, edition=ed)
    out = grade_ranges([S(1800, 'PSA', '9'), S(2500, 'PSA', '9'), S(2100, 'PSA', '9'), S(2029, 'PSA', '9'),
                                     S(9800, 'PSA', '10'), S(14500, 'PSA', '10'), dict(S(50), status='pending'),
                                     S(12500, 'PSA', '10', '1st Edition'), S(900, ed='?'), S(40, ed='')])
    # editions are never pooled; unknown edition left out; no edition recorded -> ""
    assert out == {'X': {'Unlimited': {'PSA 9': [1500, 2500, 4], 'PSA 10': [9500, 15000, 2]},
                         '1st Edition': {'PSA 10': [10000, 10000, 1]}, '': {'Raw': [40, 40, 1]}}}


def test_recent_big_sales_one_per_card_in_window():
    import datetime
    from export_cards import recent_big_sales

    def s(i, card, price, day, **kw):
        x = sale(i, card, price, **kw)
        x["sold_at"] = day + "T12:00:00"
        return x
    rows = [s(1, "A", 900, "2026-11-20"), s(2, "A", 1500, "2026-11-10", grader="PSA", grade="10"),
            s(3, "A", 5000, "2026-10-01"),                                   # outside the window
            s(4, "B", 700, "2026-11-30"), s(5, "C", 99999, "2026-11-30", status="pending"),
            s(6, "D", 800, "2026-11-30", printing="?")]
    out = recent_big_sales(rows, today=datetime.date(2026, 12, 1), days=30, n=5)
    assert out["from"] == "2026-11-01" and out["to"] == "2026-12-01"
    assert [r[0] for r in out["sales"]] == ["A", "B"]
    assert out["sales"][0][1] == 1500 and out["sales"][0][2] == "Unlimited · Normal · PSA 10"


def test_lists_sale_cards_uses_the_one_count(tmp_path, monkeypatch):
    # Week 1 trust stops (Dec 1): /lists/ shows price_stats() cards, the same as the homepage (db/074) and the price
    # guide: counted sales of a known version. Unknown printings and sales with no card don't count.
    import json
    import export_cards as ec
    monkeypatch.setattr(ec, "LISTS_RECENT", tmp_path / "r.json")
    counted = [sale(1, "A", 10), sale(2, "A", 20), sale(3, "B", 5, printing="?"), sale(4, None, 9), sale(5, "C", 7)]
    ec.write_recent_big_sales(counted, counted)
    assert json.loads((tmp_path / "r.json").read_text())["sale_cards"] == ec.price_stats(counted)["cards"] == 2


def test_top100_lists_split_graded_and_raw():
    import export_cards as ex
    s = [dict(id=1, card_id="a:1", price=500, status="approved", grader="PSA", grade="10", printing="Normal", edition="1st", sold_at="2026-11-01"),
         dict(id=2, card_id="a:1", price=900, status="approved", grader="PSA", grade="9", printing="Normal", edition="1st", sold_at="2026-11-02"),
         dict(id=3, card_id="a:1", price=200, status="approved", grader="Raw", printing="Normal", edition="1st", sold_at="2026-11-03"),
         dict(id=4, card_id="b:2", price=300, status="approved", grader="", printing="Normal", edition="1st", sold_at="2026-11-04"),
         dict(id=5, card_id="c:3", price=999, status="pending", grader="PSA", grade="10", printing="Normal", edition="1st"),
         dict(id=6, card_id="d:4", price=50, status="approved", grader="BGS", grade="9.5", printing="?", edition="1st")]
    t = ex.top100_lists(s, n=10)
    assert [x["id"] for x in t["g"]] == [2]          # one spot per card, its best graded sale; pending and unknown printing out
    assert [x["id"] for x in t["r"]] == [4, 3]       # blank grader counts as raw
    data = {"cards": [{"s": "a", "n": "1"}, {"s": "b", "n": "2"}]}
    assert ex.attach_top100(data, s, fetch=lambda u, d: None) == 3
    assert data["cards"][0]["t100"]["g"][:3] == [1, 900, "1st · Normal · PSA 9"]
    assert data["cards"][0]["t100"]["r"][0] == 2


def test_set_pages_reveal_each_sets_top_five_without_photos():
    # David, Dec 7 2026: a set page's Most valuable row shows its top 5 cards' exact top sale, free.
    from export_cards import reveal_top_prices
    cards = [{"s": "9", "n": f"N-{i:03d}", "name": "x", "top": [100 + i, 2, "Unlimited · Normal · Raw", "2026-11-25"]} for i in range(7)]
    sales = [sale(i, f"9:N-{i:03d}", 1000 - i) for i in range(7)]
    reveal_top_prices({"cards": cards}, sales, fetch=lambda *a: (_ for _ in ()).throw(AssertionError("no photo fetch")))
    assert [len(c["top"]) for c in cards] == [8] * 5 + [4] * 2
    assert cards[0]["top"][4] == 1000 and cards[0]["top"][7] == "" and "rs" not in cards[0]


def test_promo_printing_of_set_card():
    """David, Dec 13 2026: a set card's promo printing counts as a promo when browsing; pimg = that printing's scan."""
    import export_cards
    sets = [{"id": "6", "name": "X", "kind": "Main", "sort": 0}]
    cards = [{"id": "6:N-US-010", "set_id": "6", "number": "N-US-010", "name": "Kiba", "rarity": "Uncommon",
              "rarity_code": "U", "printings": ["Normal", "Promo"], "editions": ["1st Edition"], "sort": 0},
             {"id": "6:N-US-025", "set_id": "6", "number": "N-US-025", "name": "Temari", "rarity": "Common",
              "rarity_code": "C", "printings": ["Normal", "1st Place prize"], "editions": [], "sort": 1},
             {"id": "P:PR005", "set_id": "6", "number": "PR005", "name": "Naruto", "rarity": "Promo",
              "rarity_code": "P", "printings": ["Promo"], "editions": [], "sort": 2},
             {"id": "6:N-1", "set_id": "6", "number": "N-1", "name": "A", "rarity": "Common",
              "rarity_code": "C", "printings": ["Normal"], "editions": [], "sort": 3}]
    scans = [{"id": 1, "card_id": "6:N-US-010", "public": True, "printing": "Promo", "image_url": "https://x/p.webp"}]
    out = {c["n"]: c for c in export_cards.build(sets, cards, scans)["cards"]}
    assert out["N-US-010"]["pv"] == "Promo" and out["N-US-010"]["pimg"] == "https://x/p.webp"
    assert out["N-US-025"]["pv"] == "1st Place prize" and "pimg" not in out["N-US-025"]
    assert "pv" not in out["PR005"] and "pv" not in out["N-1"]


def test_printing_art_skips_main_image_and_adds_thumbs():
    scans = [{"id": 1, "card_id": "1:N-1", "printing": "Normal", "quality": "clean", "public": True, "image_url": "https://x/a.webp"},
             {"id": 2, "card_id": "1:N-1", "printing": "Diamond foil", "quality": "clean", "public": True, "image_url": "https://x/d.webp"},
             {"id": 3, "card_id": "1:N-2", "printing": "Super Rare", "quality": "clean", "public": True, "image_url": "https://x/s.webp"}]
    from export_cards import printing_art
    out = printing_art(scans, thumb=lambda u: "T" if u.endswith("d.webp") else None)
    assert out == {"cards": {"1:N-1": {"Diamond foil": {"i": "https://x/d.webp", "t": "T"}}}}
