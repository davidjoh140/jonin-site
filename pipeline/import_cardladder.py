"""Card Ladder sales -> `sales` (David, Dec 1 2026).

Rows arrive in `cardladder_raw` from a script on David's signed-in Card Ladder page (db/071). Card Ladder sales are
prechecked, so a match goes straight in as approved. Same Matcher and title parsers as the eBay collector.
Rules (David): duplicates skipped (same eBay item already in `sales`); lots skipped; no "1st" in the title = Unlimited
(skipped if the card has no Unlimited printing). Each raw row gets processed_at + a one-line result.

Env: SUPABASE_URL, SUPABASE_SERVICE_KEY.
"""
import re

import requests
from datetime import datetime, timedelta, timezone

import ebay_check
import prices
import supa
from match import Matcher

MAX_AGE_DAYS = 365      # PLACEHOLDER (David, Dec 1): last 1 year of Card Ladder history
SOLD_HOUR_UTC = 12      # PLACEHOLDER: Card Ladder gives the sale date only
TYPES = {"Auction": ("auction", "final"), "Fixed Price": ("buy_it_now", "final"),
         "Best Offer": ("best_offer", "offer_accepted")}  # CL shows the accepted Best Offer price
NUM = re.compile(r"(?<![\w$.])(?:[NJMC]-?(?:US-?)?)?\d{2,4}(?![\w.%])")


# Numbers in a title that aren't card numbers: series/set numbers ("SER 11", "SERIES 26", "S20"), grades
# ("PSA 9", "TAG 10", "CGC 8.5"), pack/release counts ("6/3", "7/3" Ninja/Squad promos).
NOT_CARD_NUM = re.compile(r"\b(?:SER(?:IES|IRS)?|SET|S|VOL(?:UME)?|TOURNAMENT PACK|TP|UNS)\s?\.?\s?\d{1,2}\b"
                          r"|\b(?:PSA|BGS|CGC|TAG|SGC|ACE|GMA|PCG|BECKETT|GRADED?|GEM MT|GEM MINT|GEM|MINT|NM-MT|POP(?: OF)?)"
                          r"\s?:?\s?\d{1,3}(?:\.\d)?\b"
                          r"|\*\s?\d+|\bCERT\s?#?\s?\d+|\b\d{1,3}\s?CERT\b|\bD\d-\d+\b|\b\d{1,2}-\d\s+OF\b"
                          r"|\bCCG\s?\d{1,2}\b|\b\d{1,2}\s?:"
                          r"|\b\d{1,2}\s?/\s?\d{1,2}\b")


def card_numbers(title):
    """Distinct number-like tokens (card numbers), ignoring years, '1st', series numbers and grades."""
    t = NOT_CARD_NUM.sub(" ", title.upper().replace(" 1ST", ""))
    nums = set(NUM.findall(t))
    return {n for n in nums if not re.fullmatch(r"(19|20)\d\d", n)}


def same_day_key(s):
    """Same card + version + price + sold date: David treats a second one as a duplicate (Dec 1)."""
    return (s.get("card_id"), s.get("printing") or "", s.get("edition") or "", s.get("grader") or "Raw",
            s.get("grade") or "", round(float(s.get("price") or 0), 2), str(s.get("sold_at") or "")[:10])


# Card Ladder's source line ("FANATICS BUY NOW", "GOLDIN", "EBAY - SELLER") -> the name card pages show.
PLATFORMS = {"EBAY": "eBay", "FANATICS": "Fanatics", "GOLDIN": "Goldin", "PWCC": "PWCC", "HERITAGE": "Heritage",
             "ALT": "Alt", "MYSLABS": "MySlabs", "PRISTINE": "Pristine Auction", "COMC": "COMC"}


def platform(source):
    first = (source or "").upper().replace("-", " ").split()
    return PLATFORMS.get(first[0], first[0].title()) if first else "Card Ladder"


SLAB = re.compile(r"\b(?:PSA|BGS|CGC|TAG)\b", re.I)


def queue_order(rows):
    """Slabs first (David, Dec 31), then newest sale first, so a backlog never holds up what matters most."""
    return sorted(sorted(rows, key=lambda r: r["sold_on"], reverse=True), key=lambda r: not SLAB.search(r["title"]))


SLAB_WORDS = re.compile(r"\b(?:PSA|BGS|CGC|TAG|BECKETT|GEM\s?MT|GEM MINT)\s?(?:\d|GEM|MINT|[A-Z]+ )|\bGEM MT\b|\bPSA\b", re.I)
SEVERAL = re.compile(r"\((?:x\s?)?[2-9]\)|\bx\s?[2-9]\b|\b[2-9]\s?x\b|\blot\b|\bplayset\b|\bset of\b|\bbundle\b", re.I)
FIRST_ED_SETS = {str(n) for n in range(13, 26)}      # auto_approve_sales has the same rule: no Unlimited in sets 13-25


