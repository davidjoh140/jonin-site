"""Daily traffic pull for Jonin Hub → Traffic (Dec 4, 2026).

Copies Google Search Console and eBay Partner Network numbers into Supabase so the Hub can line them up with
jonin.cards' own tracker (site_events: visitors, pages, eBay clicks). Read only on both outside services.
Each source is independent: if one can't be read (key not added yet), the others still run and the run log says why.

  gsc_daily         clicks / impressions / CTR / position per day, for the whole site, each page and each search term
  epn_transactions  every eBay Partner Network sale on the jonin campaign, with the link tag (spot + card/page)
  epn_subid_daily   EPN clicks / earnings per day per link tag (Performance by Sub ID report)
  epn_daily         that day's totals

Env: SUPABASE_URL, SUPABASE_SERVICE_KEY, GSC_SERVICE_ACCOUNT_JSON, EPN_ACCOUNT_SID, EPN_AUTH_TOKEN (same as the weekly email).

  python traffic_pull.py              daily run: re-pulls the last DAYS days (Google and eBay both revise recent days)
  python traffic_pull.py --days 120   backfill
  python traffic_pull.py --probe      prints field names / report names only (no values, nothing written)
"""
import argparse
import json
import os
from datetime import datetime, timedelta, timezone

import requests
from zoneinfo import ZoneInfo

import supa
from weekly_report import EPN_CAMPAIGN, num, split_customid

NOW = datetime.now(timezone.utc).isoformat()
NY = ZoneInfo("America/New_York")
DAYS = 10            # PLACEHOLDER: days re-pulled every run
GSC_PAGE_ROWS = 25000
EPN_BASE = "https://api.partner.ebay.com/Mediapartners/{sid}"
EPN_DAY_REPORTS = ["partner_performance_by_day", "partner_performance_by_subid"]   # probe only
# Field names tried for the sale's own date in the Transaction Detail Report (first one present wins).
EPN_DATE_FIELDS = ["EventDate", "TransactionDate", "CheckoutDate", "ClickTimestamp", "EventTime", "CreationDate", "UpdateDate"]


def upsert(table, rows, key, chunk=500):
    for i in range(0, len(rows), chunk):
        supa.upsert(table, rows[i:i + chunk], key)


def path_of(url):
    """https://jonin.cards/card/1-j-001/ -> /card/1-j-001/ (Search Console page keys)."""
    u = str(url or "")
    for p in ("https://jonin.cards", "http://jonin.cards", "https://www.jonin.cards"):
        if u.startswith(p):
            return u[len(p):] or "/"
    return u


# ---------- Google Search Console ----------
def gsc_session():
    raw = os.environ.get("GSC_SERVICE_ACCOUNT_JSON")
    if not raw:
        raise RuntimeError("GSC_SERVICE_ACCOUNT_JSON not set yet")
    from google.oauth2 import service_account
    from google.auth.transport.requests import AuthorizedSession
    cred = service_account.Credentials.from_service_account_info(
        json.loads(raw), scopes=["https://www.googleapis.com/auth/webmasters.readonly"])
    return AuthorizedSession(cred)


def gsc_pull(days):
    s = gsc_session()
    end = datetime.now(timezone.utc).date() - timedelta(days=1)
    start = end - timedelta(days=days - 1)
    last = None
    for site in [os.environ.get("GSC_SITE") or "sc-domain:jonin.cards", "https://jonin.cards/"]:
        url = f"https://searchconsole.googleapis.com/webmasters/v3/sites/{requests.utils.quote(site, safe='')}/searchAnalytics/query"

        def q(dims):
            out, row = [], 0
            while True:
                r = s.post(url, json={"startDate": str(start), "endDate": str(end), "dimensions": dims,
                                      "rowLimit": GSC_PAGE_ROWS, "startRow": row, "dataState": "all"}, timeout=120)
                r.raise_for_status()
                got = r.json().get("rows", [])
                out += got
                if len(got) < GSC_PAGE_ROWS:
                    return out
                row += GSC_PAGE_ROWS
        try:
            tot = q(["date"])
        except Exception as e:   # wrong property form: try the next one
            last = e
            continue
        rows = [{"d": r["keys"][0], "dim": "total", "key": "", **m(r)} for r in tot]
        rows += [{"d": r["keys"][0], "dim": "page", "key": path_of(r["keys"][1])[:300], **m(r)} for r in q(["date", "page"])]
        rows += [{"d": r["keys"][0], "dim": "query", "key": r["keys"][1][:300], **m(r)} for r in q(["date", "query"])]
        rows = list({(x["d"], x["dim"], x["key"]): x for x in rows}.values())   # two URLs can map to one path
        upsert("gsc_daily", rows, "d,dim,key")
        return {"site": site, "from": str(start), "to": str(end), "rows": len(rows),
                "clicks": int(sum(x["clicks"] for x in rows if x["dim"] == "total"))}
    raise RuntimeError(f"Search Console refused both property forms: {last}")


