"""Raw scanner test bench (David, 2026-12-18).

Runs the fixed test set (public.scan_bench_set: eBay listing photos of raw cards whose card is already known) through
the live card-identify Edge Function in bench mode, scores every answer and saves the run, so a scanner change can be
judged by numbers: did more cards come back right, did it get faster. No Claude usage. Gemini reads are paid by the
scanner's own key (a few cents a run at Flash-Lite prices).

Each photo is shrunk to SNAP_PX on its longest side and sent as JPEG at quality 85, like the phone camera
(public/slab-scan.js grab()). The full (non-quick) path is tested: low-detail read, full-detail reread, Flash.

Outcomes per photo:
  correct    scanner settled on the right card
  wrong      scanner settled on another card (the worst case: a wrong price shown with confidence)
  pick_has   pick list, right card in it (rank = its place in the list, 1 = first)
  pick_miss  pick list without the right card
  no_match   no card found
  error      Gemini or the function failed
  skipped    the photo could not be downloaded

Edition and foil (db/135, Dec 18): on photos where the card came back right, the scanner's 1st Edition and foil reads
are checked against the listing's edition / printing (only where the listing says; "?" and Super Rare are left out).
The phone pre-selects edition and foil from these reads, so they decide which price a member sees first.

    SUPABASE_URL=... SUPABASE_SERVICE_KEY=... python pipeline/scan_bench.py [--limit N] [--label "what changed"]
"""
import argparse
import base64
import io
import json
import os
import statistics
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import requests
from PIL import Image

SNAP_PX = 1024        # same as slab-scan.js
WORKERS = 4           # PLACEHOLDER: parallel reads (more risks Gemini 429s)
TIMEOUT = 60

URL = os.environ["SUPABASE_URL"].rstrip("/")
KEY = os.environ["SUPABASE_SERVICE_KEY"]
REST = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json"}


def rest(method, path, **kw):
    r = requests.request(method, f"{URL}/rest/v1/{path}", headers={**REST, **kw.pop("headers", {})}, timeout=60, **kw)
    r.raise_for_status()
    return r.json() if r.text else None


def photo(url):
    r = requests.get(url, timeout=30, headers={"User-Agent": "Mozilla/5.0 (jonin.cards scan bench)"})
    r.raise_for_status()
    im = Image.open(io.BytesIO(r.content)).convert("RGB")
    k = min(1.0, SNAP_PX / max(im.size))
    if k < 1:
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=85)
    return base64.b64encode(buf.getvalue()).decode()


