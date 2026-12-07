"""Designed 1200x630 cover / share banners for jonin.cards articles and money pages (Dec 6, 2026, SAMPLE stage).

Palette A ("sumi and shu"): ink-black background, vermilion accent, cream text. Title in Shippori Mincho, Jonin logo
bottom-left, three real cards on the right. Drawn with Pillow (+ OpenCV for straightening), no AI, no Claude usage.

David's rules (Dec 6):
  - money pages get a vermilion stamp (e.g. TOP 100) and a price tag under the #1 card; articles get a small kicker label
  - money pages: the top 3 cards by price; articles: the cover card, then cards the article mentions
  - only cards with a clean flat scan (the enhanced master in R2) are used; no listing photos
  - every card trimmed to its own edge, measured for tilt and straightened, then placed upright and lined up
PLACEHOLDERS (Claude's picks, David can change): sizes, spacing, overlap, corner rounding, kicker wording, subtitles.

Run from the repo root:
    python pipeline/banners.py               # for now: the Top 100 and Foil Types samples
Writes public/banners/<name>.png and pipeline/banners_report.json (which scan each card came from, tilt fixed, trim).
"""
import io
import json
import math
import os
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONTS = Path(os.environ.get('BANNER_FONTS', ROOT / 'pipeline' / 'fonts'))
OUT = ROOT / 'public' / 'banners'
W, H, S = 1200, 630, 2                         # output size, supersample factor

BG = (21, 18, 15)                              # --bg
INK, MUTE = (247, 241, 227), (189, 178, 162)   # --ink, --mute
ACC = (224, 96, 63)                            # --acc vermilion
STAMP_INK = (255, 243, 232)

TILT_MIN, TILT_MAX = 0.2, 6.0                  # degrees: below MIN leave as is; above MAX don't trust the reading
REPORT = []


# ---------- card images ----------

def _s3():
    if not os.environ.get('R2_ACCESS_KEY_ID'):
        return None
    import boto3
    return boto3.client('s3', endpoint_url=os.environ['R2_ENDPOINT'], region_name='auto',
                        aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'],
                        aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'])


S3 = None


def load_master(key):
    """Clean flat scan only: the enhanced master in R2 (masters/<set>/<number>.webp). None if there isn't one.
    LOCAL_SCANS=dir lets the script be tried without R2 (dir/<set>/<number>.webp)."""
    s, n = key.split(':', 1)
    local = os.environ.get('LOCAL_SCANS')
    if local:
        p = Path(local) / s / f'{n}.webp'
        return (Image.open(p).convert('RGB'), str(p)) if p.exists() else (None, None)
    if S3:
        try:
            body = S3.get_object(Bucket=os.environ.get('R2_BUCKET', 'jonin-scans'), Key=f'masters/{s}/{n}.webp')['Body'].read()
            return Image.open(io.BytesIO(body)).convert('RGB'), f'r2:masters/{s}/{n}.webp'
        except Exception:
            return None, None
    return None, None


def trim_margins(im, tol=6.0, max_frac=0.08):
    """Cut off flat background strips (white paper or black scanner bed) so only the card itself is left. Only
    near-white or near-black even strips count, so the card's own grey/silver border is never cut."""
    a = np.asarray(im.convert('L')).astype(float)
    h, w = a.shape
    t, b, l, r = 0, h, 0, w

    def bg(line):
        return line.std() < tol and (line.mean() > 232 or line.mean() < 22)
    while t < h * max_frac and bg(a[t, l:r]):
        t += 1
    while h - b < h * max_frac and bg(a[b - 1, l:r]):
        b -= 1
    while l < w * max_frac and bg(a[t:b, l]):
        l += 1
    while w - r < w * max_frac and bg(a[t:b, r - 1]):
        r -= 1
    return im.crop((l, t, r, b)), [l, t, w - r, h - b]


def measure_tilt(im, span=TILT_MAX, step=0.1):
    """Tilt in degrees, by the classic deskew test: rotate the card's edge map through small angles and keep the one
    where the frame lines line up best with the rows and columns (sharpest row/column profiles). 0 if unclear."""
    import cv2
    g = cv2.cvtColor(np.asarray(im), cv2.COLOR_RGB2GRAY)
    sc = 600 / max(g.shape)
    g = cv2.resize(g, None, fx=sc, fy=sc, interpolation=cv2.INTER_AREA)
    e = cv2.Canny(g, 50, 150).astype(np.float32)
    h, w = e.shape
    c = (w / 2, h / 2)

    def score(a):
        r = cv2.warpAffine(e, cv2.getRotationMatrix2D(c, a, 1.0), (w, h))
        return float(np.var(r.sum(1)) + np.var(r.sum(0)))
    angles = np.arange(-span, span + 1e-9, 0.5)
    best = max(angles, key=score)
    fine = np.arange(best - 0.5, best + 0.5 + 1e-9, step)
    scores = [score(a) for a in fine]
    best = float(fine[int(np.argmax(scores))])
    if max(scores) < score(0.0) * 1.02:              # no clear gain over leaving it alone
        return 0.0
    return -best                                     # degrees the card is turned counter-clockwise


def straighten(im):
    tilt = measure_tilt(im)
    if abs(tilt) < TILT_MIN:
        return im, round(tilt, 2), False
    w, h = im.size
    r = im.rotate(-tilt, resample=Image.BICUBIC, expand=False)
    t = math.tan(math.radians(abs(tilt)))                # cut the wedges the rotation leaves at the edges
    dx = int(math.ceil(h * t)) + 2
    dy = max(int(math.ceil(w * t)) + 2, int(round(dx * h / w)))   # keep the card's shape
    return r.crop((dx, dy, w - dx, h - dy)), round(tilt, 2), True


def prepare(key):
    im, src = load_master(key)
    if im is None:
        REPORT.append({'card': key, 'skipped': 'no clean flat scan'})
        return None
    im, trimmed = trim_margins(im)
    im, tilt, fixed = straighten(im)
    im, _ = trim_margins(im)
    REPORT.append({'card': key, 'src': src, 'trim_px': trimmed, 'tilt_deg': tilt, 'tilt_fixed': fixed, 'size': list(im.size)})
    return im


# ---------- drawing ----------

def font(name, size, wght=None):
    f = ImageFont.truetype(str(FONTS / name), size * S)
    if wght:
        try:
            f.set_variation_by_axes([wght])
        except Exception:
            pass
    return f


def rounded(im, r):
    im = im.convert('RGBA')
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, im.size[0] - 1, im.size[1] - 1], r, fill=255)
    im.putalpha(m)
    return im


