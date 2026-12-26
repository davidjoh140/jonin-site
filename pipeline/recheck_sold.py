"""One-off, read-only (David, Dec 26 2026): ask eBay again about sales we already count as sold.

Finds sales whose listing the seller ended, or that fell through after we recorded them. Changes NO sales:
the answers are saved in pipeline_runs.stats (job recheck_sold) for David to go through.

MODE=probe: raw eBay fields for PROBE_IDS + today's API allowance.  MODE=full: every approved sale eBay still keeps.
"""
import os
import re
import time
import xml.etree.ElementTree as ET
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import requests

import supa
from collect_sales import NS, TRADING, user_token
from ebay_psa import ebay_token

KEEP = ["ListingDetails/EndingReason", "ListingDetails/StartTime", "ListingDetails/EndTime", "ListingType",
        "ListingDuration", "Quantity", "SellingStatus/ListingStatus", "SellingStatus/QuantitySold",
        "SellingStatus/BidCount", "SellingStatus/CurrentPrice", "SellingStatus/HighBidder/UserID",
        "SellingStatus/ReserveMet", "SellingStatus/AdminEnded", "SellingStatus/SoldAsBin", "RelistedItemID",
        "ListingDetails/RelistedItemID", "Seller/UserID", "Seller/FeedbackScore", "ReasonHideFromSearch", "HideFromSearch"]


def call(utok, name, inner):
    kind, token = utok
    creds = f"<RequesterCredentials><eBayAuthToken>{token}</eBayAuthToken></RequesterCredentials>" if kind == "authnauth" else ""
    h = {"X-EBAY-API-CALL-NAME": name, "X-EBAY-API-SITEID": "0", "X-EBAY-API-COMPATIBILITY-LEVEL": "1349",
         "Content-Type": "text/xml"}
    if kind == "oauth":
        h["X-EBAY-API-IAF-TOKEN"] = token
    else:
        h["X-EBAY-API-APP-NAME"] = os.environ.get("EBAY_CLIENT_ID", "")
    body = (f'<?xml version="1.0" encoding="utf-8"?><{name}Request xmlns="urn:ebay:apis:eBLBaseComponents">'
            f"{creds}{inner}</{name}Request>")
    return ET.fromstring(requests.post(TRADING, data=body.encode(), headers=h, timeout=60).content)


def legacy(ext):
    return re.search(r"\d{9,16}", ext).group(0)


def look(utok, item_id):
    x = call(utok, "GetItem", f"<ItemID>{item_id}</ItemID><DetailLevel>ReturnAll</DetailLevel>")
    out = {}
    errs = [f'{e.findtext("e:ErrorCode", "", NS)}: {e.findtext("e:ShortMessage", "", NS)}' for e in x.findall("e:Errors", NS)]
    if errs:
        out["errors"] = errs
    item = x.find("e:Item", NS)
    if item is not None:
        for p in KEEP:
            v = item.findtext("/".join("e:" + s for s in p.split("/")), None, NS)
            if v not in (None, ""):
                if p == "SellingStatus/HighBidder/UserID":
                    out["has_buyer"] = True
                elif p == "Seller/UserID":
                    out["seller"] = v
                else:
                    out[p.split("/")[-1]] = v
    return out


def allowance():
    """Today's GetItem calls used / left, from eBay's rate-limit endpoint. Never stops the run."""
    try:
        r = requests.get("https://api.ebay.com/developer/analytics/v1_beta/rate_limit/",
                         headers={"Authorization": f"Bearer {ebay_token()}"}, timeout=30)
        out = {}
        for api in r.json().get("rateLimits", []):
            for res in api.get("resources", []):
                for rate in res.get("rates", []):
                    if rate.get("count") or res.get("name") in ("GetItem",):
                        out[f"{api.get('apiName')}/{res.get('name')}"] = rate
        return out or {"http": r.status_code}
    except Exception as e:
        return {"error": str(e)[:200]}


