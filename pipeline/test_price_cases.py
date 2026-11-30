"""A06: real price cases (price_cases.json) that the price parser must pass.

The same file and the same test run in jonin-site (pipeline/) and in the Sleepers scanner (jonin/), so the
two copies of prices.py can't drift apart without a test failing. Cases marked "open_question" are known
misses waiting for David's decision: they are listed, not failed.
"""
import json
from pathlib import Path

import prices

HERE = Path(__file__).resolve().parent
CASES = json.loads((HERE / "price_cases.json").read_text())["cases"]


def got(c):
    t, card = c["title"], c["card"]
    out = {"grade": list(prices.parse_grade(t)), "printing": prices.parse_printing(t, card)[0],
           "edition": prices.parse_edition(t, card)[0]}
    if "condition" in c["expect"]:
        out["condition"] = prices.parse_condition(t)[0]
    return out


def misses(c):
    g = got(c)
    return {k: (g[k], v) for k, v in c["expect"].items() if v is not None and g[k] != v}


def test_real_price_cases():
    bad = [(c["sale_id"], c["title"], misses(c)) for c in CASES if "open_question" not in c and misses(c)]
    assert not bad, "\n".join(f"sale {i}: {t!r} -> {m}" for i, t, m in bad)


def test_open_questions_still_open():
    """When a fix makes an open question pass, move it out of 'open_question' so it is guarded from then on."""
    open_q = [c for c in CASES if "open_question" in c]
    for c in open_q:
        print(f"open: sale {c['sale_id']}: {c['open_question']}")
    assert all(misses(c) for c in open_q), "an open question now passes: drop its open_question"


def test_never_confidently_wrong_about_raw_vs_graded():
    """A05: a slab never reads as Raw and a raw card never reads as graded, in any case where the title says."""
    for c in CASES:
        want = c["expect"]["grade"]
        if want is not None:
            assert (got(c)["grade"][0] == "Raw") == (want[0] == "Raw"), c["title"]


# 2026-11-30: the hand-copy hash checks (CASES_SHA / PARSER_SHA) are gone. sleepers-scanner now copies the shared
# files from jonin-site automatically (its "Sync from jonin-site" workflow), so jonin-site is the only place to edit them.