def wrap(draw, text, f, width):
    lines, cur = [], ''
    for w in text.split():
        t = (cur + ' ' + w).strip()
        if draw.textlength(t, font=f) <= width or not cur:
            cur = t
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def background():
    im = Image.new('RGB', (W * S, H * S), BG)
    glow = Image.new('L', im.size, 0)
    ImageDraw.Draw(glow).ellipse([int(W * .5 * S), int(-H * .2 * S), int(W * 1.2 * S), int(H * 1.2 * S)], fill=90)
    glow = glow.filter(ImageFilter.GaussianBlur(140 * S))
    im = Image.composite(Image.new('RGB', im.size, (70, 30, 20)), im, glow)
    ImageDraw.Draw(im).rectangle([0, 0, 10 * S, H * S], fill=ACC)       # vermilion spine on the left edge
    return im


def shadow(base, c, x, y):
    pad = 60 * S
    sh = Image.new('L', (c.size[0] + 2 * pad, c.size[1] + 2 * pad), 0)
    sh.paste(c.getchannel('A').point(lambda a: int(a * .75)), (pad, pad))
    sh = sh.filter(ImageFilter.GaussianBlur(20 * S))
    base.paste(Image.new('RGB', sh.size, (0, 0, 0)), (x - pad + 4 * S, y - pad + 14 * S), sh)


CARD_H, SIDE_DX, CX, CY = 380, 165, 872, 292      # PLACEHOLDER layout: card height, side-card offset, row centre


