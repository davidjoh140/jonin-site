import json
from pathlib import Path

import listing_backfill as b

ROOT = Path(__file__).resolve().parent.parent
J = json.loads((ROOT / "public" / "cards.json").read_text())
CARDS = [{"id": f"{c['s']}:{c['n']}", "set_id": c["s"], "number": c["n"], "name": c["name"]} for c in J["cards"]]


def test_queries():
    q = b.query
    assert q({"number": "N-US-010", "name": "Kiba Inuzuka"}) == "kiba inuzuka (us010,us-010,us10,nus010,n-us010)"
    assert q({"number": "N-226", "name": "Kiba Inuzuka & Akamaru"}) == "kiba inuzuka akamaru (226,n226,n-226)"
    assert q({"number": "PRUS010b", "name": "Sakura Haruno"}) == "sakura haruno (prus010,prus-010,us010)"
    assert q({"number": "N-1037-ALT", "name": "X"}) == "x (1037,n1037,n-1037)"
    assert q({"number": "J-010", "name": "Fire Style: Fire Ball Jutsu"}) == "fire style fire ball jutsu (010,j010,j-010,10)"


def test_every_card_gets_a_search():
    missing = [c["number"] for c in CARDS if not b.query(c)]
    assert len(missing) <= 5, missing       # METAL-3 etc. are fine to skip


class Out(Exception):
    pass


def test_rotation_moves_on_and_wraps(monkeypatch):
    monkeypatch.setattr(b.cfg, "BACKFILL_CARDS_PER_RUN", 3)
    cards = [{"id": f"1:N-00{i}", "number": f"N-00{i}", "name": f"Card {i}"} for i in range(1, 5)]
    asked, got = [], []

    def search(tok, q, budget, pages, flt=None, category_ids=None):
        asked.append(q)
        yield {"itemId": q}
    stats = {}
    done, complete, seen = b.run(search, None, None, cards, got.append, stats, Out, start=3)
    assert done == 3
    assert asked[0].startswith("card 4") and asked[1].startswith("card 1") and stats["backfill_next"] == 2
    assert len(got) == 3 and stats["backfill_seen"] == 3
    assert complete == {"1:N-004", "1:N-001", "1:N-002"} and len(seen) == 3


def test_out_of_calls_keeps_place(monkeypatch):
    monkeypatch.setattr(b.cfg, "BACKFILL_CARDS_PER_RUN", 3)
    cards = [{"id": f"1:N-00{i}", "number": f"N-00{i}", "name": f"Card {i}"} for i in range(1, 5)]

    def search(tok, q, budget, pages, flt=None, category_ids=None):
        raise Out
        yield
    stats = {}
    assert b.run(search, None, None, cards, lambda it: None, stats, Out, start=1)[0] == 0
    assert stats["backfill_next"] == 1 and stats["backfill_stopped"]


def test_one_digit_numbers_stay_padded():
    assert b.query({"number": "N-001", "name": "Naruto Uzumaki"}) == "naruto uzumaki (001,n001,n-001)"


def test_full_page_is_not_complete(monkeypatch):
    monkeypatch.setattr(b.cfg, "BACKFILL_CARDS_PER_RUN", 1)
    cards = [{"id": "1:N-001", "number": "N-001", "name": "Naruto Uzumaki"}]

    def search(tok, q, budget, pages, flt=None, category_ids=None):
        for i in range(200):
            yield {"itemId": str(i)}
    _, complete, seen = b.run(search, None, None, cards, lambda it: None, {}, Out, start=0)
    assert complete == set() and len(seen) == 200      # 200 = page full, more may exist: can't tell what ended
