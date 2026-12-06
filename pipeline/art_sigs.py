"""Tiny picture fingerprints of every card scan, for the photo scan on jonin.cards/report-sale/ (David, 2026-12-06).

When the slab label can't be read, the page compares the photo with these fingerprints in the browser and offers the
closest cards as picks (the member always confirms). Each fingerprint is the card's scan shrunk to W x H grey cells,
mean removed and scaled to one length, stored as signed bytes. No AI, no Claude usage.

Output: public/art-sigs.json  {"w": W, "h": H, "ids": ["<set>:<number>", ...], "sig": "<base64 of len(ids)*W*H int8>"}

    python pipeline/art_sigs.py          # rebuild from public/cards.json (downloads each card's thumbnail)
"""
import base64
import io
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import requests
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CARDS = ROOT / "public" / "cards.json"
OUT = ROOT / "public" / "art-sigs.json"
W, H = 12, 17          # the browser uses the same grid (report-sale page); card shape is ~0.71 wide/high
WORKERS = 16


def sig(img):
    """Grey W x H cells of the whole card -> int8 vector (mean 0, unit length * 127)."""
    g = img.convert("L").resize((W, H), Image.BOX)
    v = np.asarray(g, np.float32).ravel()
    v -= v.mean()
    n = float(np.linalg.norm(v))
    if n < 1e-6:
        return None
    return np.clip(np.round(v / n * 127), -127, 127).astype(np.int8)


def fetch(url):
    try:
        r = requests.get(url, timeout=30)
        r.raise_for_status()
        return sig(Image.open(io.BytesIO(r.content)))
    except Exception as e:  # one bad image shouldn't stop the run
        print("skip", url, e, file=sys.stderr)
        return None


def build(cards, get=fetch):
    jobs = [(f'{c["s"]}:{c["n"]}', c.get("th") or c.get("img")) for c in cards if c.get("th") or c.get("img")]
    with ThreadPoolExecutor(WORKERS) as ex:
        sigs = list(ex.map(lambda j: get(j[1]), jobs))
    ids, parts = [], []
    for (cid, _), s in zip(jobs, sigs):
        if s is not None:
            ids.append(cid)
            parts.append(s.tobytes())
    return {"w": W, "h": H, "ids": ids, "sig": base64.b64encode(b"".join(parts)).decode()}


def main():
    cards = json.loads(CARDS.read_text())["cards"]
    out = build(cards)
    OUT.write_text(json.dumps(out, separators=(",", ":")))
    print(f"{len(out['ids'])} of {len(cards)} cards fingerprinted -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
