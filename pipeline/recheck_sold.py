"""Throwaway: read-only trial of relist_check on past sales. Changes no sales."""
from datetime import datetime, timezone

import collect_sales
import relist_check
import supa

keep, real = {}, collect_sales.ebay_item


def ebay_item(utok, ext, missing_ok=False):
    got = real(utok, ext, missing_ok)
    keep[relist_check.item_no(ext)] = {k: (got or {}).get(k) for k in ("started_at", "ended_at", "qty_sold", "live")} | {
        "price": ((got or {}).get("summary") or {}).get("price", ((got or {}).get("summary") or {}).get("currentBidPrice"))}
    return got


collect_sales.ebay_item = ebay_item
with supa.Run("recheck_sold") as run:
    t, u = datetime.now(timezone.utc), collect_sales.user_token()
    run.stats["mode"] = "relist_trial2"
    run.stats["normal"] = relist_check.sweep(u, t, per_run=0, write=False)
    run.stats["result"] = r = relist_check.sweep(u, t, new_days=45, per_run=400, write=False)
    run.stats["looks"] = {i: keep.get(i) for _, i in r["ids"]}
    from supa import select
    ext = {s["id"]: relist_check.item_no(s["external_id"]) for s in select("sales", {"select": "id,external_id", "id": "in.(%s)" % ",".join(str(a) for a, _ in r["ids"])})}
    run.stats["sold"] = {str(a): keep.get(ext[a]) for a, _ in r["ids"]}
