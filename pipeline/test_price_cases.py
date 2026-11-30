"""A06: real price cases (price_cases.json) that the price parser must pass.

The same file and the same test run in jonin-site (pipeline/) and in the Sleepers scanner (jonin/), so the
two copies of prices.py can't drift apart without a test failing. Cases marked "open_question" are known
misses waiting for David's decision: they are listed, not failed.
"""
import hashlib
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


def test_cases_file_is_the_shared_copy():
    """Both repos must carry the exact same cases file. Update this hash in both repos when the cases change."""
    digest = hashlib.sha256((HERE / "price_cases.json").read_bytes()).hexdigest()[:16]
    assert digest == CASES_SHA, f"price_cases.json changed ({digest}); copy it to the other repo and update CASES_SHA"


def test_parser_is_the_shared_copy():
    """A03: prices.py and match.py are one parser kept in two repos. Edit them in jonin-site, copy both files to
    the scanner's jonin/ folder unchanged, and update PARSER_SHA in both copies of this test."""
    digest = hashlib.sha256(b"".join((HERE / f).read_bytes() for f in ("prices.py", "match.py"))).hexdigest()[:16]
    assert digest == PARSER_SHA, f"parser changed ({digest}); copy prices.py + match.py to the other repo and update PARSER_SHA"


CASES_SHA = "2c5c3a86c230577b"
PARSER_SHA = "1ff40501b4b14dca"
