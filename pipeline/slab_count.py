"""One-off, read-only: how many slab listings does the sales collector miss? (plan v2, card page shopping, Nov 30)

Runs the slab searches once, matches each result to a card with the same rules as the collector,
and compares against the active listings already in the database. Writes nothing.
Logs counts only (this repo's Action logs are public): no titles, prices or item ids.
"""
from collections import Counter

import supa
from collect_sales import now, search, to_listing
from ebay_psa import EBAY, Budget, ebay_token
from match import Matcher
import requests
import settings as cfg

SLAB_QUERIES = ["naruto psa", "naruto bgs", "naruto cgc"]   # PLACEHOLDER (plan v2 option 1)
PAGES = 5                                                  # up to 1,000 results per search


def total(tok, q):
    r = requests.get(f"{EBAY}/buy/browse/v1/item_summary/search", params={"q": q, "limit": 1},
                     headers={"Authorization": f"Bearer {tok}", "X-EBAY-C-MARKETPLACE-ID": "EBAY_US"}, timeout=60)
    r.raise_for_status()
    return r.json().get("total", 0)


def main():
    t = now()
    tok = ebay_token()
    budget = Budget(40)
    matcher = Matcher(supa.select("cards"), supa.select("sets"))
    have = {r["external_id"]: r for r in supa.select("listings", {"select": "external_id,grader,state"})
            if (r.get("state") or "active") == "active"}
    have_slabs = sum(1 for r in have.values() if r.get("grader") not in (None, "", "Raw"))
    print(f"In database now: {len(have)} active listings, {have_slabs} graded")

    print("\neBay result counts for the collector's broad searches (it reads at most "
          f"{cfg.SALES_PAGES_PER_QUERY * 200} of each):")
    for q in cfg.SALES_QUERIES:
        budget.spend()
        print(f"  {q!r}: {total(tok, q)} results")

    seen, new = {}, {}
    for q in SLAB_QUERIES:
        budget.spend()
        n = total(tok, q)
        got = matched = 0
        for it in search(tok, q, budget, PAGES):
            got += 1
            row = to_listing(it, matcher, t)
            if not row or row["grader"] in ("", "Raw"):
                continue
            matched += 1
            seen[row["external_id"]] = row
            if row["external_id"] not in have:
                new[row["external_id"]] = row
        print(f"\n{q!r}: {n} results on eBay, read {got}, {matched} matched to a Jonin card as a slab")

    print(f"\nSlabs found by these searches: {len(seen)}")
    print(f"  already in the database: {len(seen) - len(new)}")
    print(f"  MISSING from the database: {len(new)}")
    by = Counter(r["grader"] for r in new.values())
    print("  missing by grader:", dict(by))
    kinds = Counter(r["kind"] for r in new.values())
    print("  missing by type:", dict(kinds))
    cards = len({r["card_id"] for r in new.values()})
    print(f"  missing slabs cover {cards} cards")
    bands = Counter("under $100" if r["price"] < 100 else "$100-999" if r["price"] < 1000 else "$1,000+"
                    for r in new.values())
    print("  missing by price band:", dict(bands))
    print(f"\neBay calls used: {40 - budget.left}")


if __name__ == "__main__":
    main()
