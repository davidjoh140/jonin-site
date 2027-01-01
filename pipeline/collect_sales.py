"""Record Naruto CCG sold prices from eBay into Supabase (sales), and rebuild the free price ranges.

How it works (runs every 15 minutes from GitHub Actions):
  1. Every run re-reads auctions ending soon, so we know their bid right before the end.
  2. About once an hour it re-reads every Naruto listing (Buy It Now and auctions).
  3. Each listing is matched to one exact card version: card + printing + edition + grade.
  4. When a listing ends it is "settled":
       - with EBAY_REFRESH_TOKEN set, eBay's own record says whether it sold and for how much;
       - without it, an auction with bids counts at the last bid we saw, and a Buy It Now that
         vanished is marked "gone" and recorded as no sale (C04: ended is not sold).
  5. Every sale is saved as pending (settings.SALES_AUTO_APPROVE_CONFIDENCE = None). The database function
     auto_approve_sales() (db/058, pg_cron every 15 min) approves the clear ones: strong match, confirmed final or
     130point-confirmed offer price, exact version, not an outlier. The rest wait for David in the Buying Desk.
     Only approved sales reach the public range.

Env: SUPABASE_URL, SUPABASE_SERVICE_KEY, EBAY_CLIENT_ID, EBAY_CLIENT_SECRET,
     EBAY_AUTH_TOKEN or EBAY_REFRESH_TOKEN (optional, a user token for eBay's Trading API GetItem).
"""
import os
import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone

import requests

import listing_backfill
import prices
import sealed
import settings as cfg
import slab_numbers
import supa
import unmatched
from ebay_psa import EBAY, Budget, OutOfCalls, big, ebay_token, fetch_image
from match import Matcher

TRADING = "https://api.ebay.com/ws/api.dll"


class TokenError(Exception):
    pass
NS = {"e": "urn:ebay:apis:eBLBaseComponents"}


def now():
    return datetime.now(timezone.utc)


def iso(d):
    return d.strftime("%Y-%m-%dT%H:%M:%S.000Z")


# eBay's default search leaves out auction-only listings (no Buy It Now). Sealed asks for them so a sealed
# auction is tracked from the day it's listed, not only in its last 30 minutes (David, 2026-12-01).
SEALED_FORMATS = "buyingOptions:{FIXED_PRICE|AUCTION}"


def search(tok, q, budget, pages, flt=None, category_ids=None):
    params = {"q": q, "limit": 200}
    if flt:
        params["filter"] = flt
    if category_ids:
        params["category_ids"] = category_ids
    for p in range(pages):
        budget.spend()
        params["offset"] = p * 200
        r = requests.get(f"{EBAY}/buy/browse/v1/item_summary/search", params=params,
                         headers={"Authorization": f"Bearer {tok}", "X-EBAY-C-MARKETPLACE-ID": "EBAY_US",
                                  "X-EBAY-C-ENDUSERCTX": SHIP_TO}, timeout=60)
        r.raise_for_status()
        items = r.json().get("itemSummaries", [])
        yield from items
        if len(items) < 200:
            return


# Without a ship-to place eBay often leaves the shipping cost out of search results (Week 1 trust stops, Dec 1).
# PLACEHOLDER: a US ZIP in the middle of the country, so "total cost" is a typical US buyer's total.
SHIP_TO = "contextualLocation=country%3DUS%2Czip%3D66044"


def shipping_of(it):
    """(cheapest USD shipping cost or None if eBay didn't say, its cost type) from a Browse item summary."""
    best = None
    for o in it.get("shippingOptions") or []:
        c = o.get("shippingCost") or {}
        if c.get("currency", "USD") != "USD" or c.get("value") in (None, ""):
            continue
        try:
            v = float(c["value"])
        except (TypeError, ValueError):
            continue
        if best is None or v < best[0]:
            best = (v, o.get("shippingCostType") or None)
    return best or (None, None)


def seller_of(it):
    """(positive feedback %, feedback score) from a Browse item summary; None where eBay didn't say."""
    s = it.get("seller") or {}
    try:
        pct = float(s["feedbackPercentage"]) if s.get("feedbackPercentage") not in (None, "") else None
    except (TypeError, ValueError):
        pct = None
    score = s.get("feedbackScore")
    return pct, (int(score) if isinstance(score, (int, float)) or str(score or "").isdigit() else None)


_EXTRAS_OK = None


def listing_extras_ok():
    """True once db/074 has added listings.shipping etc. Checked once per run, so this code can ship before the
    migration without breaking the price sweep (an unknown column would fail every upsert)."""
    global _EXTRAS_OK
    if _EXTRAS_OK is None:
        try:
            supa.select("listings", {"select": "shipping,ship_type,seller_pct,seller_score", "limit": "1"})
            _EXTRAS_OK = True
        except (Exception, SystemExit):   # no column yet, or no database (tests): leave the extras out
            _EXTRAS_OK = False
    return _EXTRAS_OK


