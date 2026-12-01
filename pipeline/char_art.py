"""Cut the /characters/ grid art (public/char-art/<slug>.webp, 480x360) from the card scans, face in the middle.

char_art.json   slug -> "set/number" (which card the art comes from)
char_faces.json slug -> [x, y] face centre as a fraction of the whole card (set by hand, Nov 30 2026)

The window is 4:3, centred on the face, and kept inside the card's art area (ART, fractions of the card) so no frame
or text box shows. It starts at 80% of the card's width and shrinks (down to MIN_W, still wider than 480px on a 1400px master) only as far as needed to put the
face in the exact middle; if even that can't, it centres as close as the art area allows.

Source image: the 1400x1960 enhanced master in R2 when R2 credentials are set (sharpest), else the public 500x700
web scan, else the card's current main image. Run from the repo root:
    python pipeline/char_art.py            # all
    python pipeline/char_art.py naruto     # just some
    python pipeline/char_art.py --small    # only remake public/char-art/sm/ (240x180) from the current art
Writes pipeline/char_art_report.json (source, crop, how far off centre the face ended up).
"""
import io
import json
import os
import sys
from pathlib import Path

import requests
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "char-art"
SMALL = OUT / "sm"
MAP = json.loads((ROOT / "pipeline" / "char_art.json").read_text())
FACES = json.loads((ROOT / "pipeline" / "char_faces.json").read_text())
CARDS = {(c["s"], c["n"]): c for c in json.loads((ROOT / "public" / "cards.json").read_text())["cards"]}
W, H = 480, 360
ART = (0.048, 0.034, 0.952, 0.586)  # art area on the card: left, top, right, bottom (inside the frame, above the quote)
START_W, MIN_W = 0.80, 0.36          # window width as a fraction of the card's width


def _s3():
    if not os.environ.get("R2_ACCESS_KEY_ID"):
        return None
    import boto3
    return boto3.client("s3", endpoint_url=os.environ["R2_ENDPOINT"], region_name="auto",
                        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
                        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"])


S3 = _s3()


def load(s, n):
    if S3:
        try:
            key = f"masters/{s}/{n}.webp"
            body = S3.get_object(Bucket=os.environ.get("R2_BUCKET", "jonin-scans"), Key=key)["Body"].read()
            return Image.open(io.BytesIO(body)).convert("RGB"), "r2:" + key
        except Exception:
            pass
    c = CARDS.get((s, n))
    for u in [f"https://img.jonin.cards/web/{s}/{n}.webp"] + ([c["img"]] if c and c.get("img") else []):
        try:
            r = requests.get(u, timeout=60)
            r.raise_for_status()
            return Image.open(io.BytesIO(r.content)).convert("RGB"), u
        except Exception:
            continue
    raise RuntimeError(f"no scan for {s}/{n}")


def window(fx, fy, aspect):
    """(left, top, width, height, off) in card fractions. aspect = card height / card width."""
    l, t, r, b = ART
    best = None
    w = START_W
    while w >= MIN_W - 1e-9:
        h = w * 0.75 / aspect  # 4:3 in pixels, as a fraction of card height
        x = min(max(fx - w / 2, l), r - w)
        y = min(max(fy - h / 2, t), b - h)
        off = abs(x + w / 2 - fx) + abs((y + h / 2 - fy) * aspect)
        if best is None or off < best[4] - 1e-4:
            best = (x, y, w, h, off)
        if off < 0.004:
            break
        w -= 0.01
    return best


def small(art, slug):
    """Half-size copy (240x180) for the /characters/ directory tiles, so the 40-tile grid stays light."""
    SMALL.mkdir(parents=True, exist_ok=True)
    art.resize((W // 2, H // 2), Image.LANCZOS).save(SMALL / f"{slug}.webp", "WEBP", quality=82, method=6)


def main(only):
    report = {}
    for slug, ref in MAP.items():
        if only and slug not in only:
            continue
        s, n = ref.split("/")
        img, src = load(s, n)
        fx, fy = FACES[slug]
        x, y, w, h, off = window(fx, fy, img.height / img.width)
        box = (round(x * img.width), round(y * img.height), round((x + w) * img.width), round((y + h) * img.height))
        art = img.crop(box).resize((W, H), Image.LANCZOS)
        art.save(OUT / f"{slug}.webp", "WEBP", quality=85, method=6)
        small(art, slug)
        report[slug] = {"card": ref, "source": src, "size": img.size, "crop": box, "face_off_centre": round(off, 3)}
        print(f"{slug:14} {ref:14} {box[2]-box[0]}px wide from {img.width}  off {off:.3f}  {src}")
    (ROOT / "pipeline" / "char_art_report.json").write_text(json.dumps(report, indent=1))


if __name__ == "__main__":
    if sys.argv[1:] == ["--small"]:   # only rebuild the 240x180 copies from the existing 480x360 art (no download)
        for f in sorted(OUT.glob("*.webp")):
            small(Image.open(f).convert("RGB"), f.stem)
    else:
        main(set(sys.argv[1:]))
