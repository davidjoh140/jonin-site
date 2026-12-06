"""Did it actually sell? eBay's own record decides, for every eBay sale whatever path added it (David, Dec 6 2026).

Card Ladder (import + photo match) used to add eBay sales without asking eBay, so a listing the seller pulled could
land in Price checks as a sale. Now:
  - Card Ladder paths call check() before adding an eBay sale; only "sold" gets in.
  - collect_sales calls sweep() every run for sales already in `sales` that eBay hasn't confirmed yet.

What happens to an unconfirmed sale (David's calls, Dec 6):
  - eBay says sold          -> ebay_check = sold, nothing else changes.
  - eBay says not sold      -> waiting sale: rejected.  approved sale: back to Price checks (pending) with a note.
  - eBay has no record      -> older than ~90 days: left out (rejected, note).  newer: PLACEHOLDER, approved sales
                               go back to Price checks, waiting ones stay waiting; both get a note.
"""
import time
from datetime import datetime, timedelta, timezone

import prices
import supa

EBAY_DAYS = 89             # eBay keeps ended listings ~90 days; a day's margin
PER_RUN = 150              # PLACEHOLDER: GetItem calls per run for the backlog (eBay allows 5,000/day)
COND_PER_RUN = 60          # PLACEHOLDER: GetItem calls per run for the condition catch-up (Dec 6)


def verdict(got):
    """eBay GetItem result -> 'sold' | 'not_sold' | 'missing' | 'error'. Pure, so it can be tested."""
    if not got:
        return "error"
    if got.get("missing"):
        return "missing"
    if (got.get("qty_sold") or 0) > 0:
        return "sold"
    return "not_sold"          # ended with nothing sold, or still listed with nothing sold


def check(utok, external_id):
    """Ask eBay about one item. Raises collect_sales.TokenError if the token is bad."""
    return check_item(utok, external_id)[0]


def check_item(utok, external_id):
    """(verdict, GetItem result) for one item; the result also carries the listing's condition (Dec 6)."""
    from collect_sales import ebay_item
    got = ebay_item(utok, external_id, missing_ok=True)
    time.sleep(0.2)
    return verdict(got), got


def too_old(sold_at, now=None):
    now = now or datetime.now(timezone.utc)
    d = datetime.fromisoformat(str(sold_at).replace("Z", "+00:00"))
    return d < now - timedelta(days=EBAY_DAYS)


def decide(status, v, old):
    """(new status or None for unchanged, note) for a sale with this eBay verdict. Pure."""
    if v == "sold":
        return None, None
    if v == "not_sold":
        if status == "approved":
            return "pending", "eBay says not sold (ended or taken down) - back for a look"
        return ("rejected" if status == "pending" else None), "eBay says not sold (ended or taken down)"
    if v == "missing":
        if old:
            return ("rejected" if status != "rejected" else None), "left out: older than 90 days, eBay can't confirm"
        return ("pending" if status == "approved" else None), "eBay has no record of this item - check it"
    return None, None


def sweep(utok, now=None):
    """Confirm up to PER_RUN eBay sales that eBay hasn't confirmed yet. Newest-at-risk first: within 90 days
    oldest first (they age out soonest), then older ones."""
    from collect_sales import TokenError
    now = now or datetime.now(timezone.utc)
    rows = supa.select("sales", {"select": "id,external_id,status,sold_at,review_note,match_reason,"
                                           "grader,condition,condition_source",
                                 "source": "eq.eBay", "ebay_check": "is.null", "external_id": "like.ebay:*",
                                 "order": "sold_at.asc"})
    fresh = [r for r in rows if not too_old(r["sold_at"], now)]
    stale = [r for r in rows if too_old(r["sold_at"], now)]
    n = {"left": len(rows), "sold": 0, "not_sold": 0, "missing": 0, "error": 0, "moved": 0}
    for r in (fresh + stale)[:PER_RUN]:
        try:
            v, got = check_item(utok, r["external_id"])
        except TokenError as e:
            n["stopped"] = f"eBay token rejected: {e}"[:200]
            break
        n[v] += 1
        if v == "error":
            continue                                          # try again next run
        status, note = decide(r["status"], v, too_old(r["sold_at"], now))
        upd = {"ebay_check": v, "ebay_checked_at": now.isoformat()}
        if v == "sold":                                       # Dec 6: condition from the listing, no extra call
            upd.update({k: v for k, v in prices.condition_scan(r, got).items() if k != "ebay_cond"})
            r["match_reason"] = upd.get("match_reason", r.get("match_reason"))
        if note:
            upd["review_note"] = " · ".join(x for x in (r.get("review_note"), note) if x)
            upd["match_reason"] = " · ".join(x for x in (r.get("match_reason"), note) if x)   # shows on Price checks
        if status:
            upd["status"] = status
            if status == "rejected":
                upd["reviewed_at"] = now.isoformat()
            n["moved"] += 1
        supa.update("sales", {"id": r["id"]}, upd)
        n["left"] -= 1
    if n["moved"]:
        supa.rpc("refresh_price_ranges")
    return n