def to_listing(it, matcher, t):
    """A Browse item summary -> a listings row, or None if it isn't one clear single card.
    The rules live in prices.to_listing, shared with the Sleepers scanner (A03). Shipping and seller feedback are
    added here, not in prices.py, so the scanner's copy and its tables are untouched (Week 1 trust stops, Dec 1)."""
    row = prices.to_listing(it, matcher, iso(t), big)
    if row is not None and listing_extras_ok():
        row["shipping"], row["ship_type"] = shipping_of(it)
        row["seller_pct"], row["seller_score"] = seller_of(it)
    return row


def user_token():
    """A token for Trading API GetItem: an Auth'n'Auth token (EBAY_AUTH_TOKEN, lasts ~18 months)
    or an OAuth refresh token (EBAY_REFRESH_TOKEN) exchanged for a short-lived access token."""
    if os.environ.get("EBAY_AUTH_TOKEN"):
        return ("authnauth", os.environ["EBAY_AUTH_TOKEN"])
    try:   # kept in Supabase app_secrets (no public access) when it can't be a GitHub secret
        row = supa.select("app_secrets", {"select": "value", "name": "eq.ebay_auth_token"})
        if row and row[0].get("value"):
            return ("authnauth", row[0]["value"])
    except Exception as e:
        print("could not read app_secrets:", e)
    rt = os.environ.get("EBAY_REFRESH_TOKEN")
    if not rt:
        return None
    r = requests.post(f"{EBAY}/identity/v1/oauth2/token",
                      auth=(os.environ["EBAY_CLIENT_ID"], os.environ["EBAY_CLIENT_SECRET"]),
                      data={"grant_type": "refresh_token", "refresh_token": rt,
                            "scope": "https://api.ebay.com/oauth/api_scope"}, timeout=30)
    r.raise_for_status()
    return ("oauth", r.json()["access_token"])


def ebay_record(utok, external_id):
    """eBay's own record of a finished listing via Trading API GetItem (works up to 90 days after it ends)."""
    got = ebay_item(utok, external_id)
    return got and got["record"]


def ebay_item(utok, external_id, missing_ok=False):
    """GetItem -> {"record": {...} or None while live, "summary": Browse-style item summary, "live", "qty_sold"} or None.
    missing_ok: return {"missing": True} when eBay says the item is gone from its records (error 17)."""
    legacy = external_id.split("|")[1] if "|" in external_id else external_id.split(":")[-1]
    kind, token = utok
    creds = (f"<RequesterCredentials><eBayAuthToken>{token}</eBayAuthToken></RequesterCredentials>"
             if kind == "authnauth" else "")
    body = (f'<?xml version="1.0" encoding="utf-8"?><GetItemRequest xmlns="urn:ebay:apis:eBLBaseComponents">'
            f'{creds}<ItemID>{legacy}</ItemID><DetailLevel>ReturnAll</DetailLevel></GetItemRequest>')
    headers = {"X-EBAY-API-CALL-NAME": "GetItem", "X-EBAY-API-SITEID": "0",
               "X-EBAY-API-COMPATIBILITY-LEVEL": "1349", "Content-Type": "text/xml"}
    if kind == "oauth":
        headers["X-EBAY-API-IAF-TOKEN"] = token
    else:
        headers["X-EBAY-API-APP-NAME"] = os.environ.get("EBAY_CLIENT_ID", "")
    r = requests.post(TRADING, data=body.encode(), timeout=60, headers=headers)
    if r.status_code != 200:
        return None
    x = ET.fromstring(r.content)
    err = x.find("e:Errors", NS)
    if err is not None and x.findtext("e:Ack", default="", namespaces=NS) == "Failure":
        code = err.findtext("e:ErrorCode", default="", namespaces=NS)
        if code in ("931", "932", "16110", "21916984", "21917053"):   # token invalid / expired / revoked
            raise TokenError(err.findtext("e:LongMessage", default=code, namespaces=NS))
        if missing_ok and code in ("17", "1505"):                               # not in eBay's records (ended > ~90 days, or deleted)
            return {"missing": True}
        return None
    item = x.find("e:Item", NS)
    if item is None:
        return None
    f = lambda path, d="": item.findtext(path, default=d, namespaces=NS)
    st = item.find("e:SellingStatus", NS)
    qty = int(f("e:SellingStatus/e:QuantitySold", "0") or 0)
    listed = int(f("e:Quantity", "0") or 0)          # copies listed in total (multi-copy listings: 3 = three cards)
    price, cur = usd_price(st)
    bo = f("e:BestOfferDetails/e:BestOfferEnabled", "false") == "true"
    auction = f("e:ListingType") == "Chinese"
    pics = item.findall("e:PictureDetails/e:PictureURL", NS)
    summary = {"itemId": f"v1|{legacy}|0", "title": f("e:Title"), "itemEndDate": f("e:ListingDetails/e:EndTime") or None,
               "buyingOptions": ["AUCTION"] if auction else ["FIXED_PRICE"] + (["BEST_OFFER"] if bo else []),
               "bidCount": int(f("e:SellingStatus/e:BidCount", "0") or 0),
               ("currentBidPrice" if auction else "price"): {"value": str(price), "currency": cur},
               "itemWebUrl": f("e:ListingDetails/e:ViewItemURL") or f"https://www.ebay.com/itm/{legacy}",
               "image": {"imageUrl": pics[0].text if pics else ""}}
    desc = {}
    for d in item.findall("e:ConditionDescriptors/e:ConditionDescriptor", NS):
        desc[d.findtext("e:Name", default="", namespaces=NS)] = d.findtext("e:Value", default="", namespaces=NS)
    html = f("e:Description")
    text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", html)))[:5000]
    cond, src = prices.parse_condition(summary["title"], desc.get("40001"), text)
    summary["_condition"] = (cond, src)
    summary["_ebay_cond"] = prices.EBAY_COND.get(desc.get("40001"), "")   # the field alone, for the check (Dec 6)
    # Cert number from the listing's item specifics (David 2026-11-29, A11 #3: keep the cert when we can get it).
    specs = {}
    for nv in item.findall("e:ItemSpecifics/e:NameValueList", NS):
        specs[(nv.findtext("e:Name", default="", namespaces=NS) or "").strip().lower()] = nv.findtext("e:Value", default="", namespaces=NS)
    summary["_cert"] = parse_cert(specs)
    live = st is None or f("e:SellingStatus/e:ListingStatus") == "Active"
    # No US-dollar figure from eBay (rare): don't trust the price; settle falls back to what search showed in USD.
    record = None if live or cur != "USD" else {"sold": qty > 0, "price": price, "qty_sold": qty,
                                "best_offer_accepted": bo and not auction}
    raw = st.find("e:CurrentPrice", NS) if st is not None else None
    # Dec 8 (David): a multi-copy Buy It Now that sells out often stays "Active" on eBay (out-of-stock option) and just
    # drops out of search. Zero copies left = finished, so it gets a record like an ended listing.
    sold_out = live and not auction and listed > 0 and qty >= listed
    if sold_out and cur == "USD":
        record = {"sold": True, "price": price, "qty_sold": qty, "best_offer_accepted": bo}
    return {"record": record, "summary": summary, "live": live and not sold_out, "qty_sold": qty, "qty_listed": listed,
            "seller": f("e:Seller/e:UserID") or None, "started_at": f("e:ListingDetails/e:StartTime") or None,
            "ended_at": f("e:ListingDetails/e:EndTime") or None,   # relist check (Dec 26)
            "_raw_currency": raw.get("currencyID", "USD") if raw is not None else None}


