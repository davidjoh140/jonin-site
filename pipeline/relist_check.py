"""Did a sale fall through? (David, Dec 26 2026)

eBay's sold count stays at 1 when a buyer never pays or a sale is cancelled, so ebay_check can't see it. What does
show it: the same seller puts the same photo up again after the sale. This runs in collect_sales every hour:

  - new listings (first seen in the last NEW_DAYS) whose photo and card match a sale from the last WATCH_DAYS
  - eBay confirms it: same seller, one copy on both listings, and the new listing started after the sale ended
  - the earlier sale goes back to Price checks with the link. Never rejected: a seller with several copies can
    reuse one photo, so David decides.

An open sale_notes row keeps auto_approve_sales from putting it straight back. Each sale is flagged once, so a sale
David approves again stays approved.
"""
import re
import time
from datetime import timedelta

import supa

WATCH_DAYS = 45      # PLACEHOLDER: how long after a sale a relist still counts
NEW_DAYS = 2         # listings first seen this recently (a missed run or two is caught up)
PER_RUN = 20         # PLACEHOLDER: pairs asked about per run (2 eBay calls each)
MARK = "Relisted by the same seller"


def photo(url):
    """eBay's id for the picture: the same upload keeps it on a relist, whatever size the link asks for."""
    m = re.search(r"/g/([^/]+)/", url or "")
    return m.group(1) if m else None


def item_no(external_id):
    m = re.search(r"\d{9,16}", external_id or "")
    return m.group(0) if m else None


def pairs(sales, listings):
    """[(sale, listing)] worth asking eBay about: same photo + same card, different listing, not flagged before."""
    multi = {item_no(s["external_id"]) for s in sales if "#q" in s["external_id"]}   # several copies sold
    by = {}
    for li in listings:
        if photo(li.get("image_url")):
            by.setdefault((li["card_id"], photo(li["image_url"])), []).append(li)
    out = []
    for s in sales:
        no = item_no(s["external_id"])
        if not photo(s.get("image_url")) or no in multi or MARK in (s.get("match_reason") or ""):
            continue
        out += [(s, li) for li in by.get((s["card_id"], photo(s["image_url"])), []) if item_no(li["external_id"]) != no]
    return out


def relisted(old, new):
    """Two GetItem results -> True when the new listing is the sold card put up again."""
    if not old or not new or old.get("missing") or new.get("missing"):
        return False
    return bool(old.get("seller") and old["seller"] == new.get("seller")
                and old.get("qty_listed") == 1 and new.get("qty_listed") == 1
                and old.get("ended_at") and new.get("started_at") and new["started_at"] > old["ended_at"])


def flag(sale, relist_no):
    why = f"{MARK} with the same photo after this sale (may have fallen through): https://www.ebay.com/itm/{relist_no}"
    supa.insert("sale_notes", [{"sale_id": sale["id"], "body": f"Hold for David, do not auto-approve: {why}"}],
                returning=False)                              # first, so auto-approve can't get in between
    upd = {"match_reason": " · ".join(x for x in (sale.get("match_reason"), why) if x)}   # shows on Price checks
    if sale["status"] == "approved":
        upd.update(status="pending", reviewed_at=None, review_note=" · ".join(
            x for x in (sale.get("review_note"), "relist check: was approved, back to Price checks") if x))
    supa.update("sales", {"id": sale["id"]}, upd)


def sweep(utok, t, new_days=NEW_DAYS, per_run=PER_RUN, write=True):
    """One pass. write=False only reports (used to try it on past sales)."""
    from collect_sales import ebay_item
    cols = "id,external_id,card_id,image_url,status,match_reason,review_note"
    sales = supa.select("sales", {"select": cols, "source": "eq.eBay", "status": "in.(approved,pending)",
                                  "external_id": "like.ebay:*", "order": "id.asc",
                                  "sold_at": f"gte.{(t - timedelta(days=WATCH_DAYS)).isoformat()}"})
    new = supa.select("listings", {"select": "external_id,card_id,image_url", "order": "external_id.asc",
                                   "first_seen_at": f"gte.{(t - timedelta(days=new_days)).isoformat()}"})
    if not write:                                             # a trial run looks at already flagged ones too
        sales = [dict(s, match_reason=None) for s in sales]
    todo = pairs(sales, new)
    n, seen, done = {"pairs": len(todo), "asked": 0, "flagged": 0, "ids": []}, {}, set()

    def look(ext):
        if ext not in seen:
            seen[ext] = ebay_item(utok, ext, missing_ok=True)
            time.sleep(0.2)
        return seen[ext]

    for s, li in todo:
        if s["id"] in done:
            continue
        if n["asked"] >= per_run:
            break
        n["asked"] += 1
        if relisted(look(s["external_id"]), look(li["external_id"])):
            if write:
                flag(s, item_no(li["external_id"]))
            done.add(s["id"])
            n["flagged"] += 1
            n["ids"].append([s["id"], item_no(li["external_id"])])
    return n