def card_row(base, cards, tag=None):
    """Cards upright and lined up: same height, same top and bottom; the first card is the hero in front."""
    ch = CARD_H * S
    sized = []
    for im in cards:
        w = int(ch * 0.7143)                           # every card the same size (standard 63x88 card shape)
        sized.append(rounded(im.resize((w, ch), Image.LANCZOS), int(w * .04)))
    offs = {1: [0], 2: [SIDE_DX // 2, -SIDE_DX // 2], 3: [0, -SIDE_DX, SIDE_DX]}[len(sized)]
    cx, top = CX * S, (CY - CARD_H // 2) * S
    layers = list(zip(sized, offs))
    if len(layers) == 3:
        layers = layers[1:] + layers[:1]                # hero (first card) drawn last, in front
    for c, dx in layers:
        x = cx + dx * S - c.size[0] // 2
        shadow(base, c, x, top)
        base.paste(c, (x, top), c)
    if tag:
        d = ImageDraw.Draw(base)
        f = font('Inter-SemiBold.otf', 22)
        tw = d.textlength(tag, font=f)
        pad, by = 16 * S, top + ch + 16 * S
        d.rounded_rectangle([cx - tw / 2 - pad, by, cx + tw / 2 + pad, by + 46 * S], 6 * S, fill=ACC)
        d.text((cx, by + 23 * S), tag, font=f, fill=(26, 15, 2), anchor='mm')


def stamp(base, text, x, y):
    f = font('ShipporiMincho-ExtraBold.ttf', 30)
    tw = ImageDraw.Draw(base).textlength(text, font=f)
    w, h = int(tw + 36 * S), 64 * S
    s = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(s)
    d.rounded_rectangle([0, 0, w - 1, h - 1], 8 * S, fill=ACC)
    d.rounded_rectangle([5 * S, 5 * S, w - 6 * S, h - 6 * S], 5 * S, outline=STAMP_INK, width=2 * S)
    d.text((w / 2, h / 2 + 2 * S), text, font=f, fill=STAMP_INK, anchor='mm')
    s = s.rotate(4, expand=True, resample=Image.BICUBIC)
    base.paste(s, (int(x * S), int(y * S)), s)


def logo(base):
    mark = Image.open(ROOT / 'public' / 'logo-mark.png').convert('RGBA')
    mh = 50 * S
    mark = mark.resize((int(mh * mark.size[0] / mark.size[1]), mh), Image.LANCZOS)
    x, y = 64 * S, (H - 50 - 44) * S
    base.paste(mark, (x, y), mark)
    d = ImageDraw.Draw(base)
    fb = font('Baloo2.ttf', 40, 800)
    d.text((x + mark.size[0] + 10 * S, y + mh // 2 + 3 * S), 'Jonin', font=fb, fill=INK, anchor='lm')
    fx = x + mark.size[0] + 10 * S + d.textlength('Jonin', font=fb) + 16 * S
    d.text((fx, y + mh // 2 + 4 * S), 'jonin.cards', font=font('Inter-Medium.otf', 20), fill=MUTE, anchor='lm')


def render(name, title, card_keys, kicker='', sub='', tag=None, stamp_text=None):
    cards = []
    for k in card_keys:
        im = prepare(k)
        if im is not None:
            cards.append(im)
        if len(cards) == 3:
            break
    im = background()
    if cards:
        card_row(im, cards, tag)
    d = ImageDraw.Draw(im)
    left, width = 64 * S, 450 * S
    y = 70 * S
    if stamp_text:
        stamp(im, stamp_text, 60, 58)
        y = 150 * S
    elif kicker:
        d.text((left, y), kicker.upper(), font=font('Inter-SemiBold.otf', 20), fill=ACC)
        y += 44 * S
    for size in (56, 50, 46, 42, 38, 34):              # biggest size that fits the whole title in 4 lines
        ft = font('ShipporiMincho-ExtraBold.ttf', size)
        lines = wrap(d, title, ft, width)
        if len(lines) <= (3 if stamp_text else 4):     # the stamp takes the top, so 3 lines there
            break
    for ln in lines:
        d.text((left, y), ln, font=ft, fill=INK)
        y += int(size * 1.22 * S)
    if sub:
        y += 16 * S
        fs = font('Inter-Medium.otf', 22)
        for ln in wrap(d, sub, fs, width)[:2]:
            d.text((left, y), ln, font=fs, fill=MUTE)
            y += 32 * S
    logo(im)
    im = im.resize((W, H), Image.LANCZOS)
    OUT.mkdir(parents=True, exist_ok=True)
    out = OUT / f'{name}.png'
    im.save(out, optimize=True)
    REPORT.append({'banner': name, 'cards_used': len(cards)})
    return out


# ---------- what goes on each banner ----------

def money(n):
    return '$' + format(int(round(n)), ',')


def top100_spec(cards):
    g = sorted((c for c in cards if c.get('t100', {}).get('g')), key=lambda c: c['t100']['g'][0])
    keys = [f"{c['s']}:{c['n']}" for c in g]
    tag = None
    if g:
        rank, price, ver = g[0]['t100']['g'][:3]
        tag = f'#{rank} · {money(price)} · {ver.split(" · ")[-1]}'
    return dict(name='top-100', title='The 100 most expensive Naruto cards ever sold', card_keys=keys[:12],
                sub='Graded and raw, ranked by real sold prices.', tag=tag, stamp_text='TOP 100')


KEY_RE = re.compile(r'\b(?:\d+|P|T\d|TP\d):[A-Z]+(?:-[A-Z0-9]+)+\b')


def article_spec(slug, kicker='Guide', sub=''):
    text = (ROOT / 'pipeline' / 'articles' / f'{slug}.md').read_text()
    title = re.search(r'^title:\s*(.+)$', text, re.M).group(1).strip()
    m = re.search(r'^cover:\s*(\S+)', text, re.M)
    cover = m.group(1) if m else None
    keys = ([cover] if cover else []) + [k for k in dict.fromkeys(KEY_RE.findall(text)) if k != cover]
    return dict(name=f'article-{slug}', title=title, card_keys=keys, kicker=kicker, sub=sub)


def main():
    global S3
    S3 = _s3()
    cards = json.loads((ROOT / 'public' / 'cards.json').read_text())['cards']
    specs = [top100_spec(cards),
             article_spec('naruto-ccg-foil-types', sub='With real photos of every foil.')]
    for sp in specs:
        print('wrote', render(**sp))
    (ROOT / 'pipeline' / 'banners_report.json').write_text(json.dumps(REPORT, indent=1) + '\n')


if __name__ == '__main__':
    main()