def usd_price(st):
    """(price, currency) from GetItem's SellingStatus, in US dollars whenever eBay gives a conversion.

    CurrentPrice is in the seller's own currency (CAD for a Canadian seller); ConvertedCurrentPrice is eBay's
    figure in US dollars for the US site. Saving CurrentPrice as USD made Canadian sales ~42% too high (Dec 1).
    """
    if st is None:
        return 0.0, "USD"
    cp, conv = st.find("e:CurrentPrice", NS), st.find("e:ConvertedCurrentPrice", NS)
    cur = cp.get("currencyID", "USD") if cp is not None else "USD"
    if cur != "USD" and conv is not None and conv.get("currencyID", "USD") == "USD" and (conv.text or "").strip():
        return float(conv.text), "USD"
    return float((cp.text if cp is not None else "0") or 0), cur


def parse_cert(specs):
    """Grading cert number from eBay item specifics ({lowercased name: value}), or None.
    Sellers use names like "Certification Number" or "Cert Number"; only 6-12 digit values count."""
    for name, value in (specs or {}).items():
        if re.search(r"\bcert", name or ""):
            m = re.search(r"\b(\d{6,12})\b", value or "")
            if m:
                return m.group(1)
    return None


def fill_thumbs(limit=200, table="sales"):
    """Save a small copy of each waiting sale's listing photo, so the Buying Desk can show it
    (the Buying Desk page can't load images from eBay directly)."""
    rows = supa.select(table, {"select": "id,image_url", "status": "eq.pending", "thumb_b64": "is.null",
                                 "image_url": "not.is.null", "limit": str(limit)})
    done = 0
    for r in rows[:limit]:
        url = re.sub(r"\$_\d+\.(JPG|jpg|PNG|png)", r"$_57.\1", big(r["image_url"]))   # ask eBay for a larger copy
        try:
            _, thumb = fetch_image(url)
        except Exception as e:
            print("photo failed for sale", r["id"], e)
            thumb = ""                                # don't retry forever
        supa.update(table, {"id": r["id"]}, {"thumb_b64": thumb})
        done += 1
    return done



def copy_id(external_id, n):
    """Sales row id for copy n of one listing: copy 1 keeps the listing's id (so the A04 one-sale-per-listing check
    still matches other paths), copies 2+ get '#q<n>' on the variation part, which sale_key keeps apart."""
    return external_id if n <= 1 else f"{external_id}#q{n}"


