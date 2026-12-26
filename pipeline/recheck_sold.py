"""One-off, read-only (David, Dec 26 2026): ask eBay again about sales we already count as sold.

Finds sales whose listing the seller ended, or that fell through after we recorded them. Changes NO sales:
the answers are saved in pipeline_runs.stats (job recheck_sold) for David to go through.

MODE=probe: raw eBay fields for PROBE_IDS + today's API allowance.  MODE=full: every approved sale eBay still keeps.
"""
import json
import os
import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone

import requests

import supa
from collect_sales import NS, TRADING, user_token
from ebay_psa import ebay_token

KEEP = ["ListingDetails/EndingReason", "ListingDetails/StartTime", "ListingDetails/EndTime", "ListingType",
        "ListingDuration", "Quantity", "SellingStatus/ListingStatus", "SellingStatus/QuantitySold",
        "SellingStatus/BidCount", "SellingStatus/CurrentPrice", "SellingStatus/HighBidder/UserID",
        "SellingStatus/ReserveMet", "SellingStatus/AdminEnded", "SellingStatus/SoldAsBin", "RelistedItemID",
        "ListingDetails/RelistedItemID", "ReasonHideFromSearch", "HideFromSearch"]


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
                out[p.split("/")[-1] if p != "SellingStatus/HighBidder/UserID" else "has_buyer"] = v if "UserID" not in p else True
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
    print("done")


if __name__ == "__main__":
    main()
