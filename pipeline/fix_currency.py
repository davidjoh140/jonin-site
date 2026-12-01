"""One-off (Dec 1): fix sales saved in the seller's currency (mostly CAD) as if it were USD.

Candidates: eBay sales whose price is more than 20% above the USD price we last saw on the listing.
For each, ask eBay (GetItem) again; if the seller's currency wasn't USD, save eBay's US-dollar price.
Status (approved / pending / rejected) is left alone. Then the price ranges are rebuilt.

Env: SUPABASE_URL, SUPABASE_SERVICE_KEY, EBAY_CLIENT_ID, EBAY_CLIENT_SECRET.
"""
import time

import supa
from collect_sales import TokenError, ebay_item, user_token

RATIO = 1.2   # sale price / last seen listing price above this = worth asking eBay


def candidates(sales_table, listings_table):
    listed = {r["external_id"]: float(r["price"] or 0)
              for r in supa.select(listings_table, {"select": "external_id,price"})}
    out = []
    for r in supa.select(sales_table, {"select": "id,external_id,price,review_note", "source": "eq.eBay"}):
        lp = listed.get(r["external_id"]) or 0
        if lp > 0 and float(r["price"] or 0) / lp > RATIO:
            out.append(r)
    return out


def main():
    with supa.Run("fix_currency") as run:
        stats = run.stats = {"checked": 0, "fixed": 0, "already_usd": 0, "not_found": 0, "fixes": []}
        utok = user_token()
        if not utok:
            raise SystemExit("no eBay token")
        for table, listings in (("sales", "listings"), ("sealed_sales", "sealed_listings")):
            for r in candidates(table, listings):
                stats["checked"] += 1
                try:
                    got = ebay_item(utok, r["external_id"])
                except TokenError as e:
                    stats["stopped"] = f"eBay token rejected: {e}"[:200]
                    break
                time.sleep(0.2)
                price = (got or {}).get("summary", {}).get("price") or \
                        (got or {}).get("summary", {}).get("currentBidPrice") or {}
                raw = (got or {}).get("_raw_currency")
                if not got or not price:
                    stats["not_found"] += 1
                    continue
                if raw in (None, "USD"):
                    stats["already_usd"] += 1
                    continue
                new = round(float(price["value"]), 2)
                note = f"price converted from {raw} {r['price']} to USD (Dec 1 fix)"
                supa.update(table, {"id": r["id"]}, {
                    "price": new, "currency": "USD",
                    "review_note": "; ".join(x for x in (r.get("review_note"), note) if x)})
                stats["fixed"] += 1
                stats["fixes"].append(f"{table}#{r['id']}: {r['price']} {raw} -> {new} USD")
        stats["ranges"] = supa.rpc("refresh_price_ranges")
        stats["sealed_ranges"] = supa.rpc("refresh_sealed_prices")
        print(stats)


if __name__ == "__main__":
    main()