def record_copies(li, sale, rec, known, stats, t):
    """Insert one sales row per newly sold copy (Dec 8, David: multi-copy listings count every copy sold).
    Copies already recorded (listings.qty_sold) are skipped; a single-copy listing gives one row as before."""
    done = li.get("qty_sold") or 0
    total = max((rec or {}).get("qty_sold") or 1, 1) if rec is not None else 1
    for n in range(done + 1, total + 1):
        ext = copy_id(li["external_id"], n)
        key = prices.sale_key(ext)
        if key in known:
            stats["duplicate_skipped"] += 1
            continue
        known.add(key)
        row = {k: li.get(k) for k in ("card_id", "title", "currency", "grader", "grade", "printing",
                                       "edition", "bids", "url", "image_url", "confidence",
                                       "match_reason", "condition", "condition_source")}
        row["external_id"] = ext
        if li.get("cert"):
            row["cert"] = li["cert"]
        row.update(sale, source="eBay")
        if rec is not None:                           # eBay's own record said it sold
            row["ebay_check"], row["ebay_checked_at"] = "sold", iso(t)
        if total > 1:
            row["match_reason"] = f"{row.get('match_reason') or ''}, copy {n} of {total} sold".lstrip(", ")
        supa.insert("sales", [row], ignore_duplicates=True, returning=False)
        stats[sale["status"]] += 1

def seen_at(li):
    return datetime.fromisoformat(li["seen_at"].replace("Z", "+00:00"))


def stale_listings(active, ended, seen_ids, t, missing=frozenset()):
    """Buy It Now listings search hasn't seen for SALES_STALE_RECHECK_HOURS, oldest first, capped per run.
    `missing` (Dec 13): listings the card-by-card search should have seen but didn't go first, whatever their age.
    Dec 21: then expensive raw cards unseen for SALES_STALE_PRIORITY_HOURS, then everything else.
    Dec 31 (David): slabs unseen for SALES_STALE_SLAB_HOURS go before all of them."""
    taken = {li["external_id"] for li in ended}
    cut = t - timedelta(hours=cfg.SALES_STALE_RECHECK_HOURS)
    due = [li for li in active if li["kind"] != "AUCTION" and li["external_id"] not in taken
           and li["external_id"] not in seen_ids and li.get("seen_at")
           and (li["external_id"] in missing or seen_at(li) < cut)]
    high_cut = t - timedelta(hours=cfg.SALES_STALE_PRIORITY_HOURS)
    slab_cut = t - timedelta(hours=cfg.SALES_STALE_SLAB_HOURS)

    def rank(li):
        slab = (li.get("grader") or "Raw") != "Raw"
        if slab and (li["external_id"] in missing or seen_at(li) < slab_cut):
            return 0
        if li["external_id"] in missing:
            return 1
        dear = not slab and float(li.get("price") or 0) >= cfg.SALES_STALE_PRIORITY_PRICE
        return 2 if dear and seen_at(li) < high_cut else 3
    due.sort(key=lambda li: (rank(li), seen_at(li)))
    pick = [dict(li, _stale=True) for li in due[:cfg.SALES_STALE_RECHECK_PER_RUN]]
    return {"due": len(due), "high": sum(rank(li) in (0, 2) for li in due), "pick": pick}


def last_full_sweep():
    rows = supa.select("pipeline_runs", {"select": "started_at,stats", "job": "eq.collect_sales",
                                         "error": "is.null", "order": "started_at.desc", "limit": "50"})
    for r in rows:
        if (r.get("stats") or {}).get("full"):
            return datetime.fromisoformat(r["started_at"].replace("Z", "+00:00"))
    return None


def settle_sealed(t, full, stats, utok):
    """Ended sealed listings -> pending sealed_sales (same rules as cards), then the sealed price ranges."""
    active = supa.select("sealed_listings", {"select": "*", "state": "eq.active"})
    can_vanish = full and stats.get("sealed_complete") and stats.get("complete")
    n = {"ended": 0, "sold": 0, "unsold": 0, "gone": 0}
    for li in active:
        ends = datetime.fromisoformat(li["ends_at"].replace("Z", "+00:00")) if li.get("ends_at") else None
        auction = li["kind"] == "AUCTION"
        if not ((auction and ends and ends < t - timedelta(minutes=2)) or
                (not auction and ((ends and ends < t) or (can_vanish and li["seen_at"] and
                 datetime.fromisoformat(li["seen_at"].replace("Z", "+00:00")) < t - timedelta(minutes=5))))):
            continue
        if n["ended"] >= 60:                                  # PLACEHOLDER: sealed lookups per run
            break
        n["ended"] += 1
        rec = None
        if utok:
            try:
                got = ebay_item(utok, li["external_id"])
                rec = got and got["record"]
                time.sleep(0.2)
            except Exception as e:
                print("GetItem failed for sealed", li["external_id"], e)
            if rec is None and not auction and not (ends and ends < t):
                continue                                      # still live, just missing from search
        state, sale = sealed.settle(li, rec, t)
        n[state] = n.get(state, 0) + 1
        if sale:
            supa.insert("sealed_sales", [sale], ignore_duplicates=True, returning=False)
        supa.update("sealed_listings", {"external_id": li["external_id"]}, {"state": state})
    n["thumbs"] = fill_thumbs(table="sealed_sales", limit=60)
    n["ranges"] = supa.rpc("refresh_sealed_prices")
    stats["sealed"] = n



