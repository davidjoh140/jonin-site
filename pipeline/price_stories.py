"""Price story paragraphs for card pages, built from approved sales with fixed sentence templates.

Replaces the scheduled Claude task (plan v2, Phase 1A item 2). Runs in the 15-minute sync before
export_cards.py. Writes public.card_price_stories (story, sales_hash, n_sales); never touches its
status column (David sets 'hidden' to pull a story). Only writes rows whose wording changed.

Wording rules (from the old task, kept): plain collector notes, no dollar amounts except
"four figures"/"five figures", never "graded sells more than raw", no predictions or advice.
PLACEHOLDER thresholds below (Nov 29, 2026): David can change them.
"""
import hashlib
import statistics
from collections import defaultdict
from datetime import datetime, timezone

MIN_SALES = 3           # cards with fewer approved sales get no story
ED_GAP = 1.3            # 1st Edition vs Unlimited: medians this far apart count as "higher"
PRINT_GAP = 1.5         # one printing vs another
GRADE_GAP = 3.0         # PSA 10 vs PSA 8 and lower
MONTH_MOVE = 0.15       # month-over-month change in raw prices that counts as higher/lower
MONTH_MIN = 3           # sales needed in each of the two months to say anything about direction

MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August",
          "September", "October", "November", "December"]


def _graded(s):
    return (s.get("grader") or "").strip().lower() not in ("", "raw")


def _num_grade(s):
    try:
        return float(str(s.get("grade") or "").split()[0])
    except (ValueError, IndexError):
        return None


def _med(xs):
    return statistics.median(xs) if xs else None


def _when(s):
    return datetime.fromisoformat(str(s["sold_at"]).replace("Z", "+00:00"))


def _times(n):
    return "once" if n == 1 else "twice" if n == 2 else f"{n} times"


def story(sales, today=None):
    """sales: approved sales for one card (dicts with price, sold_at, grader, grade, printing, edition)."""
    sales = [s for s in sales if s.get("price") is not None and s.get("sold_at")]
    n = len(sales)
    if n < MIN_SALES:
        return None
    sales.sort(key=_when)
    first = _when(sales[0])
    graded = sum(1 for s in sales if _graded(s))
    share = graded / n
    mix = ("all graded" if graded == n else "all raw" if graded == 0 else
           "almost all graded" if share >= 0.9 else "mostly graded" if share >= 0.6 else
           "almost all raw" if share <= 0.1 else "mostly raw" if share <= 0.4 else "a mix of raw and graded")
    out = [f"Sold {_times(n)} since {MONTHS[first.month - 1]} {first.year}, {mix}."]
    extra = []

    top = max(float(s["price"]) for s in sales)
    if top >= 10000:
        extra.append("Top copies sell for five figures.")
    elif top >= 1000:
        extra.append("Top copies sell for four figures.")

    # 1st Edition vs Unlimited, raw against raw only (mixing grades would skew it).
    eds = defaultdict(list)
    for s in sales:
        if s.get("edition") in ("1st Edition", "Unlimited") and not _graded(s):
            eds[s["edition"]].append(float(s["price"]))
    if len(eds["1st Edition"]) >= 2 and len(eds["Unlimited"]) >= 2:
        r = _med(eds["1st Edition"]) / _med(eds["Unlimited"])
        extra.append("1st Edition usually sells higher than Unlimited." if r >= ED_GAP else
                     "Unlimited has usually sold higher than 1st Edition." if r <= 1 / ED_GAP else
                     "1st Edition and Unlimited have sold at about the same level.")

    # PSA 10 against PSA 8 and lower.
    p10 = [float(s["price"]) for s in sales if (s.get("grader") or "").upper() == "PSA" and _num_grade(s) == 10]
    low = [float(s["price"]) for s in sales if (s.get("grader") or "").upper() == "PSA" and (_num_grade(s) or 99) <= 8]
    if p10 and low and _med(p10) / _med(low) >= GRADE_GAP:
        extra.append("There is a big gap between PSA 10s and PSA 8s or lower.")

    # One printing against another (raw only, so grades don't skew it).
    pr = defaultdict(list)
    for s in sales:
        p = (s.get("printing") or "").strip()
        if p and p not in ("?", "Normal") and not _graded(s):
            pr[p].append(float(s["price"]))
    pr = {k: _med(v) for k, v in pr.items() if len(v) >= 2}
    if len(pr) >= 2:
        hi, lo = max(pr, key=pr.get), min(pr, key=pr.get)
        if pr[hi] / pr[lo] >= PRINT_GAP:
            extra.append(f"{hi} copies usually sell higher than {lo}.")

    # Direction: raw prices this month vs last month (only when raw is most of the sales).
    today = today or datetime.now(timezone.utc)
    if share <= 0.4:
        cur = (today.year, today.month)
        prev = (today.year - (today.month == 1), 12 if today.month == 1 else today.month - 1)
        by_m = defaultdict(list)
        for s in sales:
            if not _graded(s):
                w = _when(s)
                by_m[(w.year, w.month)].append(float(s["price"]))
        a, b = by_m.get(prev, []), by_m.get(cur, [])
        if len(a) >= MONTH_MIN and len(b) >= MONTH_MIN:
            ch = _med(b) / _med(a) - 1
            m = MONTHS[cur[1] - 1]
            extra.append(f"Raw prices were a little lower in {m}." if ch <= -MONTH_MOVE else
                         f"Raw prices were a little higher in {m}." if ch >= MONTH_MOVE else
                         f"Raw prices held steady in {m}.")

    return " ".join(out + extra[:2])


def sales_hash(sales):
    return hashlib.md5(",".join(f"{s['id']}:{s['price']}" for s in sorted(sales, key=lambda s: s["id"])).encode()).hexdigest()


def main():
    import supa
    with supa.Run("price_stories") as run:
        import prices                          # A02: only sale prices that count (asking prices stay out)
        rows = [s for s in supa.select("sales", {"select": "id,card_id,price,sold_at,grader,grade,printing,edition,sale_type,price_basis",
                                                 "status": "eq.approved", "card_id": "not.is.null"})
                if prices.counts_as_sale_price(s)]
        by_card = defaultdict(list)
        for s in rows:
            by_card[s["card_id"]].append(s)
        have = {r["card_id"]: r["story"] for r in supa.select("card_price_stories", {"select": "card_id,story"})}
        todo = []
        for cid, ss in by_card.items():
            t = story(ss)
            if t and t != have.get(cid):
                todo.append({"card_id": cid, "story": t, "sales_hash": sales_hash(ss), "n_sales": len(ss),
                             "updated_at": datetime.now(timezone.utc).isoformat()})
        supa.upsert("card_price_stories", todo, "card_id")
        run.stats.update({"cards": len(by_card), "written": len(todo),
                          "with_story": sum(1 for ss in by_card.values() if story(ss))})
        print(f"price stories: {len(todo)} written")


if __name__ == "__main__":
    main()
