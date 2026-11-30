"""Sealed products -> pipeline/sealed.json for the /sealed/ pages (sealed_pages.py).

Called from export_cards.py with the service key; the sealed tables themselves aren't readable from the site.
Free for everyone (same as cards, David 2026-11-27): the price range per edition, the last five sold, and what's
listed now (most expensive first, affiliate links).
"""
import json
from datetime import datetime, timezone
from pathlib import Path

OUT = Path(__file__).resolve().parent / "sealed.json"
RECENT = 5           # last sold shown on each product page (same five as card pages for free visitors)
LIVE = 12            # PLACEHOLDER: current listings kept per product
HIST = 200           # sales kept for each product's price history chart (oldest first)


def stats(ss):
    """Headline numbers for a product page: approved sales count, average, high, low, last sale [price, date]."""
    if not ss:
        return None
    ps = [x[0] for x in ss]
    return {"n": len(ps), "avg": round(sum(ps) / len(ps), 2), "high": max(ps), "low": min(ps), "last": [ss[0][0], ss[0][2]]}


def decklists(products, deck_cards):
    """product id -> {"secs": [[section, [[card_id, name, qty, number], ...]], ...], "src": [...], "shared": bool}.
    A deck entry with no list of its own (The Path to Hokage: Naruto) shows the main deck its versions share,
    when every version lists the same one."""
    by = {}
    for r in sorted(deck_cards, key=lambda r: (r["product_id"], 0 if r.get("section") == "main" else 1,
                                                r.get("section") or "", r.get("sort") or 0)):
        d = by.setdefault(r["product_id"], {"secs": [], "src": [], "shared": False})
        sec = r.get("section") or "main"
        if not d["secs"] or d["secs"][-1][0] != sec:
            d["secs"].append([sec, []])
        d["secs"][-1][1].append([r.get("card_id") or "", r.get("name") or r.get("number") or "", r.get("qty") or 1,
                                 r.get("number") or ""])
        if r.get("source") and r["source"] not in d["src"]:
            d["src"].append(r["source"])
    for p in products:
        if p["id"] in by:
            continue
        kids = [by.get(k["id"]) for k in products if k.get("parent_id") == p["id"]]
        mains = [next((sec for sec in (k or {}).get("secs", []) if sec[0] == "main"), None) for k in kids]
        if len(kids) > 1 and all(mains) and all(m == mains[0] for m in mains):
            by[p["id"]] = {"secs": [mains[0]], "src": kids[0]["src"], "shared": True}
    return by


def build(products, sets, ranges, sales, listings, now=None, deck_cards=()):
    now = (now or datetime.now(timezone.utc)).isoformat()
    set_name = {s["id"]: s["name"] for s in sets}
    set_sort = {s["id"]: s.get("sort", 99) for s in sets}
    rng, sold, live = {}, {}, {}
    for r in ranges:
        rng.setdefault(r["product_id"], []).append(
            {"ed": r.get("edition") or "", "low": float(r["low"]), "high": float(r["high"]),
             "avg": float(r["avg_price"]) if r.get("avg_price") is not None else None,
             "n": r["sales_count"], "last": (r.get("last_sold_at") or "")[:10]})
    for s in sorted(sales, key=lambda x: (x.get("sold_at") or ""), reverse=True):
        sold.setdefault(s["product_id"], []).append(
            [float(s["price"]), s.get("edition") or "", (s.get("sold_at") or "")[:10], s.get("url") or "",
             s.get("source") or "eBay", s.get("image_url") or ""])
    for li in sorted(listings, key=lambda x: float(x.get("price") or 0), reverse=True):   # most expensive first
        if not li.get("price") or (li.get("ends_at") and li["ends_at"] < now):
            continue                                  # ended, waiting to be settled
        live.setdefault(li["product_id"], []).append(
            {"t": li.get("title") or "", "p": float(li["price"]), "ed": li.get("edition") or "",
             "k": li.get("kind"), "b": li.get("bids") or 0, "bo": bool(li.get("best_offer")),
             "end": li.get("ends_at"), "u": li.get("url") or "", "img": li.get("image_url") or ""})
    # a set-level entry also shows its arts' / decks' sales (its price counts every sale of the item)
    kids = {}
    for p in products:
        if p.get("parent_id"):
            kids.setdefault(p["parent_id"], []).append(p["id"])
    for parent, ids in kids.items():
        extra = [x for k in ids for x in sold.get(k, [])]
        if extra:
            sold[parent] = sorted(sold.get(parent, []) + extra, key=lambda x: x[2], reverse=True)
    decks = decklists(products, deck_cards)
    out = []
    for p in sorted(products, key=lambda p: (set_sort.get(p["set_id"], 99), p.get("sort") or 0, p["name"])):
        if not p.get("public", True) or not p.get("slug"):
            continue
        ss, ll = sold.get(p["id"], []), live.get(p["id"], [])
        img = p.get("image_url") or ""
        credit = "Seller photo" if ("/site/sealed/" in img or "/img/sealed/" in img) else ""   # picked in the Hub from an eBay listing
        if not img:
            img = next((x[5] for x in ss if x[5]), "") or next((x["img"] for x in ll if x["img"]), "")
            credit = "Seller photo" if img else ""
        out.append({"id": p["id"], "slug": p["slug"], "name": p["name"], "kind": p["kind"], "set": p["set_id"],
                    "set_name": set_name.get(p["set_id"], ""), "released": p.get("released") or "",
                    "contents": p.get("contents") or "", "msrp": float(p["msrp"]) if p.get("msrp") is not None else None,
                    "confirmed": bool(p.get("confirmed")), "img": img, "credit": credit,
                    "art": p.get("art") or "", "parent": p.get("parent_id") or "",
                    "ranges": sorted(rng.get(p["id"], []), key=lambda r: r["ed"]),
                    "recent": [x[:5] for x in ss[:RECENT]], "live": ll[:LIVE], "live_n": len(ll), "live_from": min((x["p"] for x in ll), default=None),
                    "hist": [[x[2], x[0], x[1]] for x in reversed(ss[:HIST]) if x[2]],
                    "stats": stats(ss)})
        if p["id"] in decks:
            out[-1]["inside"] = decks[p["id"]]
    return {"products": out}


def write(products, sets, ranges, sales, listings, deck_cards=()):
    data = build(products, sets, ranges, sales, listings, deck_cards=deck_cards)
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n"
    if not OUT.exists() or OUT.read_text() != text:
        OUT.write_text(text)
    return len(data["products"])