def item_specs(tok, external_id, stats=None):
    """A live listing's eBay item details ({name: value}) via Browse getItem (app token, 1 call), or None.
    Same call as ebay_psa.ebay_cert, which is known to work with the app token (the legacy-id route returned nothing)."""
    item_id = external_id.split(":", 1)[1] if external_id.startswith("ebay:") else external_id
    if not item_id.startswith("v1|"):
        item_id = f"v1|{item_id}|0"
    r = requests.get(f"{EBAY}/buy/browse/v1/item/{requests.utils.quote(item_id, safe='')}",
                     headers={"Authorization": f"Bearer {tok}", "X-EBAY-C-MARKETPLACE-ID": "EBAY_US"}, timeout=60)
    if r.status_code != 200:
        if stats is not None:
            stats["specs_failed"] = stats.get("specs_failed", 0) + 1
            stats["specs_last_status"] = f"{r.status_code} {r.text[:120]}"
        return None
    j = r.json()
    specs = {(a.get("name") or "").strip(): a.get("value") or "" for a in j.get("localizedAspects") or []}
    # Graded cards: eBay puts grader, grade and cert number in conditionDescriptors, not the item details
    # (found 2026-12-01: slab listings came back with no cert at all until this was read).
    for d in j.get("conditionDescriptors") or []:
        vals = " ".join(v.get("content") or "" for v in d.get("values") or [])
        if d.get("name") and vals:
            specs.setdefault(d["name"].strip(), vals)
    return specs


def fill_versions(tok, cards, stats, t):
    """A05 (plan v2, David 2026-12-01): live listings whose title doesn't say the edition or foil get it from the
    seller's eBay item details, then PSA slabs still missing an edition get it from their PSA cert label.
    Each listing is looked at once (specs_checked_at / psa_checked_at). db/061's trigger keeps the answer when
    the hourly sweep re-saves the listing from its title. Highest prices first."""
    stats["specs_checked"] = stats["specs_edition"] = stats["specs_printing"] = 0
    todo = supa.select("listings", {"select": "external_id,card_id,edition,printing,grader,match_reason", "state": "eq.active",
                                    "specs_checked_at": "is.null", "or": "(edition.eq.?,printing.eq.?,match_reason.ilike.*assumed Promo*)",
                                    "order": "price.desc", "limit": str(cfg.SPECS_PER_RUN)})
    for li in todo:
        card = cards.get(li["card_id"])
        if not card:
            continue
        try:
            specs = item_specs(tok, li["external_id"], stats)
        except Exception as e:
            print("getItem failed for", li["external_id"], e)
            continue
        if specs is None:
            continue                                  # lookup failed: leave it in the queue for a later run
        upd = {"specs_checked_at": iso(t)}
        if specs:
            ed, pr = prices.version_from_specs(specs, card)
            if ed and li.get("edition") == prices.UNKNOWN:
                upd["spec_edition"] = upd["edition"] = ed
                stats["specs_edition"] += 1
            # a promo only assumed to be the plain one (Dec 22): the seller's item details decide if they name a foil
            if pr and (li.get("printing") == prices.UNKNOWN or "assumed Promo" in (li.get("match_reason") or "")):
                upd["spec_printing"] = upd["printing"] = pr
                stats["specs_printing"] += 1
            cert = parse_cert({k.lower(): v for k, v in specs.items()})
            if cert and (li.get("grader") or "").upper() == "PSA":
                upd["spec_cert"] = cert
        supa.update("listings", {"external_id": li["external_id"]}, upd)
        stats["specs_checked"] += 1
        time.sleep(0.2)
    # PSA slabs: the label says 1st Edition when it is one. Goes through the psa_certs cache (Dec 18 2026):
    # a cert Jonin has already looked up costs nothing; a new one shares the daily PSA count with members.
    stats["psa_checked"] = stats["psa_edition"] = stats["psa_cached"] = 0
    if cfg.PSA_EDITION_PER_RUN <= 0:
        return
    slabs = supa.select("listings", {"select": "external_id,card_id,spec_cert", "state": "eq.active", "edition": "eq.?",
                                     "spec_cert": "not.is.null", "psa_checked_at": "is.null",
                                     "order": "price.desc", "limit": str(cfg.PSA_EDITION_PER_RUN)})
    budget = Budget(cfg.PSA_EDITION_PER_RUN)      # per-run cap; the shared daily count is taken in hub-featured
    for li in slabs:
        card = cards.get(li["card_id"])
        try:
            info = psa_cert_info(li["spec_cert"], budget, li.get("card_id"), stats)
        except OutOfCalls:
            break
        if info == "retry":
            continue                                  # PSA error: leave it for a later run
        upd = {"psa_checked_at": iso(t)}
        if info and card:
            ed, _ = prices.version_from_specs({"variety": info.get("Variety"), "brand": info.get("Brand")}, card)
            if ed:
                upd["spec_edition"] = upd["edition"] = ed
                stats["psa_edition"] += 1
        supa.update("listings", {"external_id": li["external_id"]}, upd)
        stats["psa_checked"] += 1