def m(r):
    return {"clicks": int(r.get("clicks", 0)), "impressions": int(r.get("impressions", 0)),
            "ctr": r.get("ctr"), "position": r.get("position"), "pulled_at": NOW}


# ---------- eBay Partner Network ----------
def epn_auth():
    sid, tok = os.environ.get("EPN_ACCOUNT_SID"), os.environ.get("EPN_AUTH_TOKEN")
    if not sid or not tok:
        raise RuntimeError("EPN_ACCOUNT_SID / EPN_AUTH_TOKEN not set yet")
    return sid, tok


def epn_report(rid, params):
    sid, tok = epn_auth()
    r = requests.get(f"{EPN_BASE.format(sid=sid)}/Reports/{rid}.json", auth=(sid, tok),
                     headers={"Accept": "application/json"}, params=params, timeout=120)
    r.raise_for_status()
    js = r.json()
    if isinstance(js, list):
        return js
    if isinstance(js, dict):
        return next((v for v in js.values() if isinstance(v, list)), [])
    return []


def day_of(x):
    for f in EPN_DATE_FIELDS:
        v = x.get(f)
        if v:
            try:
                t = datetime.fromisoformat(str(v).replace("Z", "+00:00"))
                if t.tzinfo:   # New York day, like the rest of the Hub
                    t = t.astimezone(NY)
                return t.date().isoformat()
            except ValueError:
                try:
                    return datetime.strptime(str(v)[:10], "%Y-%m-%d").date().isoformat()
                except ValueError:
                    continue
    return None


def ts(v):
    try:
        return datetime.fromisoformat(str(v).replace("Z", "+00:00")).isoformat()
    except (TypeError, ValueError):
        return None


