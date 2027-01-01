from datetime import datetime, timezone

import relist_check as rc

IMG = "https://i.ebayimg.com/images/g/{}/s-l{}.jpg"


def sale(id=1, item="111111111111", img="AAA", card="1:N-001", status="approved", **k):
    return {"id": id, "external_id": f"ebay:v1|{item}|0", "card_id": card, "image_url": IMG.format(img, 225),
            "status": status, "match_reason": "number N-001", "review_note": "auto v1", **k}


def listing(item="222222222222", img="AAA", card="1:N-001"):
    return {"external_id": f"ebay:v1|{item}|0", "card_id": card, "image_url": IMG.format(img, 1600)}


def got(start, end, seller="s1", qty=1):
    return {"seller": seller, "qty_listed": qty, "started_at": start, "ended_at": end}


OLD = got("2026-12-01T00:00:00.000Z", "2026-12-07T00:00:00.000Z")
NEW = got("2026-12-10T00:00:00.000Z", "2026-12-17T00:00:00.000Z")


def test_pairs_same_photo_any_size():
    assert len(rc.pairs([sale()], [listing()])) == 1


def test_pairs_skips():
    assert not rc.pairs([sale()], [listing(img="BBB")])
    assert not rc.pairs([sale()], [listing(card="2:N-001")])
    assert not rc.pairs([sale()], [listing(item="111111111111")])                       # the sale's own listing
    assert not rc.pairs([sale(image_url=None)], [listing()])
    assert not rc.pairs([sale(match_reason=rc.MARK + " with ...")], [listing()])         # flagged once already
    copies = [sale(), dict(sale(id=2), external_id="ebay:v1|111111111111|0#q2")]
    assert not rc.pairs(copies, [listing()])                                            # several copies sold


def test_relisted():
    assert rc.relisted(OLD, NEW)
    assert not rc.relisted(OLD, dict(NEW, seller="s2"))
    assert not rc.relisted(OLD, dict(NEW, started_at="2026-12-05T00:00:00.000Z"))        # was up before the sale
    assert not rc.relisted(OLD, dict(NEW, qty_listed=3))
    assert not rc.relisted(dict(OLD, seller=None), dict(NEW, seller=None))
    assert not rc.relisted(None, NEW) and not rc.relisted({"missing": True}, NEW)


def run(monkeypatch, status, new=NEW, **k):
    import collect_sales
    log = []
    monkeypatch.setattr(rc.supa, "select", lambda t, p: [sale(status=status)] if t == "sales" else [listing()])
    monkeypatch.setattr(rc.supa, "insert", lambda t, rows, **kw: log.append(("insert", t, rows)))
    monkeypatch.setattr(rc.supa, "update", lambda t, m, v: log.append(("update", t, v)))
    monkeypatch.setattr(rc.time, "sleep", lambda s: None)
    monkeypatch.setattr(collect_sales, "ebay_item", lambda u, ext, missing_ok: OLD if "1111" in ext else new)
    return rc.sweep(("x", "y"), datetime(2026, 12, 11, tzinfo=timezone.utc), **k), log


def test_sweep_approved_goes_back_with_hold_first(monkeypatch):
    n, log = run(monkeypatch, "approved")
    assert n["flagged"] == 1
    assert [x[:2] for x in log] == [("insert", "sale_notes"), ("update", "sales")]
    assert log[1][2]["status"] == "pending" and "itm/222222222222" in log[1][2]["match_reason"]


def test_sweep_waiting_sale_only_gets_the_note(monkeypatch):
    _, log = run(monkeypatch, "pending")
    assert "status" not in log[1][2]


def test_sweep_changes_nothing_when_not_a_relist_or_trial(monkeypatch):
    assert run(monkeypatch, "approved", new=dict(NEW, seller="s2"))[1] == []
    n, log = run(monkeypatch, "approved", write=False)
    assert n["flagged"] == 1 and log == []