def check_stolen(tok, stats):
    """Stolen certs (db/152, db/153): a live slab listing that is the same card, grader and grade as one on David's private
    stolen list gets its cert read from the eBay item details. Same cert = confirmed (emailed to him), another cert = dropped,
    no cert = stays a possible match in the Hub. Usually 0 calls; each listing is looked at once."""
    supa.rpc("stolen_sweep")
    n = 0
    for h in supa.rpc("stolen_to_check") or []:
        specs = item_specs(tok, h["external_id"], stats)
        if specs is None:
            continue                                  # lookup failed: try again next run
        supa.rpc("stolen_hit_cert", {"p_hit": h["hit_id"], "p_cert": parse_cert({k.lower(): v for k, v in specs.items()})})
        n += 1
        time.sleep(0.2)
    if n:
        supa.rpc("stolen_sweep")                      # sends the email for anything just confirmed
    stats["stolen_checked"] = n


_DRAIN = None


def psa_fields(r):
    return {"Variety": r.get("variety"), "Brand": r.get("brand"), "CardNumber": r.get("card_number") or r.get("number"),
            "Grade": r.get("grade")}


def psa_cert_info(cert, budget, card_id=None, stats=None):
    """PSA cert label fields (Variety, Brand). A cert already in psa_certs costs nothing. A new one goes through
    the hub-featured Edge Function, which calls PSA's new API once, saves the cert to psa_certs (so nobody pays
    for it again) and takes the call from the shared daily count, leaving PSA_MEMBER_RESERVE for members.
    Returns None when PSA has no such cert, "retry" on an error (Dec 18 2026; was the old API, refused with 403)."""
    global _DRAIN
    rows = supa.select("psa_certs", {"select": "status,variety,brand,card_number,grade", "cert": f"eq.{cert}"})
    if rows and rows[0]["status"] in ("ok", "not_found"):
        if stats is not None:
            stats["psa_cached"] += 1
        r = rows[0]
        return psa_fields(r) if r["status"] == "ok" else None
    budget.spend()
    if _DRAIN is None:
        sec = supa.select("app_secrets", {"select": "value", "name": "eq.drain_token"})
        _DRAIN = sec[0]["value"] if sec else ""
    r = requests.post(f"{supa.URL}/functions/v1/hub-featured", timeout=60,
                      headers={"Content-Type": "application/json", "x-drain-token": _DRAIN},
                      json={"action": "psa", "cert": cert, "card_id": card_id, "reserve": cfg.PSA_MEMBER_RESERVE})
    d = r.json() if r.ok else {"status": "error", "http": r.status_code}
    st = d.get("status")
    if st in ("limit", "no_token"):
        raise OutOfCalls
    if st == "ok":
        return psa_fields(d)
    if st == "not_found":
        return None
    print("PSA lookup failed for", cert, d)
    return "retry"

