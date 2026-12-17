"""Color art fingerprints of every card scan, for the raw card scanner on jonin.cards (David, 2026-12-17).

The first fingerprints (art_sigs.py, 12x17 grey cells of the whole card) mixed cards up on a real phone camera:
every Naruto CCG card shares the same frame and text box, and grey drops the color. These add the card's art in
color: the art window (ART, as fractions of the card) shrunk to AW x AH cells, each color channel brightness-free on
its own, plus the old whole-card grey cells at weight WG. The browser builds the same thing from the camera
(slab-scan.js rawSig()); simulated phone photos went from 87% to 99% right on the first guess. No AI, no Claude usage.

Output: public/art-sigs2.json  {"v":2, "aw","ah","w","h","art":[x0,y0,x1,y1], "wg", "dim", "ids":[...]}
        public/art-sigs2.bin   len(ids) * dim int8, each card scaled so its largest value is 127 (browser renormalizes)

    python pipeline/art_sigs2.py
"""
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
OUT, BIN = ROOT / "public" / "art-sigs2.json", ROOT / "public" / "art-sigs2.bin"
AW, AH, W, H, WG = 12, 9, 12, 17, 0.6
ART = (22 / 252, 40 / 352, 230 / 252, 205 / 352)   # the art window on a Naruto CCG card
DIM = AW * AH * 3 + W * H
WORKERS = 16


def _nrm(v):
    v = v - v.mean()
    n = float(np.linalg.norm(v))
    return None if n < 1e-6 else v / n


def sig(img):
    """Card image -> int8 vector of DIM (art RGB cells, then whole-card grey cells), or None for a blank image."""
    img = img.convert("RGB")
    w, h = img.size
    art = img.crop((round(ART[0] * w), round(ART[1] * h), round(ART[2] * w), round(ART[3] * h)))
    a = np.asarray(art.resize((AW, AH), Image.BOX), np.float32)
    parts = [_nrm(a[..., k].ravel()) for k in range(3)]
    g = _nrm(np.asarray(img.convert("L").resize((W, H), Image.BOX), np.float32).ravel())
    if g is None:
        return None
    parts = [p if p is not None else np.zeros(AW * AH, np.float32) for p in parts]
    v = _nrm(np.concatenate(parts + [WG * g]))
    if v is None:
        return None
    return np.clip(np.round(v / np.abs(v).max() * 127), -127, 127).astype(np.int8)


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
    meta = {"v": 2, "aw": AW, "ah": AH, "w": W, "h": H, "art": [round(x, 5) for x in ART], "wg": WG, "dim": DIM, "ids": ids}
    return meta, b"".join(parts)


def main():
    cards = json.loads(CARDS.read_text())["cards"]
    meta, blob = build(cards)
    BIN.write_bytes(blob)
    OUT.write_text(json.dumps(meta, separators=(",", ":")))
    print(f"{len(meta['ids'])} of {len(cards)} cards fingerprinted -> {OUT.relative_to(ROOT)} + {BIN.name} ({len(blob) // 1024} KB)")


if __name__ == "__main__":
    main()