def card_ladder_gate(utok, external_id, sold_on, now=None, sale=None):
    """For a Card Ladder eBay sale about to be added: None to add it, or why it's skipped.
    'retry' means eBay didn't answer: leave the row for the next run.
    sale: the row about to be added; when eBay says sold it gets the listing's condition (Dec 6)."""
    if too_old(sold_on + "T12:00:00+00:00" if len(sold_on) == 10 else sold_on, now):
        return "skipped: older than 90 days (eBay can't confirm)"
    if not utok:
        return "retry"
    from collect_sales import TokenError
    try:
        v, got = check_item(utok, external_id)
    except TokenError:
        return "retry"
    if v == "sold":
        if sale is not None:
            sale.update({k: v for k, v in prices.condition_scan(sale, got).items() if k != "ebay_cond"})
        return None
    if v == "not_sold":
        return "skipped: eBay says not sold (ended or taken down)"
    if v == "missing":
        return "skipped: eBay has no record of this item"
    return "retry"

def condition_sweep(utok, now=None):
    """Catch-up (David, Dec 6): raw sales eBay already confirmed but whose condition was never read from the
    listing (added Dec 1-4 without the lookup, or by Card Ladder). Waiting sales also get the title/eBay check.
    Each sale is looked at once: ebay_cond is set ('' when the listing had no condition field)."""
    from collect_sales import TokenError
    now = now or datetime.now(timezone.utc)
    since = (now - timedelta(days=EBAY_DAYS)).isoformat()
    rows = supa.select("sales", {"select": "id,external_id,status,grader,condition,condition_source,match_reason",
                                 "source": "eq.eBay", "ebay_check": "eq.sold", "ebay_cond": "is.null",
                                 "external_id": "like.ebay:*", "sold_at": f"gte.{since}",
                                 "order": "sold_at.asc"})
    rows = [r for r in rows if (r.get("grader") or "") in ("", "Raw")
            and (r.get("condition") in (None, "", prices.UNKNOWN) or r["status"] == "pending")]
    n = {"left": len(rows), "filled": 0, "flagged": 0, "no_field": 0, "error": 0}
    for r in rows[:COND_PER_RUN]:
        try:
            v, got = check_item(utok, r["external_id"])
        except TokenError as e:
            n["stopped"] = f"eBay token rejected: {e}"[:200]
            break
        upd = prices.condition_scan(r, got) if v == "sold" else {}
        if not upd:
            n["error"] += 1
            if v in ("not_sold", "missing"):
                supa.update("sales", {"id": r["id"]}, {"ebay_cond": ""})   # can't read it: don't ask again
            continue
        n["filled"] += "condition" in upd
        n["flagged"] += "match_reason" in upd
        n["no_field"] += not upd.get("ebay_cond")
        supa.update("sales", {"id": r["id"]}, upd)
        n["left"] -= 1
    return n


def user_token_or_none():
    """The collector's eBay user token, or None (then Card Ladder eBay rows wait for the next run)."""
    from collect_sales import user_token
    try:
        return user_token()
    except Exception as e:
        print("eBay user token failed:", e)
        return None