def flag(got, copy):
    """Why this sale needs a look, or None. Pure."""
    if got.get("errors"):
        return "error " + got["errors"][0].split(":")[0]
    qty = int(got.get("QuantitySold") or 0)
    if qty == 0:
        return "none sold now"
    if qty < copy:
        return "fewer sold than we count"
    if got.get("EndingReason"):
        return "seller ended, buyer on record" if got.get("has_buyer") else "seller ended, no buyer shown"
    if not got.get("has_buyer") and got.get("ListingType") == "Chinese":
        return "auction with no buyer shown"
    return None


def full(utok, stats):
    since = (datetime.now(timezone.utc) - timedelta(days=89)).isoformat()
    rows = supa.select("sales", {"select": "id,external_id,price", "source": "eq.eBay", "status": "eq.approved",
                                 "external_id": "like.ebay:*", "sold_at": f"gte.{since}", "order": "price.desc,id.asc"})
    offset, limit = int(os.environ.get("OFFSET", 0)), int(os.environ.get("LIMIT", 100))
    todo = rows[offset:offset + limit]
    items = {}
    for r in todo:
        items.setdefault(legacy(r["external_id"]), []).append(r)
    stop = []

    def one(item_id):
        if stop:
            return item_id, None
        for _ in range(2):
            try:
                got = look(utok, item_id)
                if any(e.split(":")[0] in ("518", "931", "932", "16110", "21919144") for e in got.get("errors", [])):
                    stop.append(got["errors"][0])          # call limit or bad token: stop, don't burn calls
                    return item_id, None
                return item_id, got
            except Exception as e:
                last = str(e)[:80]
                time.sleep(1)
        return item_id, {"errors": [f"net: {last}"]}

    with ThreadPoolExecutor(4) as ex:
        res = dict(ex.map(one, items))
    counts, flagged = Counter(), []
    for item_id, sales in items.items():
        got = res[item_id]
        for r in sales:
            if got is None:
                counts["not checked"] += 1
                continue
            m = re.search(r"#q(\d+)", r["external_id"])
            why = flag(got, int(m.group(1)) if m else 1)
            counts[why or "ok"] += 1
            if why:
                flagged.append({"id": r["id"], "why": why, **got})
    stats.update(total=len(rows), offset=offset, checked=len(todo), counts=dict(counts), flagged=flagged,
                 stopped=stop[:1], lowest_price=todo[-1]["price"] if todo else None)


def main():
    utok = user_token()
    if not utok:
        raise SystemExit("no eBay token")
    with supa.Run("recheck_sold") as run:
        run.stats["mode"] = os.environ.get("MODE", "probe")
        run.stats["allowance"] = allowance()
        if run.stats["mode"] == "probe":
            run.stats["items"] = {}
            for i in os.environ["PROBE_IDS"].split():
                run.stats["items"][i] = look(utok, i)
                time.sleep(0.2)
        elif run.stats["mode"] == "relist":
            pairs, seen = [q.split(":") for q in os.environ["PAIRS"].split()], {}
            for i in {x for q in pairs for x in q}:
                seen[i] = look(utok, i)
                time.sleep(0.2)
            keep = ("StartTime", "EndTime", "Quantity", "QuantitySold", "CurrentPrice", "ListingStatus", "ListingType",
                    "BidCount", "EndingReason", "errors")
            run.stats["pairs"] = [{"sale": a, "relist": b,
                                   "same_seller": seen[a].get("seller") == seen[b].get("seller") if seen[a].get("seller") else None,
                                   "a": {k: seen[a][k] for k in keep if k in seen[a]},
                                   "b": {k: seen[b][k] for k in keep if k in seen[b]}} for a, b in pairs]
        else:
            full(utok, run.stats)
            run.stats["allowance_after"] = allowance()
    print("done")


if __name__ == "__main__":
    main()