def unsure(sale, set_id, rng=None):
    """Why this sale needs David's eyes, or None when the card is certain (David, Jan 1 2027: Card Ladder sales go
    straight in, "as long as you are sure of the card"). Same guards as auto_approve_sales, except that a matching number
    plus the card's full name is enough. rng: (low, high) of the same card version in price_ranges."""
    why, title = sale.get("match_reason") or "", sale.get("title") or ""
    if (sale.get("confidence") or 0) < 0.9 and "full name" not in why:
        return "card number and name don't both match"
    if sale.get("printing") == "?":
        return "foil not known"
    if sale.get("edition") == "?" or (str(set_id) in FIRST_ED_SETS and sale.get("edition") == "Unlimited"):
        return "edition not clear"
    if (sale.get("grader") or "Raw") == "Raw" and SLAB_WORDS.search(title):
        return "looks graded, but no grade was read"
    if SEVERAL.search(title):
        return "may be more than one card"
    if rng and rng[0] and rng[1] and not rng[0] / 3 <= sale["price"] <= rng[1] * 3:
        return "price far from this card's other sales"
    return None


CROSS_DAYS = 3          # PLACEHOLDER (Jan 1 2027): the same sale can be dated a little apart on two sites
CROSS_MARK = "Same card, grade and price also sold on eBay"


def cross_site(sales):
    """[(other-site sale, eBay sale)] that may be one sale listed on both sites (David, Jan 1 2027: don't double up).
    The item numbers can't show it, so: same card, grader, grade and price, within CROSS_DAYS. Not proof: on Dec 31 2026
    two PSA 10 N-1096 with different certs both sold for $15,000, so David decides. Each sale is asked about once."""
    def key(s):
        return s["card_id"], s.get("grader") or "Raw", s.get("grade") or "", round(float(s["price"]), 2)

    def day(s):
        return datetime.fromisoformat(s["sold_at"].replace("Z", "+00:00"))
    ebay = {}
    for s in sales:
        if s["source"] == "eBay" and s["status"] in ("approved", "pending"):
            ebay.setdefault(key(s), []).append(s)
    out = []
    for s in sales:
        if s["source"] in ("eBay", "Private") or s["status"] != "approved" or CROSS_MARK in (s.get("match_reason") or ""):
            continue
        twin = next((e for e in ebay.get(key(s), []) if abs(day(e) - day(s)) <= timedelta(days=CROSS_DAYS)), None)
        if twin:
            out.append((s, twin))
    return out


def hold_cross_site():
    """Those go back to Price checks. The open sale_notes row keeps auto_approve_sales from putting them straight back."""
    since = (datetime.now(timezone.utc) - timedelta(days=60)).isoformat()
    sales = supa.select("sales", {"select": "id,source,status,card_id,grader,grade,price,sold_at,url,match_reason,review_note",
                                  "status": "in.(approved,pending)", "sold_at": f"gte.{since}", "order": "id.asc"})
    found = cross_site(sales)
    for s, twin in found:
        why = f"{CROSS_MARK}, may be one sale on two sites. Compare the cert numbers: {twin.get('url') or 'sale ' + str(twin['id'])}"
        supa.insert("sale_notes", [{"sale_id": s["id"], "body": f"Hold for David, do not auto-approve: {why}"}], returning=False)
        supa.update("sales", {"id": s["id"]}, {
            "status": "pending", "reviewed_at": None,
            "match_reason": " · ".join(x for x in (s.get("match_reason"), why) if x),
            "review_note": " · ".join(x for x in (s.get("review_note"), "was approved, back to Price checks") if x)})
    return len(found)


def external_id(raw):
    """eBay sales keep the eBay id the collector uses; other sites (David, Dec 1: add them) get a Card Ladder id."""
    item = raw["item_id"]
    return f"ebay:v1|{item}|0" if item.isdigit() else f"cardladder:{item}"


