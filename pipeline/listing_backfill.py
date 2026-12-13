"""Card-by-card eBay search so card pages show every live listing, not only new ones (Dec 13).

Why: the hourly full sweep reads the first 2,000 results of each broad search, but eBay has ~138,000 live
listings in the Naruto card category (Kayou included), so long-running listings of most cards are never seen.
(Kiba Inuzuka N-US-010 showed 1 live listing of ~30 on eBay.) A search for one card's name and number is
small and exact ("kiba inuzuka us010" ~41 results), so each 15-minute run searches the next
BACKFILL_CARDS_PER_RUN cards and goes round the whole card list every few days. Results go through the
same matcher and save path as every other listing.
"""
import re

import settings as cfg
import supa

CATEGORY = "183454"   # eBay "CCG Individual Cards"


def number_terms(number):
    """Ways sellers write a card number: N-US-010 -> us010, us-010, us10, nus010, n-us010; N-226 -> 226, n226, n-226."""
    n = re.sub(r"(?<=\d)(?:[A-Z]|-ALT|-GENCON)$", "", (number or "").upper())
    m = re.fullmatch(r"([NJMC])-US-(\d+)", n)
    if m:
        d, x = m.group(2), m.group(1).lower()
        return [f"us{d}", f"us-{d}", f"us{int(d)}", f"{x}us{d}", f"{x}-us{d}"]
    m = re.fullmatch(r"(PR|PS|EX)(US)?-?(\d+)", n)
    if m:
        d, p = m.group(3), m.group(1).lower() + (m.group(2) or "").lower()
        return [f"{p}{d}", f"{p}-{d}"] + ([f"us{d}"] if m.group(2) else [])
    m = re.fullmatch(r"N-C-(\d+)", n)
    if m:
        d = m.group(1)
        return [f"c{d}", f"c-{d}", f"nc{d}", f"n-c{d}"]
    m = re.fullmatch(r"([A-Z]+)-?(\d+)", n)
    if m:
        d, x = m.group(2), m.group(1).lower()
        return [d, f"{x}{d}", f"{x}-{d}"] + ([str(int(d))] if d != str(int(d)) and int(d) >= 10 else [])   # "28" yes, "1" too broad
    return []


def query(card):
    """eBay keywords: the card's name plus (any one of) its number spellings."""
    name = re.sub(r"[^\w' ]+", " ", card.get("name") or "").lower()
    name = re.sub(r"\s+", " ", name).strip()
    terms = number_terms(card.get("number"))
    if not name or not terms:
        return None
    return f"{name} ({','.join(dict.fromkeys(terms))})"


def ordered(cards):
    """Cards with a usable search, one per distinct search (reprints and alt arts share it), in id order."""
    out, qs = [], set()
    for c in sorted(cards, key=lambda c: c["id"]):
        q = query(c)
        if q and q not in qs:
            qs.add(q)
            out.append(c)
    return out


def next_start():
    """Where the last run stopped (kept in pipeline_runs stats, no extra table)."""
    rows = supa.select("pipeline_runs", {"select": "stats", "job": "eq.collect_sales", "error": "is.null",
                                         "order": "started_at.desc", "limit": "20"})
    for r in rows:
        v = (r.get("stats") or {}).get("backfill_next")
        if isinstance(v, int):
            return v
    return 0


def run(search, tok, budget, cards, take, stats, out_of_calls, start=None):
    """Search the next cards; every item goes to take(). Returns (cards searched, complete card ids, seen ids):
    a card whose search ended before the page limit was seen in full, so a live listing of it that wasn't in
    the results has probably ended (collect_sales rechecks those first)."""
    todo = ordered(cards)
    complete, seen = set(), set()
    if not todo or cfg.BACKFILL_CARDS_PER_RUN <= 0:
        return 0, complete, seen
    same_query = {}
    for c in cards:
        q = query(c)
        if q:
            same_query.setdefault(q, []).append(c["id"])
    i = (next_start() if start is None else start) % len(todo)
    done = 0
    stats["backfill_seen"] = stats.get("backfill_seen", 0)
    try:
        while done < min(cfg.BACKFILL_CARDS_PER_RUN, len(todo)):
            c = todo[i]
            got = 0
            for it in search(tok, query(c), budget, cfg.BACKFILL_PAGES_PER_CARD, cfg.BACKFILL_FILTER,
                             category_ids=CATEGORY):
                got += 1
                stats["backfill_seen"] += 1
                seen.add(f"ebay:{it['itemId']}")
                take(it)
            if got < cfg.BACKFILL_PAGES_PER_CARD * 200:
                complete.update(same_query.get(query(c), [c["id"]]))
            done += 1
            i = (i + 1) % len(todo)
    except out_of_calls:
        stats["backfill_stopped"] = "call budget used up"
    stats["backfill_cards"] = done
    stats["backfill_next"] = i
    stats["backfill_of"] = len(todo)
    return done, complete, seen