def score(item, bench_key):
    try:
        img = photo(item["image_url"])
    except Exception as e:  # noqa: BLE001
        return {"item_id": item["id"], "outcome": "skipped", "status": None, "read": {"error": str(e)[:200]}}
    t0 = time.time()
    try:
        r = requests.post(f"{URL}/functions/v1/card-identify", json={"image": img}, timeout=TIMEOUT,
                          headers={"x-bench-key": bench_key, "Content-Type": "application/json"})
        a = r.json()
    except Exception as e:  # noqa: BLE001
        a = {"status": "error", "how": str(e)[:200]}
    ms = a.get("ms") or round((time.time() - t0) * 1000)
    rd = a.get("read")
    if isinstance(rd, list):   # Gemini sometimes answers [ {...} ] instead of {...}
        rd = next((x for x in rd if isinstance(x, dict)), {})
    rd = rd if isinstance(rd, dict) else {"_raw": rd}
    st, got, cands, want = a.get("status"), a.get("card_id"), a.get("candidates") or [], item["card_id"]
    rank = None
    if st == "ok":
        out = "correct" if got == want else "wrong"
    elif st == "pick":
        out = "pick_has" if want in cands else "pick_miss"
        rank = cands.index(want) + 1 if want in cands else None
    elif st == "no_match":
        out = "no_match"
    else:
        out = "error"
    ed_ok = foil_ok = None
    if out == "correct":
        if item.get("edition") in ("1st Edition", "Unlimited"):
            ed_ok = bool(rd.get("edition")) == (item["edition"] == "1st Edition")
        if item.get("foil") is not None:
            foil_ok = bool(rd.get("foil")) == item["foil"]
    return {"item_id": item["id"], "outcome": out, "status": st, "ed_ok": ed_ok, "foil_ok": foil_ok, "got_card": got, "rank": rank, "ms": ms,
            "models": a.get("models"), "kb": round(len(img) * 0.75 / 1024),
            "read": {**rd, "_how": a.get("how"), "_steps": a.get("steps"), "_cands": cands[:10]}}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--label", default=os.environ.get("BENCH_LABEL") or "manual")
    args = ap.parse_args()

    bench_key = rest("GET", "app_secrets?name=eq.scan_bench_key&select=value")[0]["value"]
    items = rest("GET", "scan_bench_set?active=eq.true&select=id,card_id,set_id,image_url,edition,foil&order=id")
    if args.limit:
        items = items[: args.limit]
    run = rest("POST", "scan_bench_runs", json={"label": args.label[:200], "git_sha": os.environ.get("GITHUB_SHA", "")[:12]},
               headers={"Prefer": "return=representation"})[0]
    print(f"run {run['id']}: {len(items)} photos, label {args.label!r}", flush=True)

    res = []
    with ThreadPoolExecutor(WORKERS) as ex:
        for i, r in enumerate(ex.map(lambda it: score(it, bench_key), items), 1):
            res.append({**r, "run_id": run["id"]})
            if i % 25 == 0:
                print(f"  {i}/{len(items)}", flush=True)
    for i in range(0, len(res), 100):
        rest("POST", "scan_bench_results", json=[{k: r.get(k) for k in
             ("run_id", "item_id", "outcome", "status", "got_card", "rank", "ms", "models", "kb", "read", "ed_ok", "foil_ok")} for r in res[i:i + 100]])

    count = lambda o: sum(r["outcome"] == o for r in res)  # noqa: E731
    times = sorted(r["ms"] for r in res if r["outcome"] not in ("skipped",) and r.get("ms"))
    by_set = {}
    sets = {it["id"]: it["set_id"] for it in items}
    for r in res:
        if r["outcome"] == "skipped":
            continue
        s = by_set.setdefault(sets[r["item_id"]] or "?", {"n": 0, "correct": 0})
        s["n"] += 1
        s["correct"] += r["outcome"] == "correct"
    summary = {"n": len(res) - count("skipped"), "correct": count("correct"), "wrong": count("wrong"),
               "pick_has": count("pick_has"), "pick_miss": count("pick_miss"), "no_match": count("no_match"),
               "errors": count("error"), "skipped": count("skipped"),
               "med_ms": round(statistics.median(times)) if times else None,
               "p90_ms": times[int(len(times) * 0.9) - 1] if len(times) >= 10 else (times[-1] if times else None),
               "by_set": by_set, "done": True}
    eds = [(r["ed_ok"], next(it for it in items if it["id"] == r["item_id"])["edition"]) for r in res if r.get("ed_ok") is not None]
    summary.update({"ed_n": len(eds), "ed_right": sum(ok for ok, _ in eds),
                    "first_n": sum(e == "1st Edition" for _, e in eds), "first_right": sum(ok for ok, e in eds if e == "1st Edition"),
                    "foil_n": sum(r.get("foil_ok") is not None for r in res), "foil_right": sum(bool(r.get("foil_ok")) for r in res)})
    rest("PATCH", f"scan_bench_runs?id=eq.{run['id']}", json=summary)

    prev = rest("GET", f"scan_bench_runs?done=eq.true&id=lt.{run['id']}&order=id.desc&limit=1&select=*")
    n = summary["n"] or 1
    pct = lambda k, s=summary: f"{100 * (s[k] or 0) / (s['n'] or 1):.0f}%"  # noqa: E731
    lines = [f"## Raw scanner bench, run {run['id']} ({args.label})", "",
             f"Photos scored: {summary['n']} (skipped {summary['skipped']})", "",
             "| | this run | last run |", "|---|---|---|"]
    for k, name in [("correct", "Right card"), ("wrong", "Wrong card"), ("pick_has", "Pick list, right card in it"),
                    ("pick_miss", "Pick list, right card missing"), ("no_match", "No card found"), ("errors", "Errors")]:
        lines.append(f"| {name} | {summary[k]} ({pct(k)}) | {f'{prev[0][k]} ({pct(k, prev[0])})' if prev else '-'} |")
    for k, nk, name in [("ed_right", "ed_n", "Edition right"), ("first_right", "first_n", "1st Edition stamp seen"), ("foil_right", "foil_n", "Foil / not foil right")]:
        lines.append(f"| {name} | {summary[k]} of {summary[nk]} | {f'{prev[0].get(k)} of {prev[0].get(nk)}' if prev and prev[0].get(nk) else '-'} |")
    lines.append(f"| Median time | {summary['med_ms']} ms | {prev[0]['med_ms'] if prev else '-'} ms |")
    lines.append(f"| Slowest 10% from | {summary['p90_ms']} ms | {prev[0]['p90_ms'] if prev else '-'} ms |")
    text = "\n".join(lines)
    print(text)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as f:
            f.write(text + "\n")
    if summary["errors"] > n * 0.2:
        print("more than 20% errors: check Gemini quota / the function", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
