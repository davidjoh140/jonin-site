"""Re-cut the /characters/ grid art (public/char-art/<slug>.webp, 480x360) from the current card scans.

Each character's source card is in char_art.json ("set/number"). The old art was cut from the small 350x490 scans,
so this finds where that old crop sits on the new scan (multi-scale template match on the old art itself) and cuts
the same window from the full-size new scan. Same framing, sharper picture.

Reads public card images over HTTPS (img.jonin.cards), so it needs no secrets. Run from the repo root:
    python pipeline/char_art.py            # all 40
    python pipeline/char_art.py naruto     # just some
Writes a report to pipeline/char_art_report.json (match score per character; low scores = check by eye).
"""
import io
import json
import sys
from pathlib import Path

import cv2
import numpy as np
import requests
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "char-art"
MAP = json.loads((ROOT / "pipeline" / "char_art.json").read_text())
CARDS = {(c["s"], c["n"]): c for c in json.loads((ROOT / "public" / "cards.json").read_text())["cards"]}
W, H = 480, 360
BASE_W = 350  # width the old art was cut from
STD = (0.10, 0.073, 0.80)  # the usual art window as fractions of the card (x, y, width); used when the match is weak
MIN_SCORE = 0.6


def fetch(url):
    r = requests.get(url, timeout=60)
    r.raise_for_status()
    return Image.open(io.BytesIO(r.content)).convert("RGB")


def scan_for(s, n):
    """The enhanced web scan if there is one, else the card's current main image."""
    c = CARDS.get((s, n))
    urls = [f"https://img.jonin.cards/web/{s}/{n}.webp"]
    if c and c.get("img") and c["img"] not in urls:
        urls.append(c["img"])
    for u in urls:
        try:
            return fetch(u), u
        except Exception:
            continue
    raise RuntimeError(f"no scan for {s}/{n}")


def locate(scan, old):
    """(x, y, w) of the old crop on the scan, in scan pixels, plus the match score."""
    k = BASE_W / scan.width
    small = cv2.cvtColor(np.array(scan.resize((BASE_W, round(scan.height * k)), Image.LANCZOS)), cv2.COLOR_RGB2GRAY)
    tmpl_full = cv2.cvtColor(np.array(old), cv2.COLOR_RGB2GRAY)
    best = (-1, 0, 0, 0)
    for tw in range(100, BASE_W + 1, 2):
        th = round(tw * H / W)
        if th > small.shape[0]:
            break
        t = cv2.resize(tmpl_full, (tw, th), interpolation=cv2.INTER_AREA)
        res = cv2.matchTemplate(small, t, cv2.TM_CCOEFF_NORMED)
        _, mx, _, loc = cv2.minMaxLoc(res)
        if mx > best[0]:
            best = (mx, loc[0], loc[1], tw)
    score, x, y, tw = best
    return round(x / k), round(y / k), round(tw / k), score


def main(only):
    report = {}
    for slug, ref in MAP.items():
        if only and slug not in only:
            continue
        s, n = ref.split("/")
        scan, url = scan_for(s, n)
        old = Image.open(OUT / f"{slug}.webp").convert("RGB")
        x, y, w, score = locate(scan, old)
        if score < MIN_SCORE:  # scan art differs from the old crop: use the usual window
            x, y, w = round(STD[0] * scan.width), round(STD[1] * scan.height), round(STD[2] * scan.width)
        h = round(w * H / W)
        x, y = max(0, min(x, scan.width - w)), max(0, min(y, scan.height - h))
        art = scan.crop((x, y, x + w, y + h)).resize((W, H), Image.LANCZOS)
        art.save(OUT / f"{slug}.webp", "WEBP", quality=85, method=6)
        report[slug] = {"card": ref, "scan": url, "scan_size": scan.size, "crop": [x, y, w, h], "score": round(score, 3)}
        print(f"{slug:14} {ref:14} score {score:.3f}  crop {w}x{h} from {scan.width}x{scan.height}")
    (ROOT / "pipeline" / "char_art_report.json").write_text(json.dumps(report, indent=1))


if __name__ == "__main__":
    main(set(sys.argv[1:]))
