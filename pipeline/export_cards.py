"""Rebuild public/cards.json from Supabase, so jonin.cards always shows the Supabase card list.

    python pipeline/export_cards.py            # write public/cards.json
    python pipeline/export_cards.py --check    # exit 1 if public/cards.json differs from Supabase

The file format is exactly what the site and the Card Index already read; approved scans add an
optional "img" field on a card (its best public image).
"""
import json
import re
import sys
from pathlib import Path
from datetime import datetime, timezone

try:
    from settings import PRICE_BAND_CUTOFFS
except ImportError:
    from pipeline.settings import PRICE_BAND_CUTOFFS

OUT = Path(__file__).resolve().parent.parent / "public" / "cards.json"
QUALITY_RANK = {"clean": 3, "slab": 2, "placeholder": 1}
# Postgres jsonb doesn't keep key order, so rarity counts come out in one fixed order.
RARITY_ORDER = ["Common", "Uncommon", "Rare", "Super Rare", "Alt Art /20", "Ultra Rare", "Starter", "Fixed", "Promo", "Unknown"]


def _rar(d):
    d = d or {}
    return {k: d[k] for k in sorted(d, key=lambda k: (RARITY_ORDER.index(k) if k in RARITY_ORDER else 99, k))}


def _s(v):
    return "" if v is None else v


def _num(v):
    f = float(v)
    return int(f) if f == int(f) else round(f, 2)


def price_rows(ranges):
    """price_ranges rows -> {card_id: [[printing, edition, grader, grade, low, high, sales, last_sold_date], ...]}
    Ordered: edition, printing as listed on the card, raw before graded, higher grades first."""
    out = {}
    for r in ranges:
        out.setdefault(r["card_id"], []).append(r)
    def key(r):
        try:
            g = -float(re.match(r"[\d.]+", r.get("grade") or "0").group(0))
        except (AttributeError, ValueError):
            g = 0
        return (r.get("edition") != "1st Edition", r.get("printing") or "", r.get("grader") != "Raw",
                r.get("grader") or "", g)
    return {cid: [[r.get("printing") or "", r.get("edition") or "", r.get("grader") or "Raw", r.get("grade") or "",
                   _num(r["low"]), _num(r["high"]), r["sales_count"], day(r.get("last_sold_at"))]
                  for r in sorted(rows, key=key)] for cid, rows in out.items()}


def band_labels(cuts=PRICE_BAND_CUTOFFS):
    """Free price band names, cheapest first: Under $10, $10–50, ..., $200+."""
    m = lambda v: f"${v:,}"
    return ([f"Under {m(cuts[0])}"] + [f"{m(a)}–{a2}" for a, a2 in zip(cuts, [f"{b:,}" for b in cuts[1:]])]
            + [f"{m(cuts[-1])}+"])


def price_band(rows, cuts=PRICE_BAND_CUTOFFS):
    """Index into band_labels() for a card's highest recorded sale, or None with no sales."""
    if not rows:
        return None
    top = max(max(r[4], r[5]) for r in rows)
    return sum(1 for c in cuts if top >= c)


def _round_sig(v, up):
    """Round to 2 significant figures (whole dollars under $10), down for a low end, up for a high end."""
    import math
    if v <= 0:
        return 0
    step = 1 if v < 10 else 10 ** (int(math.floor(math.log10(v))) - 1)
    return int((math.ceil if up else math.floor)(v / step) * step) or 1


SITE_TZ = "America/New_York"   # David, Dec 7 2026: sale dates show as Eastern days, like the live price table


def day(ts):
    """'YYYY-MM-DD' of a sale timestamp in Eastern time, so a 10pm ET sale isn't shown as the next day. '' if none."""
    t = str(ts or "")
    if len(t) <= 10:
        return t
    try:
        from zoneinfo import ZoneInfo
        x = datetime.fromisoformat(t.replace("Z", "+00:00").replace(" ", "T"))
        if x.tzinfo is None:        # no zone given: keep the date as written
            return t[:10]
        return x.astimezone(ZoneInfo(SITE_TZ)).date().isoformat()
    except (ValueError, KeyError, ImportError):
        return t[:10]


def _valid_sales(sales):
    """Approved sales with a price and a known printing and edition (the free-price rules)."""
    return [x for x in sales if x.get("status") == "approved" and float(x.get("price") or 0) > 0
            and (x.get("printing") or "") != "?" and (x.get("edition") or "") != "?"]


def _is_raw(x):
    return (x.get("grader") or "Raw") == "Raw"


def grade_label(x):
    """'Raw' or 'PSA 10' for a sale."""
    return "Raw" if _is_raw(x) else f"{x.get('grader')} {x.get('grade') or ''}".strip()


def _ver(x):
    # Edition kept as stored: "" means the card has only one edition (promos, tins), not "Unlimited" (fix 2026-11-29).
    return ((x.get("printing") or "Normal"), (x.get("edition") or ""))


