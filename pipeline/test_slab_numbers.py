"""slab_numbers.py: graded listings with no card number in the title (David 2026-12-21)."""
import os
from datetime import datetime, timezone

import pytest

os.environ.setdefault("SUPABASE_URL", "test")
os.environ.setdefault("SUPABASE_SERVICE_KEY", "test")
import collect_sales as cs
import settings as cfg
import slab_numbers as sn
from match import Matcher

T = datetime(2026, 12, 21, 21, 0, tzinfo=timezone.utc)
SETS = [{"id": "1", "name": "The Path to Hokage", "code": "PTH", "kind": "Main"}]


def card(num, printings):
    return {"id": f"1:{num}", "set_id": "1", "number": num, "name": "Sakura Haruno", "printings": printings,
            "editions": ["1st Edition", "Unlimited"], "rarity": ""}


M = Matcher([card("N-003", ["Normal", "Diamond foil"]), card("N-021", ["Super Rare"]),
             card("N-027", ["Normal", "Diamond foil"])], SETS)
SAKURA = "Bandai 2006 Naruto CCG S1 Sakura Haruno Holo PSA 9 (POP 2) New Cert (Offer)"
EXT = "ebay:v1|920267272133|0"
LABEL = {"CardNumber": "N021", "Brand": "NARUTO CCG SERIES 1: THE PATH TO THE HOKAGE", "Variety": "1ST EDITION", "Grade": "9"}


def item(title=SAKURA, price="3200.00"):
    return {"itemId": "v1|920267272133|0", "title": title, "price": {"value": price, "currency": "USD"},
            "buyingOptions": ["FIXED_PRICE", "BEST_OFFER"], "itemWebUrl": "u", "image": {}}


@pytest.fixture
def db(monkeypatch):
    t = {}
    monkeypatch.setattr(sn.supa, "select", lambda *a, **k: [dict(r) for r in t.values()])
    monkeypatch.setattr(sn.supa, "upsert", lambda table, rows, on: t.update({r["external_id"]: r for r in rows}))
    return t


def go(specs, info=None, it=None, psa_calls=1):
    asked = []

    def psa_info(cert, budget, card_id, stats):
        budget.spend()
        asked.append(cert)
        return info
    it, stats = it or item(), {}
    specs_calls = []
    rows = sn.run({EXT: it}, "tok", cs.Budget(9), stats, T, build=lambda i: cs.prices.to_listing(i, M, T.isoformat()),
                  specs_of=lambda *a: specs_calls.append(1) or specs, cert_of=cs.parse_cert, psa_info=psa_info,
                  psa_budget=cs.Budget(psa_calls), out_of_calls=cs.OutOfCalls)
    return rows, asked, len(specs_calls), stats


def test_only_graded_naruto_ccg_titles_without_a_number():
    c = lambda title: sn.is_candidate(item(title), M)
    assert c(SAKURA)
    assert not c("Bandai 2006 Naruto CCG S1 Sakura Haruno Holo")                 # raw
    assert not c("Naruto CCG Sakura Haruno N-021 PSA 9")                         # has a number
    assert not c("Naruto Kayou Sakura Haruno PSA 9 CCG")
    assert not c("2006 Japanese Bandai Naruto CCG Sakura Haruno PSA 9")
    assert not c("Naruto CCG Tenten PSA 9")                                      # no card by that name here


def test_seller_card_number_is_enough_and_costs_no_psa_call(db):
    rows, asked, _, _ = go({"Card Number": "021", "Certification Number": "12345678"}, LABEL)
    assert rows[EXT]["card_id"] == "1:N-021" and not asked and db[EXT]["source"] == "eBay item details"


def test_psa_label_gives_card_and_edition_and_is_remembered(db):
    rows, asked, _, _ = go({"Certification Number": "12345678"}, LABEL)
    r = rows[EXT]
    assert (r["card_id"], r["edition"], r["grader"], r["grade"]) == ("1:N-021", "1st Edition", "PSA", "9")
    assert r["title"] == SAKURA and "PSA label" in r["match_reason"] and asked == ["12345678"]
    rows, asked, specs_calls, _ = go({}, None)                                   # next sweep: no lookups at all
    assert rows[EXT]["card_id"] == "1:N-021" and not asked and not specs_calls


def test_no_psa_calls_left_waits_for_the_next_run(db):
    rows, asked, _, stats = go({"Certification Number": "12345678"}, LABEL, psa_calls=0)
    assert not rows and db[EXT]["status"] == "psa" and stats["slab_waiting_psa"] == 1
    rows, _, specs_calls, _ = go({}, LABEL)
    assert rows[EXT]["card_id"] == "1:N-021" and not specs_calls


@pytest.mark.parametrize("label", [dict(LABEL, Grade="8"), dict(LABEL, CardNumber="N150"), dict(LABEL, CardNumber=""), None])
def test_wrong_or_empty_label_is_never_saved(db, label):
    rows, _, _, _ = go({"Certification Number": "12345678"}, label)
    assert not rows and db[EXT]["status"] == "unknown"


def test_failed_lookup_is_retried_then_dropped(db):
    for _ in range(sn.MAX_TRIES):
        assert go(None)[2] == 1
    assert go(None)[2] == 0