def main():
    with supa.Run("collect_sales") as run:
        t = now()
        stats = run.stats = {"full": False, "seen": 0, "matched": 0, "ended": 0, "sold": 0, "approved": 0,
                             "pending": 0, "unsold": 0, "gone": 0, "confirmed_by_ebay": 0}
        matcher_cards = supa.select("cards")
        matcher = Matcher(matcher_cards, supa.select("sets"))
        tok = ebay_token()
        budget = Budget(cfg.SALES_MAX_CALLS_PER_RUN)
        rows, seen_ids = {}, set()
        unnumbered = {}                                       # slabs with no card number in the title (slab_numbers.py)
        nomatch = {}                                          # listings no card fits, kept for review (unmatched.py)
        srows = {}                                            # sealed listings (sealed.py)
        try:
            products = supa.select("products")
            sets_all = supa.select("sets")
        except Exception as e:                                # sealed must never stop card prices
            print("sealed catalog failed to load:", e)
            products, sets_all = [], []

        def take(it):
            """Sealed product first, else a single card."""
            if products:
                try:
                    sr = sealed.to_listing(it, products, sets_all, iso(t))
                except Exception as e:
                    print("sealed match failed:", e)
                    sr = None
                if sr:
                    srows[sr["external_id"]] = sr
                    return
            row = to_listing(it, matcher, t)
            if row:
                rows[row["external_id"]] = row
            elif slab_numbers.is_candidate(it, matcher):
                unnumbered[f"ebay:{it['itemId']}"] = it
            else:                                             # no card for it: kept for review (db/164, Jan 1)
                um = unmatched.row(it, iso(t))
                if um:
                    nomatch[um["external_id"]] = um
        last = last_full_sweep()
        full = last is None or t - last >= timedelta(minutes=cfg.SALES_FULL_SWEEP_MINUTES - 5)
        window = f"buyingOptions:{{AUCTION}},itemEndDate:[{iso(t)}..{iso(t + timedelta(minutes=cfg.SALES_ENDING_WINDOW_MINUTES))}]"
        try:
            for q in cfg.SALES_QUERIES:                       # 1. auctions ending soon
                for it in search(tok, q, budget, 2, window):
                    stats["seen"] += 1
                    take(it)
            if full:                                          # 2. everything, about hourly
                complete = True
                for q in cfg.SALES_QUERIES:
                    got = 0
                    for it in search(tok, q, budget, cfg.SALES_PAGES_PER_QUERY):
                        got += 1
                        stats["seen"] += 1
                        seen_ids.add(f"ebay:{it['itemId']}")
                        take(it)
                    if got >= cfg.SALES_PAGES_PER_QUERY * 200:
                        complete = False              # more results than we read: can't tell what vanished
                for q in cfg.SLAB_QUERIES:                    # slabs past the broad searches' 2,000 cap
                    for it in search(tok, q, budget, cfg.SLAB_PAGES_PER_QUERY):
                        stats["seen"] += 1
                        stats["slab_seen"] = stats.get("slab_seen", 0) + 1
                        seen_ids.add(f"ebay:{it['itemId']}")
                        take(it)
                sealed_complete = complete
                for q in (cfg.SEALED_QUERIES if products else []):   # sealed: a few narrow searches
                    got = 0
                    for it in search(tok, q, budget, cfg.SEALED_PAGES_PER_QUERY, SEALED_FORMATS):
                        got += 1
                        stats["seen"] += 1
                        seen_ids.add(f"ebay:{it['itemId']}")
                        take(it)
                    if got >= cfg.SEALED_PAGES_PER_QUERY * 200:
                        sealed_complete = False
                stats["sealed_complete"] = sealed_complete
                stats["full"] = True
                stats["complete"] = complete
        except OutOfCalls:
            stats["stopped"] = "call budget used up"
            full = stats["full"] = False                      # an incomplete sweep can't say what vanished
        bf_complete, bf_seen = set(), set()
        try:                                                  # 4. card-by-card search for older listings (Dec 13)
            _, bf_complete, bf_seen = listing_backfill.run(search, tok, budget, matcher_cards, take, stats, OutOfCalls)
        except Exception as e:                                # never stops the price run
            stats["backfill_error"] = str(e)[:200]
        try:                                                  # 5. slabs with no number in the title (Dec 21)
            rows.update(slab_numbers.run(unnumbered, tok, budget, stats, t,
                                         build=lambda it: to_listing(it, matcher, t),
                                         specs_of=item_specs, cert_of=parse_cert, psa_info=psa_cert_info,
                                         psa_budget=Budget(cfg.SLAB_NUMBER_PSA_PER_RUN), out_of_calls=OutOfCalls))
        except Exception as e:                                # never stops the price run
            stats["slab_number_error"] = str(e)[:200]
        stats["matched"] = len(rows)
        stats["sealed_matched"] = len(srows)
        batch = list(rows.values())
        for i in range(0, len(batch), 500):
            supa.upsert_skipping_conflicts("listings", batch[i:i + 500], "external_id")
        try:                                                  # never stops the price run
            um = [v for k, v in nomatch.items() if k not in rows][:unmatched.MAX_PER_RUN]
            if um:
                supa.upsert("unmatched_listings", um, "external_id")
            stats["unmatched"] = len(um)
        except Exception as e:
            stats["unmatched_error"] = str(e)[:200]
        try:
            sb = list(srows.values())
            for i in range(0, len(sb), 500):
                supa.upsert("sealed_listings", sb[i:i + 500], "external_id")
            if srows:                                         # Club sealed alerts (db/081), new listings only
                stats["sealed_alerts"] = supa.rpc("jonin_queue_sealed_alerts", {"p_external_ids": list(srows)})
        except Exception as e:
            stats["sealed_error"] = f"listings: {e}"[:200]

        # 3. settle listings that ended
        active = supa.select("listings", {"select": "*", "state": "eq.active"})
        ended = []
        for li in active:
            ends = datetime.fromisoformat(li["ends_at"].replace("Z", "+00:00")) if li.get("ends_at") else None
            if li["kind"] == "AUCTION" and ends and ends < t - timedelta(minutes=2):
                ended.append(li)
            elif li["kind"] != "AUCTION" and ((ends and ends < t) or (full and stats.get("complete") and li["external_id"] not in seen_ids)):
                ended.append(li)
        # Dec 13: a card the card-by-card search saw in full, whose listing wasn't in the results -> probably ended,
        # so it is rechecked first (instead of waiting days in the queue).
        missing = {li["external_id"] for li in active if li.get("card_id") in bf_complete and li["external_id"] not in bf_seen}
        stats["backfill_missing"] = len(missing)
        stale = stale_listings(active, ended, seen_ids | bf_seen, t, missing)
        stats["stale_due"], stats["stale_high_due"] = stale["due"], stale["high"]
        ended += stale["pick"]
        stats["stale_checked"] = stats["stale_live"] = stats["stale_unknown"] = 0
        utok = None
        try:
            utok = user_token()
        except Exception as e:
            print("eBay user token failed, settling without it:", e)
        if utok:                                              # quick check that eBay accepts the token
            probe = next((li for li in active if li["kind"] == "FIXED_PRICE"), None)
            try:
                if probe:
                    ebay_record(utok, probe["external_id"])
                stats["ebay_token"] = "ok"
            except TokenError as e:
                stats["ebay_token"] = f"rejected: {e}"[:200]
                utok = None
            except Exception as e:
                stats["ebay_token"] = f"check failed: {e}"[:200]
        else:
            stats["ebay_token"] = "none"
        # A04: each eBay sale counts once, whichever path (this sweep, backfill, a hand entry) recorded it first
        known = {prices.sale_key(r.get("external_id")) for r in supa.select("sales", {"select": "external_id"})}
        known.discard(None)
        stats["duplicate_skipped"] = 0
        for li in ended[:cfg.SALES_MAX_SETTLE_PER_RUN]:
            is_stale = li.get("_stale")
            if is_stale:
                if not utok:
                    continue                                  # can't look it up without the user token
                stats["stale_checked"] += 1
            else:
                stats["ended"] += 1
            rec, got = None, None
            if utok:
                try:
                    got = ebay_item(utok, li["external_id"])
                    rec = got and got["record"]
                    if got and got["summary"].get("_cert"):
                        li["cert"] = got["summary"]["_cert"]
                    if got and got["summary"].get("_condition"):
                        cond, csrc = got["summary"]["_condition"]
                        if cond != prices.UNKNOWN or not li.get("condition"):
                            li["condition"], li["condition_source"] = cond, csrc
                    if got:                                   # Dec 6: flag title vs eBay condition field
                        li.update({k: v for k, v in prices.condition_scan(li, got).items() if k != "ebay_cond"})
                    time.sleep(0.2)
                except TokenError as e:
                    stats["ebay_token"] = f"rejected: {e}"[:200]
                    utok = None
                except Exception as e:
                    print("GetItem failed for", li["external_id"], e)
                if rec is None and li["kind"] != "AUCTION" and not (li.get("ends_at") and
                        datetime.fromisoformat(li["ends_at"].replace("Z", "+00:00")) < t):
                    upd = {}
                    if got and got.get("live") and got.get("_raw_currency") == "USD" \
                            and (got.get("qty_sold") or 0) > (li.get("qty_sold") or 0):
                        # Dec 8: copies sold from a multi-copy listing that is still up. Record them now.
                        part = {"sold": True, "price": float(got["summary"]["price"]["value"] or 0),
                                "qty_sold": got["qty_sold"], "best_offer_accepted": "BEST_OFFER" in got["summary"]["buyingOptions"]}
                        _, sale = prices.settle(li, part, t)
                        sale["sold_at"] = iso(t)                # eBay's GetItem has no per-copy date; when we saw it
                        record_copies(li, sale, part, known, stats, t)
                        stats["partial_copies"] = stats.get("partial_copies", 0) + 1
                        upd["qty_sold"] = got["qty_sold"]
                    if is_stale:                              # still live (or eBay didn't say): back of the queue
                        stats["stale_live" if got else "stale_unknown"] += 1
                        upd["seen_at"] = iso(t)
                        if got and li.get("condition") != prices.UNKNOWN and li.get("condition"):
                            upd["condition"], upd["condition_source"] = li["condition"], li["condition_source"]
                    if upd:
                        supa.update("listings", {"external_id": li["external_id"]}, upd)
                    continue                                  # still live on eBay, just missing from search
            state, sale = prices.settle(li, rec, t)
            if rec is not None:
                stats["confirmed_by_ebay"] += 1
            stats[state] += 1
            upd = {"state": state}
            if sale:
                record_copies(li, sale, rec, known, stats, t)
                if rec is not None:
                    upd["qty_sold"] = max(rec.get("qty_sold") or 1, li.get("qty_sold") or 0)
            supa.update("listings", {"external_id": li["external_id"]}, upd)
        try:
            settle_sealed(t, full, stats, utok)
        except Exception as e:                                # sealed must never stop card prices
            stats["sealed_error"] = f"settle: {e}"[:200]
        try:                                                  # 3b. every eBay sale not yet confirmed by eBay (Dec 6)
            if utok:
                import ebay_check
                stats["sold_check"] = ebay_check.sweep(utok, t)
                try:                                          # needs db/107 (sales.ebay_cond)
                    stats["condition_check"] = ebay_check.condition_sweep(utok, t)
                except Exception as e:
                    stats["condition_check"] = f"error: {e}"[:200]
            else:
                stats["sold_check"] = "skipped: no eBay token"
        except Exception as e:                                # never stops card prices
            stats["sold_check"] = f"error: {e}"[:200]
        try:                                                  # 3c. sold, then put up again by the seller (Dec 26)
            if utok:
                import relist_check
                stats["relist_check"] = relist_check.sweep(utok, t)
        except Exception as e:                                # never stops card prices
            stats["relist_check"] = f"error: {e}"[:200]
        try:                                                  # 4. A05: unknown edition / foil from item details
            fill_versions(tok, {c["id"]: c for c in matcher_cards}, stats, t)
        except Exception as e:                                # never stops card prices
            stats["specs_error"] = f"{e}"[:200]
        try:                                                  # 5. slabs on the private stolen list
            check_stolen(tok, stats)
        except Exception as e:                                # never stops card prices
            stats["stolen_error"] = f"{e}"[:200]
        stats["thumbs"] = fill_thumbs()
        stats["ranges"] = supa.rpc("refresh_price_ranges")
        print(stats)


if __name__ == "__main__":
    main()