def epn_pull(days):
    today = datetime.now(timezone.utc).date()
    start, end = today - timedelta(days=days), today
    rows = epn_report("ebay_partner_transaction_detail",
                      {"STATUS": "ALL", "START_DATE": str(start), "END_DATE": str(end), "CAMPAIGN_EBAY": EPN_CAMPAIGN,
                       "CHECKOUT_SITE": "0", "date_type": "update_date"})
    rows = [x for x in rows if str(x.get("CampaignId", "")).split(".")[0] == EPN_CAMPAIGN]   # API ignores the filter
    latest = {}
    for x in rows:
        k = str(x.get("EpnTransactionId") or x.get("EbayCheckoutTransactionId") or "")
        if k and (k not in latest or str(x.get("UpdateDate", "")) >= str(latest[k].get("UpdateDate", ""))):
            latest[k] = x
    out = []
    for k, x in latest.items():
        spot, key = split_customid(x.get("CustomId"))
        q = x.get("Quantity")
        out.append({"id": k, "event_date": day_of(x), "update_date": ts(x.get("UpdateDate")), "status": x.get("Status"),
                    "customid": x.get("CustomId") or None, "spot": spot, "key": key or None,
                    "sales": num(x.get("Sales")), "earnings": num(x.get("Earnings")),
                    "quantity": int(num(q)) if q not in (None, "") else None,
                    "item_id": str(x.get("ItemId") or "") or None, "title": (x.get("ItemName") or x.get("ItemTitle") or None),
                    "raw": x, "pulled_at": NOW})
    if out:
        upsert("epn_transactions", out, "id")
    res = {"transactions": len(out), "earnings": round(sum(o["earnings"] for o in out), 2),
           "no_date": sum(1 for o in out if not o["event_date"])}
    # Clicks + earnings per day per link tag ("Performance by Sub ID": pubsubid1 = customid). One call per day, since
    # the report sums the whole range. Only the jonin campaign (the Sleepers Discord campaign is left out).
    srows, day = [], start
    while day <= end:
        try:
            d = epn_report("partner_performance_by_subid", {"START_DATE": str(day), "END_DATE": str(day)})
        except Exception as e:
            res["subid_error"] = str(e)[:200]
            break
        agg = {}
        for x in d:
            camp = str(x.get("Campaign") or "")
            if EPN_CAMPAIGN not in camp and "jonin" not in camp.lower():
                continue
            cid = str(x.get("pubsubid1_") or "").strip()
            a = agg.setdefault(cid, {"clicks": 0, "actions": 0, "sales": 0.0, "earnings": 0.0})
            a["clicks"] += int(num(x.get("Clicks"))); a["actions"] += int(num(x.get("Actions")))
            a["sales"] += num(x.get("sale_amount")); a["earnings"] += num(x.get("Earnings"))
        for cid, a in agg.items():
            sp, k = split_customid(cid)
            srows.append({"d": str(day), "customid": cid, "spot": sp, "key": k or None, **a, "pulled_at": NOW})
        day += timedelta(days=1)
    if srows:
        upsert("epn_subid_daily", srows, "d,customid")
        tot = {}
        for r in srows:
            t = tot.setdefault(r["d"], {"d": r["d"], "clicks": 0, "transactions": 0, "sales": 0.0, "earnings": 0.0, "pulled_at": NOW})
            t["clicks"] += r["clicks"]; t["transactions"] += r["actions"]; t["sales"] += r["sales"]; t["earnings"] += r["earnings"]
        upsert("epn_daily", list(tot.values()), "d")
    res["subid_rows"] = len(srows)
    res["clicks"] = sum(r["clicks"] for r in srows)
    return res


def probe():
    """Field names only, so the date/click fields can be fixed without printing anyone's sales."""
    today = datetime.now(timezone.utc).date()
    try:
        sid, tok = epn_auth()
        r = requests.get(f"{EPN_BASE.format(sid=sid)}/Reports.json", auth=(sid, tok), headers={"Accept": "application/json"}, timeout=60)
        print("EPN /Reports:", r.status_code)
        if r.ok:
            js = r.json()
            reps = js.get("Reports", js) if isinstance(js, dict) else js
            for x in reps if isinstance(reps, list) else []:
                print("  report:", x.get("Id"), "|", x.get("Name"), "| api:", x.get("ApiAccessible"))
        rows = epn_report("ebay_partner_transaction_detail", {"STATUS": "ALL", "START_DATE": str(today - timedelta(days=14)),
                                                              "END_DATE": str(today), "date_type": "update_date"})
        print("TDR rows:", len(rows), "fields:", sorted(rows[0].keys()) if rows else "-")
        for rid in EPN_DAY_REPORTS:
            try:
                d = epn_report(rid, {"START_DATE": str(today - timedelta(days=7)), "END_DATE": str(today)})
                print("day report", rid, "OK rows:", len(d), "fields:", sorted(d[0].keys()) if d else "-")
                if d and "Campaign" in d[0]:
                    print("  campaigns:", sorted({str(x.get("Campaign")) for x in d}), "| sample tags:", [x.get("pubsubid1_") for x in d[:5]])
            except Exception as e:
                print("day report", rid, "->", str(e)[:120])
    except Exception as e:
        print("EPN:", e)
    print("GSC key set:", bool(os.environ.get("GSC_SERVICE_ACCOUNT_JSON")))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=DAYS)
    ap.add_argument("--probe", action="store_true")
    a = ap.parse_args()
    if a.probe:
        return probe()
    with supa.Run("traffic_pull") as run:
        for name, fn in (("gsc", gsc_pull), ("epn", epn_pull)):
            try:
                run.stats[name] = fn(a.days)
            except Exception as e:
                run.stats[name] = {"error": str(e)[:300]}
            print(name, run.stats[name])
        bad = [k for k, v in run.stats.items() if "error" in v and "not set yet" not in v["error"]]
        if bad:
            raise SystemExit(f"traffic pull failed for: {', '.join(bad)}")


if __name__ == "__main__":
    main()
