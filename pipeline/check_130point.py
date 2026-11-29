"""Daily 130point check for best-offer sales stored at their asking price (plan v2 Phase 2, David 2026-11-29).

eBay hides the accepted-offer price on Best Offer sales, so those sales were stored at the asking price and kept
out of estimates. 130point.com shows the accepted price for US sales from the last 90 days. This job opens
130point in a headless browser, searches each sale's eBay item number, and if it finds the accepted price:
  - writes it to sales.price and sets price_basis = 'offer_accepted' (so the sale starts counting), and
  - keeps the asking price in sale_price_checks.
Free, no API key. If 130point blocks the browser, the run stops quietly and those sales stay out of prices.

usage: python check_130point.py [--limit N] [--dry-run]
"""
import re
import sys
import time
from datetime import datetime, timedelta, timezone

import supa

SEARCH = "https://130point.com/sales/"
WINDOW_DAYS = 90          # 130point only covers the last 90 days
MAX_TRIES = 5             # PLACEHOLDER: give up on a sale after 5 daily misses
PAUSE = 6                 # PLACEHOLDER: seconds between searches, to stay polite
LIMIT = 40                # PLACEHOLDER: sales per run

MONEY = r"\$?\s*([0-9][0-9,]*\.[0-9]{2})"


def item_id(sale):
    """eBay item number from external_id ('ebay:v1|123|0' or 'ebay:123') or the URL."""
    m = re.search(r"(\d{9,13})", sale.get("external_id") or "") or re.search(r"/itm/(?:[^/?]*/)?(\d{9,13})", sale.get("url") or "")
    return m.group(1) if m else None


def parse_price(text):
    """Accepted-offer price from the text of one 130point result row, or None.

    130point labels the real price "Sale Price" (and shows the asking price as "List Price").
    PLACEHOLDER parser: confirmed against real rows after the first run (rows it can't read are kept as
    result='unparsed' with a snippet, so the parser can be fixed without guessing).
    """
    t = " ".join((text or "").split())
    m = re.search(r"Sale\s*Price[^0-9$]{0,20}" + MONEY, t, re.I)
    if m:
        return float(m.group(1).replace(",", ""))
    m = re.search(r"Best\s*Offer\s*(?:Accepted)?[^0-9$]{0,20}" + MONEY, t, re.I)
    if m:
        return float(m.group(1).replace(",", ""))
    return None


def due(sales, checks, today):
    """Sales to look up this run: never checked, or missed before and still under MAX_TRIES (once a day)."""
    out = []
    for s in sales:
        c = checks.get(s["id"])
        if c and (c["result"] in ("found", "too_old") or c["tries"] >= MAX_TRIES):
            continue
        if c and datetime.fromisoformat(c["checked_at"].replace("Z", "+00:00")) > today - timedelta(hours=20):
            continue
        out.append(s)
    return out


def lookup(page, iid):
    """Search 130point for one item number. Returns (result, price, snippet)."""
    page.goto(SEARCH, wait_until="domcontentloaded", timeout=45000)
    page.wait_for_timeout(4000)   # let any "checking your browser" screen or scripts finish
    box = page.locator("input[type=search], input[type=text], input:not([type]), textarea").first
    try:
        box.wait_for(state="visible", timeout=20000)
    except Exception:
        body = " ".join((page.inner_text("body") or "").split())
        what = f"title={page.title()!r} url={page.url} inputs={page.locator('input').count()} iframes={page.locator('iframe').count()} body={body[:400]!r}"
        if re.search(r"captcha|verify you are human|access denied|cloudflare|just a moment|too many requests", body + page.title(), re.I):
            return "blocked", None, what[:600]
        return "error", None, ("no search box: " + what)[:600]
    box.fill(iid)
    box.press("Enter")
    try:
        page.wait_for_selector(f"a[href*='{iid}']", timeout=25000)
    except Exception:
        body = (page.inner_text("body") or "")[:4000]
        if re.search(r"captcha|verify you are human|access denied|cloudflare|too many requests", body, re.I):
            return "blocked", None, body[:500]
        return "not_found", None, None
    row = page.locator(f"a[href*='{iid}']").first.locator("xpath=ancestor::*[self::tr or self::li or contains(@class,'row')][1]")
    text = row.inner_text() if row.count() else page.locator(f"a[href*='{iid}']").first.locator("xpath=../..").inner_text()
    price = parse_price(text)
    return ("found" if price else "unparsed"), price, " ".join(text.split())[:600]


def main():
    dry = "--dry-run" in sys.argv
    limit = int(sys.argv[sys.argv.index("--limit") + 1]) if "--limit" in sys.argv else LIMIT
    today = datetime.now(timezone.utc)
    with supa.Run("check_130point") as run:
        sales = supa.select("sales", {"select": "id,external_id,url,price,sold_at,status",
                                      "sale_type": "eq.best_offer", "price_basis": "eq.listed",
                                      "status": "in.(approved,pending)", "order": "sold_at.desc"})
        checks = {c["sale_id"]: c for c in supa.select("sale_price_checks", {"select": "sale_id,result,tries,checked_at"})}
        todo = due(sales, checks, today)[:limit]
        st = run.stats = {"candidates": len(sales), "this_run": len(todo), "found": 0, "not_found": 0,
                          "unparsed": 0, "too_old": 0, "blocked": 0, "error": 0}
        if not todo:
            print("Nothing to check."); return

        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            browser = p.chromium.launch()
            page = browser.new_page(user_agent="Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36")
            errs = 0
            for s in todo:
                iid = item_id(s)
                sold = datetime.fromisoformat((s.get("sold_at") or today.isoformat()).replace("Z", "+00:00"))
                if not iid:
                    result, price, snip = "error", None, "no item id"
                elif sold < today - timedelta(days=WINDOW_DAYS):
                    result, price, snip = "too_old", None, None
                else:
                    try:
                        result, price, snip = lookup(page, iid)
                    except Exception as e:
                        result, price, snip = "error", None, repr(e)[:300]
                st[result] += 1
                prev = checks.get(s["id"])
                row = {"sale_id": s["id"], "item_id": iid or "", "asking": (prev or {}).get("asking") or s["price"],
                       "found": price, "result": result, "snippet": snip,
                       "tries": (prev["tries"] + 1) if prev else 1, "checked_at": today.isoformat()}
                print(f"sale {s['id']}: {result}")   # no prices or titles in the public log
                if not dry:
                    supa.upsert("sale_price_checks", [row], "sale_id")
                    if result == "found":
                        supa.update("sales", {"id": s["id"]}, {"price": price, "price_basis": "offer_accepted"})
                errs = errs + 1 if result == "error" else 0
                if errs >= 3:
                    print("3 errors in a row; stopping this run.")
                    break
                if result == "blocked":
                    print("130point is blocking the browser; stopping this run.")
                    break
                time.sleep(PAUSE)
            browser.close()
        print(st)


if __name__ == "__main__":
    main()