def _typical(pool):
    """[low, high] of a typical copy of the pool's most common version, and that version. PLACEHOLDER rules for David:
    the version is normal Unlimited when it has sales, else the version with the most sales; with 4+ sales the middle
    half (25th-75th percentile); rounded to 2 significant figures."""
    counts = {}
    for x in pool:
        counts[_ver(x)] = counts.get(_ver(x), 0) + 1
    pick = next((v for v in (("Normal", "Unlimited"), ("Normal", "")) if v in counts), None) or max(counts, key=lambda v: (counts[v], v == ("Normal", "1st Edition")))
    ps = sorted(float(x["price"]) for x in pool if _ver(x) == pick)
    if len(ps) >= 4:
        lo, hi = ps[(len(ps) - 1) // 4], ps[-1 - (len(ps) - 1) // 4]
    else:
        lo, hi = ps[0], ps[-1]
    if lo == hi:                       # one price: show "about $X" rounded to the nearest 2 figures
        v = round(lo) if lo < 10 else int(round(lo, -(len(str(int(lo))) - 2)))
        return [v, v], pick
    a, b = _round_sig(lo, False), _round_sig(hi, True)
    return [a, max(a, b)], pick


def price_range(sales):
    """Free RAW price range for one card: [low, high] of a typical raw copy of its most common version, rounded so exact
    comps stay members-only, plus "raw" and the version it describes. None when the card has no raw sales.
    Raw and graded never mix (David, Dec 6 2026): a card with only slab sales gets no raw range; its graded value is
    graded_headline()."""
    pool = [x for x in _valid_sales(sales) if _is_raw(x)]
    if not pool:
        return None
    rng, pick = _typical(pool)
    return rng, "raw", pick


HEADLINE_GRADER = "PSA"   # David, Dec 6 2026: PSA sets the graded headline; BGS/CGC/others show in the grade table only


def _grade_num(x):
    try:
        return float(re.match(r"[\d.]+", x.get("grade") or "").group(0))
    except (AttributeError, ValueError):
        return None


def graded_headline(sales):
    """Free graded headline (David, Dec 6 2026): PSA 10 when the card has PSA 10 sales, else its highest PSA grade with
    sales; BGS, CGC and the rest never set it (they're in the grade table). Same typical-range rules as the raw price.
    -> ([low, high], "PSA 10", version) or None when the card has no PSA sales."""
    pool = [x for x in _valid_sales(sales) if (x.get("grader") or "") == HEADLINE_GRADER and _grade_num(x) is not None]
    if not pool:
        return None
    top = max(_grade_num(x) for x in pool)
    pool = [x for x in pool if _grade_num(x) == top]
    rng, pick = _typical(pool)
    return rng, grade_label(pool[0]), pick


def range_basis(sales, kind, pick):
    """Basis behind a free value (plan v2 A08): (number of sales, newest sale date 'YYYY-MM-DD'). kind is "raw" or a
    grade label like "PSA 10"."""
    ok = [x for x in _valid_sales(sales) if grade_label(x) == ("Raw" if kind == "raw" else kind) and _ver(x) == tuple(pick)]
    dates = sorted(day(x.get("sold_at")) for x in ok if x.get("sold_at"))
    return len(ok), (dates[-1] if dates else "")


def dedupe_sales(sales):
    """A04 in the export too (Week 1 trust stops, Dec 1): one eBay item counts once, oldest row wins, the same rule as
    the public.sales_for_prices view. Without it a sale recorded by two paths showed as "from 2 sales"."""
    try:
        from prices import sale_key
    except ImportError:
        from pipeline.prices import sale_key
    seen, out = set(), []
    for x in sorted(sales, key=lambda x: x.get("id") or 0):
        k = sale_key(x.get("external_id")) or f"id:{x.get('id')}"
        if k in seen:
            continue
        seen.add(k)
        out.append(x)
    return out


def price_stats(sales):
    """The one "cards with a recorded sale" count (David, Dec 1): counted sales of a known printing and edition, and the
    cards they are on. SQL twin: public.price_stats() in db/074_trust_stops.sql (homepage LIVE box). The same cards get
    a price band ("pb"), so the price guide, homepage and lists all show this number."""
    ok = [x for x in sales if x.get("card_id") and x.get("status") == "approved" and float(x.get("price") or 0) > 0
          and (x.get("printing") or "") != "?" and (x.get("edition") or "") != "?"]
    return {"sales": len(ok), "cards": len({x["card_id"] for x in ok})}


def version_label(sale):
    """'1st Edition · Full foil · PSA 10' for a sale (blank parts left out)."""
    gr = sale.get("grader") or "Raw"
    parts = [sale.get("edition") or "", sale.get("printing") or "",
             "Raw" if gr == "Raw" else f"{gr} {sale.get('grade') or ''}".strip()]
    return " · ".join(p for p in parts if p and p != "?")


def best_sales(sales):
    """{card_id: its highest approved sale row} (any version, eBay or private, all time)."""
    best = {}
    for x in sales:
        cid, price = x.get("card_id"), float(x.get("price") or 0)
        if not cid or price <= 0 or x.get("status") != "approved":
            continue
        if (x.get("printing") or "") == "?" or (x.get("edition") or "") == "?":
            continue
        k = (price, x.get("sold_at") or "", x.get("id") or 0)
        if cid not in best or k > best[cid][0]:
            best[cid] = (k, x)
    return {cid: v[1] for cid, v in best.items()}


def top_sales(sales, cuts=PRICE_BAND_CUTOFFS):
    """Highest approved sale per card -> {card_id: [rank, band, version, sold_date]}.
    rank 1 = the most expensive top sale on the site. Only the order and the band go public here;
    exact prices are added just for cards on a most-valuable page (see reveal_top_prices)."""
    best = {cid: ((float(x["price"]), x.get("sold_at") or "", x.get("id") or 0), x) for cid, x in best_sales(sales).items()}
    order = sorted(best, key=lambda cid: (-best[cid][0][0], cid))
    return {cid: [i + 1, sum(1 for c in cuts if best[cid][0][0] >= c), version_label(best[cid][1]),
                  day(best[cid][1].get("sold_at"))] for i, cid in enumerate(order)}


def split_top_sales(sales, cuts=PRICE_BAND_CUTOFFS):
    """Highest approved RAW sale and highest GRADED sale per card, ranked separately (David, Dec 6 2026: raw and graded
    never mix) -> {"r": {card_id: [rank, band, version, sold_date]}, "g": {...}}. Same shape as top_sales; feeds the
    homepage "Highest verified sale: raw / graded" sorts. "top" (any version) stays for the most-valuable pages."""
    out = {}
    for kind, keep in (("r", _is_raw), ("g", lambda x: not _is_raw(x))):
        out[kind] = top_sales([x for x in sales if keep(x)], cuts)
    return out


SALE_PHOTOS = OUT.parent / "img" / "sales"   # listing photos of top sales (the slab itself), served by jonin.cards


def ebay_big(url):
    """Largest copy eBay offers of a listing photo (both URL styles eBay uses)."""
    url = re.sub(r"/s-l\d+\.", "/s-l1600.", url or "")
    return re.sub(r"\$_\d+\.(JPG|jpg|PNG|png)", r"$_57.\1", url)


def photo_name(x, c=None):
    """Search-friendly file name for a sale photo, e.g. susanoo-sasuke-n-1537-psa-10-130.jpg (Google Images reads it)."""
    gr = x.get("grader") or "Raw"
    words = [c["name"], c["n"]] if c else []
    words += ["raw"] if gr == "Raw" else [gr, x.get("grade") or ""]
    stem = re.sub(r"[^a-z0-9]+", "-", " ".join(words).lower().replace("'", "")).strip("-")
    return f"{stem}-{int(x['id'])}.jpg" if stem else f"{int(x['id'])}.jpg"


# A11 #2 (David, 2026-11-29): a copied eBay sale photo comes down once the listing is gone from eBay.
# PLACEHOLDER: 90 days after the sale, about how long eBay keeps a finished listing visible. The sold price stays.
SALE_PHOTO_DAYS = 90
RAW_PHOTOS = Path(__file__).resolve().parent / "sale_photos_raw"
TILES = Path(__file__).resolve().parent / "slab_tiles.json"


def photo_in_window(x, now=None):
    # David, 2026-12-11: private-sale photos are ours (not eBay's), so they never expire.
    if (x.get("source") or "").lower() == "private":
        return True
    d = str(x.get("sold_at") or "")[:10]
    if not d:
        return False
    now = now or datetime.now(timezone.utc)
    try:
        sold = datetime.strptime(d, "%Y-%m-%d").replace(tzinfo=timezone.utc)
    except ValueError:
        return False
    return (now - sold).days <= SALE_PHOTO_DAYS


def photo_sale_id(name):
    """Sale id from a saved photo name ('deidara-n-1281-raw-618.jpg' or '618.jpg'), or None."""
    m = re.search(r"(?:^|-)(\d+)\.jpg$", name)
    return int(m.group(1)) if m else None


def prune_sale_photos(sales, now=None, dirs=None, tiles=None):
    """Delete copied sale photos (site copy, raw original, tile note) for sales that are past the window,
    no longer approved, or no longer have an eBay photo. Returns the number of files removed."""
    keep = {int(x["id"]) for x in sales if x.get("id") and (x.get("image_url") or "").startswith("https://")
            and photo_in_window(x, now)}
    removed, gone = 0, set()
    for d in (dirs or (SALE_PHOTOS, RAW_PHOTOS)):
        if not d.is_dir():
            continue
        for f in d.iterdir():
            sid = photo_sale_id(f.name)
            if f.suffix == ".jpg" and sid is not None and sid not in keep:
                f.unlink()
                gone.add(f.name)
                removed += 1
    tp = tiles or TILES
    if gone and tp.is_file():
        t = json.loads(tp.read_text())
        t2 = {k: v for k, v in t.items() if k not in gone}
        if t2 != t:
            tp.write_text(json.dumps(t2, indent=1, sort_keys=True) + "\n")
    return removed


def sale_photo(x, fetch=None, c=None):
    """The sale's own listing photo (usually the slab), copied onto the site once as img/sales/<name>-<sale id>.jpg.
    eBay photos disappear after a while, so we keep our own copy. Returns the site URL, or "" without one."""
    sid, src = x.get("id"), x.get("image_url") or ""
    if not sid or not src.startswith("https://") or not photo_in_window(x):
        return ""
    name = photo_name(x, c)
    dest = SALE_PHOTOS / name
    old = SALE_PHOTOS / f"{int(sid)}.jpg"          # first version saved photos by sale id only
    if not dest.is_file() and old.is_file() and old != dest:
        old.rename(dest)
    if not dest.is_file():
        try:
            (fetch or _fetch_photo)(ebay_big(src), dest)
        except Exception as err:
            print("sale photo failed for sale", sid, err)
            return ""
    return f"{SITE}/img/sales/{name}"


def recent_sales(sales, card_id, skip_id, n):
    """A card's newest approved sales other than its top sale: [[price, version, date, url, source], ...]."""
    xs = [x for x in sales if x.get("card_id") == card_id and x.get("status") == "approved" and x.get("id") != skip_id
          and float(x.get("price") or 0) > 0 and (x.get("printing") or "") != "?" and (x.get("edition") or "") != "?"]
    xs.sort(key=lambda x: (x.get("sold_at") or "", x.get("id") or 0), reverse=True)
    out = []
    for x in xs[:n]:
        url = x.get("url") or ""
        out.append([_num(x["price"]), version_label(x), day(x.get("sold_at")),
                    url if url.startswith("https://") else "", x.get("source") or ""])
    return out


def _fetch_photo(url, dest, max_side=1000):
    import io
    import requests
    from PIL import Image
    r = requests.get(url, timeout=60)
    r.raise_for_status()
    im = Image.open(io.BytesIO(r.content)).convert("RGB")
    im.thumbnail((max_side, max_side))
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(".part")
    im.save(tmp, "JPEG", quality=84, optimize=True, progressive=True)
    tmp.rename(dest)


def reveal_top_prices(data, sales, fetch=None):
    """Most-valuable pages show the exact top sale (David's call, 2026-11-25). Only the cards that make a
    character's top list get [price, ebay_url] appended to "top"; every other card's prices stay Jonin Club only."""
    import build_pages as bp
    from settings import MOST_VALUABLE_CHARACTERS, MOST_VALUABLE_RECENT_SALES, MOST_VALUABLE_OVERALL_TOP, SET_PAGE_TOP
    best = best_sales(sales)
    shown = 0

    def reveal(c):
        nonlocal shown
        x = best.get(c["s"] + ":" + c["n"])
        if x and len(c["top"]) == 4:
            url = x.get("url") or ""
            c["top"] += [_num(x["price"]), url if url.startswith("https://") else "", x.get("source") or "",
                         sale_photo(x, fetch, c)]   # [7]: photo of the sold copy (the slab), shown instead of the card scan
            if MOST_VALUABLE_RECENT_SALES and "rs" not in c:
                rs = recent_sales(sales, c["s"] + ":" + c["n"], x.get("id"), MOST_VALUABLE_RECENT_SALES)
                if rs:
                    c["rs"] = rs                     # other recent sales, shown under the card on its list
            shown += 1

    for ch in bp.load_chars():
        if MOST_VALUABLE_CHARACTERS != "all" and ch["slug"] not in MOST_VALUABLE_CHARACTERS:
            continue
        cs = bp.char_cards(ch, data["cards"])
        if not bp.mv_live(cs):
            continue   # list isn't live yet, so its top prices stay Jonin Club
        for c in bp.most_valuable(cs):
            reveal(c)
    # The all-characters ranking at the top of /most-valuable/ ("most expensive Naruto CCG cards", Dec 2) is a
    # most-valuable page too, so the overall top N show their exact top sale as well.
    for c in data["cards"]:
        if c.get("top") and c["top"][0] <= MOST_VALUABLE_OVERALL_TOP:
            reveal(c)
    # Set pages (David, Dec 7 2026): each set's Most valuable row shows its top SET_PAGE_TOP cards' exact top sale too.
    # Price, link and source only: no slab photo download or recent sales, which only the most-valuable pages show.
    by_set = {}
    for c in data["cards"]:
        if c.get("top"):
            by_set.setdefault(c["s"], []).append(c)
    for cs in by_set.values():
        for c in sorted(cs, key=lambda c: c["top"][0])[:SET_PAGE_TOP]:
            x = best.get(c["s"] + ":" + c["n"])
            if x and len(c["top"]) == 4:
                url = x.get("url") or ""
                c["top"] += [_num(x["price"]), url if url.startswith("https://") else "", x.get("source") or "", ""]
                shown += 1
    return shown


def top100_lists(sales, n=None):
    """/top-100/ (David, Dec 2 2026): {"g": [...], "r": [...]}, each card's highest approved graded sale and highest raw
    sale, most expensive first, top n of each. One spot per card per list. Same sale rules as best_sales."""
    from settings import TOP100_N
    n = n or TOP100_N
    best = {"g": {}, "r": {}}
    for x in sales:
        cid, price = x.get("card_id"), float(x.get("price") or 0)
        if not cid or price <= 0 or x.get("status") != "approved":
            continue
        if (x.get("printing") or "") == "?" or (x.get("edition") or "") == "?":
            continue
        kind = "r" if (x.get("grader") or "Raw") == "Raw" else "g"
        k = (price, x.get("sold_at") or "", x.get("id") or 0)
        if cid not in best[kind] or k > best[kind][cid][0]:
            best[kind][cid] = (k, x)
    return {kind: [v[1] for v in sorted(b.values(), key=lambda v: (-v[0][0], v[1]["card_id"]))[:n]] for kind, b in best.items()}


def is_promo_printing(p):
    """A promo printing of a card: its name starts with "Promo" (Kiba N-US-010 "Promo") or it is a prize card
    ("1st Place prize"). David, Dec 13 2026: these count as promos when browsing, even on regular set cards.
    "Platinum" (silver-lettering reprints) counts as a promo too (David, Dec 15 2026), and so do the full art foils of
    Tournament Pack 4 ("Full Art": Tenten, Utakata; Jan 1 2027)."""
    p = (p or "").strip().lower()
    return p.startswith("promo") or p.startswith("platinum") or p.startswith("full art") or "prize" in p


def printing_scans(scans, url_for=lambda p: p):
    """{(card_id, printing): [(edition, url, rank), ...]} from the public scans, best first (Top 100 photos, Dec 6 2026)."""
    out = {}
    for sc in scans:
        u = sc.get("image_url") or ""
        if not sc.get("public") or not u or not sc.get("printing"):
            continue
        u = url_for(u[len("storage:scans/"):]) if u.startswith("storage:scans/") else u
        rank = (QUALITY_RANK.get(sc.get("quality") or "", 0), sc.get("id", 0))
        out.setdefault((sc["card_id"], sc["printing"]), []).append((sc.get("edition") or "", u, rank))
    for v in out.values():
        v.sort(key=lambda t: t[2], reverse=True)
    return out


def printing_scan(pscans, sale):
    """The scan of the exact printing that sold (David, Dec 6 2026: the raw list shows the foil, not the base card).
    Same edition first, then a scan with no edition set, then any edition of that printing; "" when there's none."""
    rows = pscans.get((sale.get("card_id"), sale.get("printing") or ""), ())
    ed = sale.get("edition") or ""
    for want in (lambda r: ed and r[0] == ed, lambda r: r[0] in ("", "?"), lambda r: True):
        for r in rows:
            if want(r) and r[1].startswith("https://"):
                return r[1]
    return ""


def attach_top100(data, sales, fetch=None, pscans=None):
    """Adds "t100": {"g"|"r": [rank, price, version, date, url, source, photo, printing scan]} to the cards on /top-100/.
    Graded rows get the sold copy's photo (the slab) when we still have it; every row also gets the scan of the printing
    that sold (the foil), used on the raw list and when a graded row has no slab photo."""
    cards = {c["s"] + ":" + c["n"]: c for c in data["cards"]}
    pscans = pscans or {}
    shown = 0
    for kind, rows in top100_lists(sales).items():
        for i, x in enumerate(rows):
            c = cards.get(x["card_id"])
            if not c:
                continue
            url = x.get("url") or ""
            c.setdefault("t100", {})[kind] = [i + 1, _num(x["price"]), version_label(x), day(x.get("sold_at")),
                                             url if url.startswith("https://") else "", x.get("source") or "",
                                             sale_photo(x, fetch, c) if kind == "g" else "", printing_scan(pscans, x)]
            shown += 1
    return shown


ARTICLE_SALES = Path(__file__).resolve().parent / "article_sales.json"
CARD_SALES = Path(__file__).resolve().parent / "card_recent_sales.json"
CARD_PAGE_SALES = 5   # PLACEHOLDER (David, 2026-11-27): recent sales built into every card page, so Google sees them


CARD_HISTORY = Path(__file__).resolve().parent / "card_price_history.json"
HISTORY_MIN_SALES = 3     # PLACEHOLDER (David, 2026-11-27): a card needs 3+ sales of one version to get a chart
HISTORY_MAX_SALES = 60    # newest sales kept per chart


HISTORY_MAX_LINES = 3      # PLACEHOLDER (David, Dec 6 2026): charts per card page (raw first, then the grades with the most sales)


def _hist_order(lab):
    """Raw first, then PSA, BGS, CGC, others; higher grades first within a grader."""
    if lab == "Raw":
        return (0, 0)
    g, _, n = lab.partition(" ")
    try:
        num = -float(n)
    except ValueError:
        num = 0
    return (1 + (["PSA", "BGS", "CGC", "SGC", "TAG"].index(g) if g in ("PSA", "BGS", "CGC", "SGC", "TAG") else 9), num)


def card_history(sales, min_sales=HISTORY_MIN_SALES, keep=HISTORY_MAX_SALES, max_lines=HISTORY_MAX_LINES):
    """Price history for the card pages, raw and graded kept apart (David, Dec 6 2026): one line for raw and one per
    grade (PSA 10, PSA 9...), each the most-sold version (edition + foil) of that grade, with 3+ sales.
    {card_id: {"l": [{"v": "Unlimited · Normal · Raw", "g": "Raw", "s": [["2026-09-14", 12.5], ...]}, ...]}}
    Lines are ordered raw first, then by grader and grade; if more than max_lines qualify, raw stays and the grades with
    the most sales fill the rest."""
    by = {}
    for x in sales:
        cid = x.get("card_id")
        if not cid or x.get("status") != "approved" or float(x.get("price") or 0) <= 0 or not x.get("sold_at"):
            continue
        if (x.get("printing") or "") == "?" or (x.get("edition") or "") == "?":
            continue
        key = (x.get("printing") or "", x.get("edition") or "", x.get("grader") or "Raw", x.get("grade") or "")
        by.setdefault(cid, {}).setdefault(grade_label(x), {}).setdefault(key, []).append(x)
    out = {}
    for cid, grades in by.items():
        lines = []
        for lab, vers in grades.items():
            key, xs = max(vers.items(), key=lambda kv: (len(kv[1]), max(s["sold_at"] for s in kv[1])))
            if len(xs) >= min_sales:
                lines.append((lab, xs))
        if not lines:
            continue
        raw = [l for l in lines if l[0] == "Raw"]
        rest = sorted([l for l in lines if l[0] != "Raw"], key=lambda l: -len(l[1]))[:max_lines - len(raw)]
        lines = sorted(raw + rest, key=lambda l: _hist_order(l[0]))
        out[cid] = {"l": [{"v": version_label(xs[0]), "g": lab,
                           "s": [[day(s["sold_at"]), _num(s["price"])] for s in sorted(xs, key=lambda s: s["sold_at"])[-keep:]]}
                          for lab, xs in lines]}
    return out


def write_card_history(sales, min_sales=HISTORY_MIN_SALES, keep=HISTORY_MAX_SALES):
    out = card_history(sales, min_sales, keep)
    text = json.dumps(out, separators=(",", ":"), sort_keys=True) + "\n"
    if not CARD_HISTORY.exists() or CARD_HISTORY.read_text() != text:
        CARD_HISTORY.write_text(text)
    return len(out)


LISTS_RECENT = Path(__file__).resolve().parent / "lists_recent_sales.json"


def recent_big_sales(sales, today=None, days=None, n=None):
    """/lists/ "Biggest sales, last N days": each card's highest approved sale sold in the window, biggest first.
    Read from every sale (not card_recent_sales.json, which keeps only each card's newest 5 and so can miss a big one).
    {"from": date, "to": date, "sales": [[card_id, price, version, date, url, source], ...]}"""
    import datetime
    from settings import LISTS_RECENT_DAYS, LISTS_PREVIEW_N
    days, n = days or LISTS_RECENT_DAYS, n or LISTS_PREVIEW_N
    today = today or datetime.date.today()
    since = (today - datetime.timedelta(days=days)).isoformat()
    best = best_sales([x for x in sales if since <= (x.get("sold_at") or "")[:10] <= today.isoformat()])
    rows = sorted(best.values(), key=lambda x: (-float(x["price"]), x.get("sold_at") or "", x.get("id") or 0))[:n]
    out = []
    for x in rows:
        url = x.get("url") or ""
        out.append([x["card_id"], _num(x["price"]), version_label(x), day(x.get("sold_at")),
                    url if url.startswith("https://") else "", x.get("source") or ""])
    return {"from": since, "to": today.isoformat(), "sales": out}


def write_recent_big_sales(sales, approved=()):
    """Also stores "sale_cards", the one count of cards with a recorded sale (Week 1 trust stops, David Dec 1):
    price_stats() of the counted sales, the same rule as the homepage's cards_tracked() since db/074 and the price
    guide. `approved` is kept for callers; asking-price sales no longer count."""
    out = recent_big_sales(sales)
    out["sale_cards"] = price_stats(sales)["cards"]
    text = json.dumps(out, separators=(",", ":"), ensure_ascii=False) + "\n"
    if not LISTS_RECENT.exists() or LISTS_RECENT.read_text(encoding="utf-8") != text:
        LISTS_RECENT.write_text(text, encoding="utf-8")


COVERAGE = Path(__file__).resolve().parent / "sales_coverage.json"


def sales_coverage(sales, total_cards, pending=0):
    """What the price data covers, for the "What the data covers" box on /help/ (content pass, Dec 1): the counted
    sales (same filter as price_stats), the cards they are on, sales per source, raw vs graded, the first and latest
    sale date, and how many sales are still waiting for review. Counts only; no prices or links."""
    ok = [x for x in sales if x.get("card_id") and x.get("status") == "approved" and float(x.get("price") or 0) > 0
          and (x.get("printing") or "") != "?" and (x.get("edition") or "") != "?"]
    src = {}
    for x in ok:
        k = x.get("source") or "Other"
        src[k] = src.get(k, 0) + 1
    dates = sorted(day(x.get("sold_at")) for x in ok if x.get("sold_at"))
    graded = sum(1 for x in ok if (x.get("grader") or "Raw") not in ("Raw", ""))
    return {"sales": len(ok), "cards": len({x["card_id"] for x in ok}), "total_cards": total_cards,
            "sources": dict(sorted(src.items(), key=lambda kv: -kv[1])), "graded": graded, "raw": len(ok) - graded,
            "first": dates[0] if dates else None, "last": dates[-1] if dates else None, "pending": pending}


def write_coverage(sales, total_cards, pending=0):
    text = json.dumps(sales_coverage(sales, total_cards, pending), indent=1) + "\n"
    if not COVERAGE.exists() or COVERAGE.read_text(encoding="utf-8") != text:
        COVERAGE.write_text(text, encoding="utf-8")


def write_card_sales(sales, n=CARD_PAGE_SALES):
    """{card_id: [[price, version, date, url, source], ...]} newest first, for the static card pages.
    Kept out of cards.json so the homepage download stays small."""
    ids = sorted({x.get("card_id") for x in sales if x.get("card_id")})
    out = {}
    for cid in ids:
        rs = recent_sales(sales, cid, None, n)
        if rs:
            out[cid] = rs
    text = json.dumps(out, separators=(",", ":"), sort_keys=True) + "\n"
    if not CARD_SALES.exists() or CARD_SALES.read_text() != text:
        CARD_SALES.write_text(text)
    return len(out)
GRADE_RANGES = Path(__file__).resolve().parent / "card_grade_ranges.json"


def _round_rough(v, up):
    """Rough rounding for the free per-grade bands: 2 figures in steps of 5 ($1,800 -> $1,500 low / $2,000 high)."""
    import math
    if v <= 0:
        return 0
    if v < 10:
        return int(math.ceil(v) if up else math.floor(v)) or 1
    step = 5 * 10 ** (int(math.floor(math.log10(v))) - 1)
    return int((math.ceil if up else math.floor)(v / step) * step) or step


def grade_ranges(sales):
    """Free rough sold band per edition and grade: {card_id: {"1st Edition": {"PSA 9": [lo, hi, n]}}}.
    David 2026-11-30 (after the Muse buyer audit), split by edition on 2026-12-01 (card page redesign: 1st Edition and
    Unlimited sell separately, so their prices are never pooled). Cards with one edition (or none recorded) use the
    key "" when the sale names no edition. Sales whose edition is unknown ("?") are left out.
    Shown on the card page's grade table and For sale now tiles; exact prices and every sale stay Jonin Club.
    PLACEHOLDER rules for David: foils pooled within an edition; all approved sales, no time window;
    4+ sales use the middle half (25th-75th percentile); rounded in steps of 5 at the 2nd figure."""
    by = {}
    for x in sales:
        cid, price = x.get("card_id"), float(x.get("price") or 0)
        if not cid or price <= 0 or x.get("status") != "approved":
            continue
        ed = x.get("edition") or ""
        if ed == "?":
            continue
        gr = x.get("grader") or "Raw"
        lab = "Raw" if gr == "Raw" else f"{gr} {x.get('grade') or ''}".strip()
        by.setdefault(cid, {}).setdefault(ed, {}).setdefault(lab, []).append(price)
    out = {}
    for cid, eds in by.items():
        for ed, gs in eds.items():
            for lab, ps in gs.items():
                ps = sorted(ps)
                if len(ps) >= 4:
                    lo, hi = ps[(len(ps) - 1) // 4], ps[-1 - (len(ps) - 1) // 4]
                else:
                    lo, hi = ps[0], ps[-1]
                a, b = _round_rough(lo, False), _round_rough(hi, True)
                if lo == hi:
                    a = b = _round_rough(lo, False) if lo - _round_rough(lo, False) <= _round_rough(lo, True) - lo else _round_rough(lo, True)
                out.setdefault(cid, {}).setdefault(ed, {})[lab] = [a, max(a, b), len(ps)]
    return out


def write_grade_ranges(sales):
    out = grade_ranges(sales)
    text = json.dumps(out, separators=(",", ":"), sort_keys=True) + "\n"
    if not GRADE_RANGES.exists() or GRADE_RANGES.read_text() != text:
        GRADE_RANGES.write_text(text)
    return len(out)


CARD_RECORDS = Path(__file__).resolve().parent / "card_records.json"


def card_records(sales):
    """Top sale per card and printing, for "About this card" (David, Dec 22 2026):
    {card_id: {"n": sales counted, "v": {printing: [price, edition, "Raw" or "PSA 10", date]}}}. Same sale rules as best_sales."""
    out, best = {}, {}
    for x in sales:
        cid, price = x.get("card_id"), float(x.get("price") or 0)
        pr = x.get("printing") or "Normal"
        if not cid or price <= 0 or x.get("status") != "approved" or pr == "?" or (x.get("edition") or "") == "?":
            continue
        r = out.setdefault(cid, {"n": 0, "v": {}})
        r["n"] += 1
        k = (price, x.get("sold_at") or "", x.get("id") or 0)
        if (cid, pr) not in best or k > best[(cid, pr)]:
            best[(cid, pr)] = k
            r["v"][pr] = [_num(x["price"]), x.get("edition") or "", grade_label(x), day(x.get("sold_at"))]
    return out


def write_card_records(sales):
    out = card_records(sales)
    text = json.dumps(out, separators=(",", ":"), sort_keys=True) + "\n"
    if not CARD_RECORDS.exists() or CARD_RECORDS.read_text() != text:
        CARD_RECORDS.write_text(text)
    return len(out)


VOTES = Path(__file__).resolve().parent / "votes.json"


def vote_tallies(rows):
    """{character: {voters, cards: [[card_id, votes], ...]}} plus "_all" across characters. Counts only, no user ids."""
    out, people = {}, {}
    for r in rows:
        ch, cid, uid = r.get("character"), r.get("card_id"), r.get("user_id")
        if not ch or not cid:
            continue
        for k in (ch, "_all"):
            t = out.setdefault(k, {})
            t[cid] = t.get(cid, 0) + 1
            people.setdefault(k, set()).add(uid)
    return {k: {"voters": len(people[k]), "cards": sorted(([c, n] for c, n in t.items()), key=lambda x: (-x[1], x[0]))}
            for k, t in sorted(out.items())}


def write_votes(rows):
    text = json.dumps(vote_tallies(rows), separators=(",", ":"), sort_keys=True) + "\n"
    if not VOTES.exists() or VOTES.read_text() != text:
        VOTES.write_text(text)


def article_sale_ids():
    """Sale IDs that articles use ({{sale 123}} in pipeline/articles/*.md). Only these sales are written out."""
    import re
    ids = set()
    for f in (Path(__file__).resolve().parent / "articles").glob("*.md"):
        for grp in re.findall(r"\{\{sales?\s+([^}]+)\}\}", f.read_text(encoding="utf-8")):
            ids.update(int(x) for x in re.findall(r"\d+", grp))
    return ids


def article_sales(sales, ids):
    """{sale id: {c, p, d, v, src, url}} for the sales articles show (approved only)."""
    out = {}
    for x in sales:
        if x.get("id") in ids and x.get("status") == "approved" and x.get("card_id"):
            url = x.get("url") or ""
            out[str(x["id"])] = {"c": x["card_id"], "p": _num(x["price"]), "d": day(x.get("sold_at")),
                                 "v": version_label(x), "src": x.get("source") or "",
                                 "url": url if url.startswith("https://") else ""}
    return dict(sorted(out.items(), key=lambda kv: int(kv[0])))


def write_article_sales(sales):
    text = json.dumps(article_sales(sales, article_sale_ids()), indent=1, sort_keys=False) + "\n"
    if not ARTICLE_SALES.exists() or ARTICLE_SALES.read_text() != text:
        ARTICLE_SALES.write_text(text)


# Approved card details (card_attrs, read off the scans and approved by David) -> short cards.json keys.
ATTR_KEYS = {"element": "el", "turn_cost": "tc", "hand_cost": "hc", "village": "vil"}


def attr_map(rows):
    """{card_id: {"el": "Fire", "tc": 3, ...}} from approved card_attrs rows. Costs become numbers."""
    out = {}
    for r in rows:
        if r.get("status") != "approved" or r.get("value") in (None, "", "None") or r.get("field") not in ATTR_KEYS:
            continue
        v = r["value"]
        if r["field"] in ("turn_cost", "hand_cost"):
            try:
                v = int(v)
            except ValueError:
                continue
        out.setdefault(r["card_id"], {})[ATTR_KEYS[r["field"]]] = v
    return out


PART_OUT = OUT.parent / "printing-art.json"


def printing_art(scans, url_for=lambda p: p, thumb=lambda u: None):
    """Photos of each card's other printings (David, Dec 17 2026): {"cards": {card_id: {printing: {"i": url, "t": thumb}}}}.
    The card's main image (cards.json "img") is left out. home.js uses it so collections, profiles and showcases show the
    printing a member actually has (a Diamond foil shows the Diamond foil photo); profile_cards.py uses it for share images."""
    main = {}
    for sc in scans:
        if not sc.get("public"):
            continue
        rank = (QUALITY_RANK.get(sc.get("quality") or "", 0), sc.get("printing") == "Normal", sc.get("id", 0))
        if sc["card_id"] not in main or rank > main[sc["card_id"]][0]:
            main[sc["card_id"]] = (rank, sc.get("printing") or "")
    out = {}
    for (cid, pr), rows in sorted(printing_scans(scans, url_for).items()):
        if not pr or pr == main.get(cid, (0, None))[1]:
            continue
        u = next((r[1] for r in rows if r[1].startswith("https://")), "")
        if not u:
            continue
        e = {"i": u}
        t = thumb(u)
        if t:
            e["t"] = t
        out.setdefault(cid, {})[pr] = e
    return {"cards": out}


def build(sets, cards, scans=(), url_for=lambda p: p, products=(), version=None, ranges=(), sales=(), attrs=(), deck_cards=()):
    """Pure transform: Supabase rows -> the cards.json object (same key order as before).
    A card with recorded sales gets "pb": its free price band (see price_band); exact prices are Jonin Club only.
    "top": [rank, band, version, date] of its highest sale, for the most-valuable pages (see top_sales)."""
    best = {}
    for sc in scans:
        if not sc.get("public"):
            continue
        rank = (QUALITY_RANK.get(sc.get("quality") or "", 0), sc.get("printing") == "Normal", sc.get("id", 0))
        if sc["card_id"] not in best or rank > best[sc["card_id"]][0]:
            best[sc["card_id"]] = (rank, sc)
    out_sets = []
    for s in sorted(sets, key=lambda s: (s.get("sort") is None, s.get("sort"))):
        o = {"id": s["id"], "name": s["name"], "code": _s(s.get("code")), "rel": _s(s.get("released")),
             "foils": s.get("foils") or [], "first": _s(s.get("first_edition")), "unl": _s(s.get("unlimited")),
             "notes": _s(s.get("notes")), "count": s.get("card_count") or 0, "rar": _rar(s.get("rarity_counts")),
             "kind": s["kind"]}
        if s.get("source"):
            o["src"] = s["source"]
        if s.get("editions_note"):
            o["ednote"] = s["editions_note"]     # e.g. "1st Edition · Unlimited only from tins" (David, 2026-12-05)
        if s.get("symbol_url"):
            o["symbol"] = s["symbol_url"]
        if s.get("stamp_position"):   # where the 1st Edition stamp sits (Bottom / Top left), for the F09 guide
            o["stamp"] = s["stamp_position"]
        out_sets.append(o)
    pnames = {p["id"]: p["name"] for p in products}
    in_decks = {}                          # card id -> the deck products whose list has it (deck_cards, 2026-11-30)
    shown = {p["id"] for p in products if p.get("public", True) and p.get("slug")}
    for r in sorted(deck_cards, key=lambda r: r["product_id"]):
        if r.get("card_id") and r["product_id"] in shown and r["product_id"] not in in_decks.get(r["card_id"], []):
            in_decks.setdefault(r["card_id"], []).append(r["product_id"])
    px = price_rows(ranges)
    tops = top_sales(sales)
    split_tops = split_top_sales(sales)
    sales_by = {}
    for x in sales:
        sales_by.setdefault(x.get("card_id"), []).append(x)
    am = attr_map(attrs)
    pscans = printing_scans(scans, url_for)
    out_cards = []
    for c in sorted(cards, key=lambda c: (c.get("sort") is None, c.get("sort"), c["id"])):
        o = {"s": c["set_id"], "n": c["number"], "name": c["name"], "t": _s(c.get("type")),
             "r": _s(c.get("rarity")), "src": _s(c.get("rarity_code")),
             "v": c.get("printings") or [], "ed": c.get("editions") or [""]}
        if c.get("note"):
            o["note"] = c["note"]
        if c.get("starter_exclusive") and c.get("rarity") != "Starter":
            o["st"] = 1                      # starter-deck version of a booster rarity (Card Index shows "Starter <rarity>")
        if c.get("deck"):
            names = [pnames.get(d.strip(), d.strip()) for d in c["deck"].split(",") if d.strip()]
            o["deck"] = ", ".join(names)     # products it comes in (Supabase products table)
        if c["id"] in in_decks:
            o["dk"] = in_decks[c["id"]]      # card pages: "In decks" (links to the sealed pages)
        if c["id"] in best:
            u = best[c["id"]][1]["image_url"]
            o["img"] = url_for(u[len("storage:scans/"):]) if u.startswith("storage:scans/") else u
        promo_v = [p for p in o["v"] if is_promo_printing(p)]
        if promo_v and o["src"] != "P":
            o["pv"] = promo_v[0]            # promo printing of a set card: counts as a promo when browsing (Dec 13)
            pu = next((r[1] for p in promo_v for r in pscans.get((c["id"], p), ()) if r[1].startswith("https://")), "")
            if pu:
                o["pimg"] = pu              # its own art, shown on the tile in the Promo filter
        if c["id"] in px:
            raw_rows = [r for r in px[c["id"]] if r[2] == "Raw"]
            if raw_rows:
                o["pb"] = price_band(raw_rows)  # free RAW price band (Dec 6: slabs no longer set it)
            cs = sales_by.get(c["id"], ())
            pr = price_range(cs)
            if pr:
                o["pr"] = pr[0]                 # free rounded RAW range of a typical copy (card pages, Google)
                o["prv"] = " · ".join(pr[2])    # version it describes, e.g. "Normal · Unlimited" ("Normal · " = one edition)
                o["prn"], o["prd"] = range_basis(cs, pr[1], pr[2])   # basis: sales count, newest date
            gh = graded_headline(cs)
            if gh:
                o["gh"] = gh[0]                 # free graded headline range (PSA 10, else highest PSA grade), Dec 6
                o["ghg"] = gh[1]                # its grade, e.g. "PSA 10"
                o["ghv"] = " · ".join(gh[2])    # its version
                o["ghn"], o["ghd"] = range_basis(cs, gh[1], gh[2])
        if c["id"] in tops:
            o["top"] = tops[c["id"]]
        for k in ("r", "g"):
            if c["id"] in split_tops[k]:
                o["t" + k] = split_tops[k][c["id"]]   # "tr"/"tg": highest raw / graded sale rank (homepage sorts)
        if c["id"] in am:
            o.update(am[c["id"]])           # element / turn cost / hand cost / village (approved only)
        out_cards.append(o)
    out = {"sets": out_sets, "cards": out_cards, "bands": band_labels(), "stats": price_stats(sales)}
    if version is not None:
        out["version"] = version             # Supabase checklist_version; the Card Index compares it to warn when stale
    return out


def dumps(obj):
    return json.dumps(obj, ensure_ascii=True, separators=(",", ":"))


MIRROR = OUT.parent / "img" / "scans"   # filled by mirror_images.py
SITE = "https://jonin.cards"


def image_url(path):
    """A scan's address: the R2 copy (img.jonin.cards) once mirror_images.py has copied it (audit fix 2026-11-27),
    else a legacy copy on jonin.cards, else Supabase Storage."""
    import r2
    if path in r2.manifest()["scans"]:
        return r2.scan_url(path)
    if (MIRROR / path).is_file():
        return f"{SITE}/img/scans/{path}"
    import supa
    return supa.public_url("scans", path)


def main():
    import supa
    with supa.Run("export_cards") as run:
        import prices                          # A02: only sale prices that count (asking prices stay out)
        approved = supa.select("sales", {"select": "id,card_id,price,sold_at,status,printing,edition,grader,grade,url,source,image_url,price_basis,external_id",
                                         "status": "eq.approved"})
        sales = dedupe_sales([s for s in approved if prices.counts_as_sale_price(s)])   # A02 + A04 (Week 1 trust stops)
        decks = supa.select("deck_cards", {"select": "product_id,card_id,number,name,qty,section,sort,source"})
        scans = supa.select("scans", {"select": "*", "public": "eq.true"})
        data = build(supa.select("sets"), supa.select("cards"),
                     scans,
                     image_url,
                     supa.select("products"),
                     (supa.select("checklist_version") or [{}])[0].get("version"),
                     supa.select("price_ranges"),
                     sales,
                     supa.select("card_attrs", {"select": "card_id,field,value,status", "status": "eq.approved"}),
                     decks)
        revealed = reveal_top_prices(data, sales)
        top100 = attach_top100(data, sales, pscans=printing_scans(scans, image_url))
        try:                                   # printing photos for collections / profiles (Dec 17 2026)
            import thumbs
            ptext = json.dumps(printing_art(scans, image_url, thumbs.thumb_url), separators=(",", ":"), sort_keys=True)
            if not PART_OUT.exists() or PART_OUT.read_text() != ptext:
                PART_OUT.write_text(ptext)
        except Exception as ex:
            print("printing art skipped:", ex)
        write_article_sales(sales)
        write_card_sales(sales)
        write_recent_big_sales(sales, approved)
        write_card_history(sales)
        write_grade_ranges(sales)
        write_card_records(sales)
        try:                                   # /help/ "What the data covers" (counts only)
            pend = len(supa.select("sales", {"select": "id", "status": "eq.pending"}))
            write_coverage(sales, len(data["cards"]), pend)
        except Exception as ex:
            print("coverage skipped:", ex)
        run.stats["sale_photos_removed"] = prune_sale_photos(sales)
        write_votes(supa.select("card_votes", {"select": "character,card_id,user_id"}))
        try:                                   # sealed products (sealed_export.py) -> pipeline/sealed.json
            import sealed_export
            run.stats_sealed = sealed_export.write(
                supa.select("products"), supa.select("sets"), supa.select("sealed_price_ranges"),
                supa.select("sealed_sales", {"select": "product_id,price,edition,sold_at,url,source,image_url",
                                             "status": "eq.approved"}),
                supa.select("sealed_listings", {"select": "product_id,title,price,edition,kind,bids,best_offer,ends_at,url,image_url",
                                                "state": "eq.active"}),
                decks,
                supa.select("sealed_image_candidates", {"select": "r2_url,source_url", "status": "eq.approved"}))
        except Exception as e:                 # sealed must never stop the card export
            print("sealed export failed:", e)
        # Collector activity (card pages, 2026-11-27): counts only, never who. "act": [collectors, haves, wants, slabs, votes]
        act = {r["card_id"]: r for r in supa.select("card_activity", {"select": "card_id,collectors,haves,wants,slabs,votes"})}
        for c in data["cards"]:
            a = act.get(c["s"] + ":" + c["n"])
            if a and (a["collectors"] or a["votes"]):
                c["act"] = [a["collectors"], a["haves"], a["wants"], a["slabs"], a["votes"]]
        # Price story (card pages): written by pipeline/price_stories.py from approved sales; only "live" ones ship.
        try:
            st = {r["card_id"]: r["story"] for r in supa.select("card_price_stories", {"select": "card_id,story", "status": "eq.live"})}
        except Exception as ex:   # table missing or unreachable: build without stories rather than fail the sync
            print("price stories skipped:", ex)
            st = {}
        for c in data["cards"]:
            t = st.get(c["s"] + ":" + c["n"])
            if t:
                c["ps"] = t
        # Printed card text (card pages, 2026-11-27): typed from scans by a scheduled Claude task; only "live" rows ship.
        try:
            tx = {r["card_id"]: r for r in supa.select("card_text", {"select": "card_id,traits,ability,body,flavor", "status": "eq.live"})}
        except Exception as ex:
            print("card text skipped:", ex)
            tx = {}
        for c in data["cards"]:
            r = tx.get(c["s"] + ":" + c["n"])
            if r:
                c["tx"] = [r.get("traits") or "", r.get("ability") or "", r["body"], r.get("flavor") or ""]
        # Set intel (set pages, 2026-11-27): confirmed facts from the Hub intel feed, table set_intel (db/040_set_intel.sql).
        # Until that table exists the committed pipeline/set_intel.json is left as it is.
        try:
            rows = supa.select("set_intel", {"select": "id,set_id,field,topic,detail,source_name,source_url,noted_on",
                                             "status": "eq.live", "order": "set_id,noted_on,id"})
            si = {}
            for r in rows:
                si.setdefault(r.pop("set_id"), []).append(r)
            itext = json.dumps(si, indent=1, ensure_ascii=False) + "\n"
            ip = Path(__file__).resolve().parent / "set_intel.json"
            if not ip.exists() or ip.read_text(encoding="utf-8") != itext:
                ip.write_text(itext, encoding="utf-8")
        except Exception as ex:
            print("set intel skipped:", ex)
        # Grid thumbnails (thumbs.py): "th" for every card whose thumbnail exists, added last like thumbs.py does.
        import thumbs
        for c in data["cards"]:
            t = thumbs.thumb_url(c.get("img") or "")
            if t:
                c["th"] = t
        text = dumps(data)
        run.stats = {"sets": len(data["sets"]), "cards": len(data["cards"]),
                     "with_image": sum(1 for c in data["cards"] if "img" in c),
                     "with_prices": sum(1 for c in data["cards"] if "pb" in c or "gh" in c),
                     "with_top_sale": sum(1 for c in data["cards"] if "top" in c), "top_prices_shown": revealed, "top100_rows": top100}
        same = OUT.exists() and OUT.read_text() == text
        run.stats["changed"] = not same
        if "--check" in sys.argv:
            print("in sync" if same else "OUT OF SYNC: public/cards.json differs from Supabase")
            sys.exit(0 if same else 1)
        if not same:
            OUT.write_text(text)
        print(json.dumps(run.stats))


if __name__ == "__main__":
    main()
