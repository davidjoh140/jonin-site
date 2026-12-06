"""Pull scans that only live in Supabase Storage (not on the scan-originals branch) so run.py can enhance them.

  python fetch_storage.py <out dir> "<printing>"      e.g. "Alt Art /20"
  python fetch_storage.py <out dir> foils            all diamond / wavy / spiral / prism foil photos (Dec 5 2026)

Downloads every public `scans` row with that printing whose image is in Storage (storage:scans/...) to
<out dir>/Storage/<printing>/<card number>.<ext>, and adds an enhanced_scans row for it with the card already
set (status 'unmatched', the same "mapped by hand" path run.py already uses) and the printing, so the published
scan keeps that printing label. Existing enhanced_scans rows are never changed, so re-runs skip finished scans.
"""
import os, re, sys
import requests

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import supa  # noqa: E402


FOILS = ["Diamond foil", "Wavy foil", "Spiral foil", "Prism foil"]


def main():
    out, arg = sys.argv[1], sys.argv[2]
    for printing in (FOILS if arg == "foils" else [arg]):
        fetch(out, printing)


def fetch(out, printing):
    # Foil printings share a card with its Normal master, so they get a tag: their master is
    # masters/<set>/<number>_<printing>.webp and never overwrites the Normal one.
    tag = re.sub(r"[^a-z0-9]+", "-", printing.lower()).strip("-") if printing in FOILS else None
    folder = "Storage/" + re.sub(r"[^A-Za-z0-9]+", "-", printing).strip("-")
    rows = supa.select("scans", {"select": "id,card_id,image_url", "printing": f"eq.{printing}",
                                 "public": "eq.true", "image_url": "like.storage:scans/*", "order": "id"})
    print(f"{len(rows)} '{printing}' scans in Storage", flush=True)
    os.makedirs(os.path.join(out, folder), exist_ok=True)
    seen, new = set(), []
    for r in rows:
        if r["card_id"] in seen:                     # one scan per card (the oldest)
            continue
        seen.add(r["card_id"])
        path = r["image_url"][len("storage:scans/"):]
        ext = os.path.splitext(path)[1] or ".webp"
        rel = f"{folder}/{r['card_id'].split(':', 1)[1]}{ext}"
        res = requests.get(f"{supa.URL}/storage/v1/object/scans/{path}", headers=supa._h(), timeout=60)
        res.raise_for_status()
        with open(os.path.join(out, rel), "wb") as f:
            f.write(res.content)
        new.append({"src_path": rel, "card_id": r["card_id"], "status": "unmatched", "printing": printing,
                    "tag": tag, "note": f"from Storage scan {r['id']}"})
    if new:
        supa.insert("enhanced_scans", new, ignore_duplicates=True, returning=False)
    print(f"downloaded {len(new)} to {out}/{folder}", flush=True)


if __name__ == "__main__":
    main()