def to_sale(raw, matcher, cards_by_id):
    """A cardladder_raw row -> (sales row, None) or (None, why skipped)."""
    item, title = raw["item_id"], raw["title"]
    ebay = item.isdigit()
    if len(card_numbers(title)) > 1:
        return None, "skipped: more than one card number (lot)"
    fake = {"itemId": f"v1|{item}|0", "title": title, "price": {"value": raw["price"], "currency": "USD"},
            "buyingOptions": ["AUCTION"] if raw.get("sale_type") == "Auction" else ["FIXED_PRICE"],
            "itemWebUrl": f"https://www.ebay.com/itm/{item}" if ebay else None}
    lst = prices.to_listing(fake, matcher, "")
    if not lst:
        return None, "skipped: no single-card match"
    edition, reason = lst["edition"], lst["match_reason"]
    if edition == "?":
        guess = prices.default_edition(cards_by_id.get(lst["card_id"], {}))
        if not guess:
            return None, "skipped: edition unknown and card has no Unlimited"
        edition, reason = guess, reason + f", assumed {guess} (no edition in title)"
    st, basis = TYPES.get(raw.get("sale_type") or "", ("buy_it_now", "final"))
    sold = datetime.fromisoformat(raw["sold_on"]).replace(hour=SOLD_HOUR_UTC, tzinfo=timezone.utc)
    return {"external_id": external_id(raw), "card_id": lst["card_id"], "title": title,
            "price": float(raw["price"]), "currency": "USD", "grader": lst["grader"], "grade": lst["grade"],
            "printing": lst["printing"], "edition": edition, "sold_at": sold.isoformat(),
            "source": "eBay" if ebay else platform(raw.get("source")), "url": lst["url"] if ebay else None, "sale_type": st, "price_basis": basis, "confidence": lst["confidence"],
            "match_reason": reason + ", via Card Ladder", "condition": lst["condition"],
            "condition_source": lst["condition_source"], "status": "approved",
            "reviewed_at": datetime.now(timezone.utc).isoformat(),
            "review_note": "Card Ladder import (prechecked)"}, None


def main():
    with supa.Run("import_cardladder") as run:
        stats = run.stats = {"todo": 0, "added": 0, "duplicate": 0, "skipped": 0, "too_old": 0,
                             "too_old_for_ebay": 0, "to_check": 0}
        todo = supa.select("cardladder_raw", {"select": "*", "processed_at": "is.null", "order": "created_at"})
        stats["todo"] = len(todo)
        if not todo:
            stats["cross_site"] = hold_cross_site()       # the eBay side can arrive later than the other one
            if stats["cross_site"]:
                supa.rpc("refresh_price_ranges")
            return
        cards = supa.select("cards")
        matcher = Matcher(cards, supa.select("sets"))
        by_id = {c["id"]: c for c in cards}
        existing = supa.select("sales", {"select": "external_id,card_id,printing,edition,grader,grade,price,sold_at,status"})
        known = {prices.sale_key(r.get("external_id")) for r in existing}   # rejected too: a rejected sale stays out
        same_day = {same_day_key(r) for r in existing if r.get("status") != "rejected"}
        cutoff = (datetime.now(timezone.utc) - timedelta(days=MAX_AGE_DAYS)).date().isoformat()
        now = datetime.now(timezone.utc).isoformat()
        ranges = {(x["card_id"], x["printing"], x["edition"], x["grader"], x["grade"]): (x["low"], x["high"])
                  for x in supa.select("price_ranges", {"select": "card_id,printing,edition,grader,grade,low,high",
                                                        "order": "card_id,printing,edition,grader,grade"})}
        for raw in queue_order(todo):
            if raw["sold_on"] < cutoff:
                result = "skipped: older than cutoff"
                stats["too_old"] += 1
            elif prices.sale_key(external_id(raw)) in known:
                result = "duplicate"
                stats["duplicate"] += 1
            else:
                sale, why = to_sale(raw, matcher, by_id)
                if sale and same_day_key(sale) in same_day:  # David (Dec 1): remove pairs
                    sale, why = None, "duplicate (same card, version, price and day as a sale already in Jonin)"
                # Jan 1 2027 (David): on Card Ladder = sold, so no waiting for eBay. ebay_check stays empty: the hourly
                # collector still looks afterwards, fills in the condition, and sends back a sale eBay shows nothing sold for.
                if sale and sale["source"] == "eBay" and ebay_check.too_old(sale["sold_at"]):
                    sale, why = None, "skipped: older than 90 days (eBay can't confirm)"
                    stats["too_old_for_ebay"] += 1
                if sale:
                    rng = ranges.get((sale["card_id"], sale["printing"] or "", sale["edition"] or "",
                                      sale["grader"] or "Raw", sale["grade"] or ""))
                    doubt = unsure(sale, by_id[sale["card_id"]].get("set_id"), rng)
                    if doubt:
                        sale.update(status="pending", reviewed_at=None, review_note=None,
                                    match_reason=f"{sale['match_reason']} · check: {doubt}")
                        stats["to_check"] += 1
                if sale:
                    try:
                        got = supa.insert("sales", [sale], ignore_duplicates=True)
                    except requests.HTTPError as e:   # 409: the eBay item landed in `sales` since we read it
                        if e.response is None or e.response.status_code != 409:
                            raise
                        got = []
                    result = f"added #{got[0]['id']}" if got else "duplicate"
                    stats["added" if got else "duplicate"] += 1
                    known.add(prices.sale_key(sale["external_id"]))
                    same_day.add(same_day_key(sale))
                else:
                    result = why
                    stats["skipped"] += 1
            supa.update("cardladder_raw", {"item_id": raw["item_id"]}, {"processed_at": now, "result": result})
        stats["cross_site"] = hold_cross_site()
        if stats["added"] or stats["cross_site"]:
            supa.rpc("refresh_price_ranges")


if __name__ == "__main__":
    main()
