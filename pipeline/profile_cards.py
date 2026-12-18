"""Share images for jonin.cards/@handle collection pages (David, Dec 17 2026; db/127, db/132).

For every member with sharing on, draws their showcase (picked or automatic) and stats in three styles:
  A  New-sale look  blurred foil art behind, Baloo 2 name, Barlow Condensed capitals, vermilion (like the social posts)
  B  Sumi + shu     ink black, vermilion frame, Shippori Mincho name, big number stats            (default)
  C  Hero foil      the member's first showcase pick big with its colours glowing, the rest in a strip
Each style has a 1200x630 link preview (og), a 1080x1920 Story image and a small Story thumbnail for the Share panel's
style picker. Members pick a style in the Share panel (profiles.share_style); jonin.cards/@handle (functions/_middleware.js)
serves the picked style's images. Uploaded to R2 as site/profiles/<slug>-<style>-<og|story>-<hash>.png (+ -thumb-<hash>.jpg);
profile_cards.keys holds them all, og_key/story_key = style B.
Only redraws a member when what the pictures show changed (profile_card_jobs().state), so most runs draw nothing.
Runs every 15 minutes in .github/workflows/profile-cards.yml (GitHub Actions, no Claude usage).

    python pipeline/profile_cards.py            # draw what changed
    python pipeline/profile_cards.py --local    # draw everyone into ./profile_cards_out/ (no uploads, no DB writes)

Graded cards are drawn as the site's own slab (slabArt() in public/home.js: grader label, glass case, card window),
except verified PSA slabs, which use PSA's real photo of the slab (front).
"""
import hashlib
import io
import json
import os
import re
import sys
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor

import requests
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "public")
FONTS = os.path.join(HERE, "fonts")
STYLES = ("A", "B", "C")
DEFAULT_STYLE = "B"
MAX_PER_RUN = 60

INK, MUTE, SUMI = (246, 239, 228), (178, 168, 156), (14, 12, 11)
SHU, GOLD, ONSHU = (224, 72, 44), (232, 190, 92), (255, 244, 236)
FOILS = {"Diamond foil", "Prism foil", "Wavy foil", "Spiral foil", "Super Rare", "Alt Art /20", "1st Place prize",
         "Shonen Jump Championship prize", "Black & Gold foil", "Flat foil"}


# ---------------------------------------------------------------- fonts + text

_F = {}


def _font(key, path, size, var=None):
    k = (key, size)
    if k not in _F:
        f = ImageFont.truetype(os.path.join(FONTS, path), size)
        if var:
            try:
                f.set_variation_by_axes([var] if not isinstance(var, list) else var)
            except Exception:
                pass
        _F[k] = f
    return _F[k]


def BALOO(s):
    return _font("baloo", "Baloo2-ExtraBold.woff", s)


def BARLOW(s, w=700):
    return _font(f"barlow{w}", f"BarlowCondensed-{w}.woff", s)


def MINCHO(s):
    return _font("mincho", "ShipporiMincho-800.woff", s)


def INTER(s, w):
    f = _font(f"inter{w}", "Inter.ttf", s)
    try:
        f.set_variation_by_axes([14, w])
    except Exception:
        pass
    return f


def twidth(d, text, f, track):
    return sum(d.textlength(c, font=f) for c in text) + track * max(0, len(text) - 1)


def tracked(d, x, y, text, f, fill, track=2.5, anchor="ls"):
    """Letter-spaced text (PIL has none). anchor ls = left baseline, rs = right, ms = centre."""
    w = twidth(d, text, f, track)
    x = x - w if anchor == "rs" else x - w / 2 if anchor == "ms" else x
    for ch in text:
        d.text((x, y), ch, font=f, fill=fill, anchor="ls")
        x += d.textlength(ch, font=f) + track
    return w


def shrink(d, text, make, size, max_w, track=0, min_size=24):
    f = make(size)
    while size > min_size and (twidth(d, text, f, track) if track else d.textlength(text, font=f)) > max_w:
        size -= 2
        f = make(size)
    return f


def stats(j):
    out = []
    for k, label in (("cards", "CARDS"), ("foils", "FOILS"), ("slabs", "SLABS")):
        v = j.get(k) or 0
        if v or k == "cards":
            out.append((f"{v:,}", label if v != 1 else label[:-1]))
    return out


# ---------------------------------------------------------------- images

_IMG = {}


def card_image(url):
    if not url:
        return None
    if url not in _IMG:
        try:
            r = requests.get(url, timeout=30)
            r.raise_for_status()
            _IMG[url] = Image.open(io.BytesIO(r.content)).convert("RGB")
        except Exception as e:
            print("image failed:", url, e)
            _IMG[url] = None
    return _IMG[url]


PART = {}
SETS = {}


def photo_url(item, cards):
    """The printing the member has, when there's a photo of it (public/printing-art.json), else the card's scan."""
    pa = PART.get(item["card_id"], {}).get(item.get("printing") or "", {})
    c = cards.get(item["card_id"]) or {}
    return pa.get("i") or c.get("img") or c.get("th")


def photo(item, cards):
    return card_image(photo_url(item, cards))


def cover(im, w, h):
    s = max(w / im.width, h / im.height)
    im = im.resize((int(im.width * s) + 1, int(im.height * s) + 1), Image.LANCZOS)
    x, y = (im.width - w) // 2, (im.height - h) // 2
    return im.crop((x, y, x + w, y + h))


def fit_box(im, w, h):
    s = min(w / im.width, h / im.height)
    return im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS)


def rounded(im, r):
    mask = Image.new("L", im.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, im.width - 1, im.height - 1), r, fill=255)
    o = im.convert("RGBA")
    o.putalpha(mask)
    return o


def logo(base, x, y, size, anchor="l"):
    d = ImageDraw.Draw(base)
    fb = BALOO(size)
    try:
        mark = Image.open(os.path.join(ROOT, "logo-mark.png")).convert("RGBA")
        mark = mark.resize((round(mark.width * size * 1.3 / mark.height), round(size * 1.3)), Image.LANCZOS)
    except Exception:
        mark = Image.new("RGBA", (1, 1), (0, 0, 0, 0))
    tw = mark.width + size * 0.22 + d.textlength("JONIN", font=fb)
    if anchor == "m":
        x -= tw / 2
    elif anchor == "r":
        x -= tw
    base.alpha_composite(mark, (int(x), int(y)))
    d.text((x + mark.width + size * 0.22, y + mark.height / 2), "JONIN", font=fb, fill=INK, anchor="lm")


def shadow(base, t, x, y, blur=26, a=190, off=(0, 20)):
    m = Image.new("L", base.size, 0)
    m.paste(t.getchannel("A").point(lambda v: v * a // 255), (int(x + off[0]), int(y + off[1])))
    sh = Image.new("RGBA", base.size, (0, 0, 0, 255))
    sh.putalpha(m.filter(ImageFilter.GaussianBlur(blur)))
    base.alpha_composite(sh)
    base.alpha_composite(t, (int(x), int(y)))


# ---------------------------------------------------------------- the site's slab (slabArt in home.js), drawn at any width

GWORD = {"10": "Gem Mint", "9.5": "Gem Mint", "9": "Mint", "8.5": "NM-MT+", "8": "NM-MT", "7.5": "NM+", "7": "NM",
         "6.5": "EX-MT+", "6": "EX-MT", "5.5": "EX+", "5": "EX", "4": "VG-EX", "3": "VG", "2": "Good", "1.5": "Fair", "1": "Poor"}
PSHORT = {"Super Rare": "SR", "Promo": "Promo", "Normal": "", "Flat foil": "Foil", "Diamond foil": "Diamond",
          "Wavy foil": "Wavy", "Spiral foil": "Spiral", "Prism foil": "Prism"}


def grade_parts(g, grader):
    m = re.match(r"^(\d+(?:\.\d+)?)\s*(.*)$", str(g or "").strip())
    if not m:
        return str(g or "").strip(), ""
    w = m[2] or GWORD.get(m[1], "")
    if not m[2] and m[1] == "10" and grader == "PSA":
        w = "Gem MT"
    if not m[2] and m[1] == "10" and grader == "BGS":
        w = "Pristine"
    return m[1], w


def _hgrad(w, h, stops):
    """Left-to-right gradient. stops: [(pos 0..1, (r,g,b)), ...]"""
    im = Image.new("RGB", (w, 1))
    for x in range(w):
        t = x / max(1, w - 1)
        for (p0, c0), (p1, c1) in zip(stops, stops[1:]):
            if p0 <= t <= p1:
                k = (t - p0) / max(1e-6, p1 - p0)
                im.putpixel((x, 0), tuple(int(a + (b - a) * k) for a, b in zip(c0, c1)))
                break
    return im.resize((w, h))


def slab(item, cards, w):
    """RGBA slab of total width w, laid out like .sbx/.sbay/.slab-l/.swin (200px wide on the site)."""
    s = w / 200
    S = lambda v: max(1, round(v * s))
    c = cards.get(item["card_id"]) or {}
    grader = item.get("grader") or "Other"
    g = grader.lower() if grader in ("PSA", "BGS", "CGC", "TAG") else "oth"
    pad, inner = S(6), w - 2 * S(6)
    lab_h = S(40)
    win_w = inner - 2 * S(5)
    win_h = round(win_w * 1050 / 750)
    H = pad + S(2.5) * 2 + lab_h + S(6) + S(5) * 2 + win_h + pad
    out = Image.new("RGBA", (w, H), (0, 0, 0, 0))
    # glass case
    glass = Image.new("RGBA", (w, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glass)
    gd.rounded_rectangle((0, 0, w - 1, H - 1), S(9), fill=(255, 255, 255, 34), outline=(255, 255, 255, 72), width=max(1, S(1)))
    out.alpha_composite(glass)
    d = ImageDraw.Draw(out)
    # label bay + label
    bx, by = pad, pad
    d.rounded_rectangle((bx, by, bx + inner, by + lab_h + S(5)), S(5), fill=(0, 0, 0, 90))
    lx, ly, lw = bx + S(2.5), by + S(2.5), inner - S(5)
    lab = Image.new("RGBA", (lw, lab_h), (0, 0, 0, 0))
    if g == "psa":
        bg, fg, gcol = (251, 248, 241), (20, 20, 20), (200, 38, 46)
        lab.paste(Image.new("RGB", (lw, lab_h), bg))
    elif g == "bgs":
        fg, gcol = (17, 17, 17), (17, 17, 17)
        lab.paste(_hgrad(lw, lab_h, [(0, (201, 203, 209)), (.3, (241, 242, 245)), (.55, (180, 183, 190)), (.8, (232, 233, 237)), (1, (196, 198, 204))]))
    elif g == "cgc":
        fg, gcol = (234, 242, 255), (140, 198, 242)
        lab.paste(Image.new("RGB", (lw, lab_h), (21, 45, 85)))
    elif g == "tag":
        fg, gcol = (242, 242, 242), (242, 242, 242)
        lab.paste(Image.new("RGB", (lw, lab_h), (10, 10, 10)))
    else:
        fg, gcol = (26, 26, 26), (26, 26, 26)
        lab.paste(Image.new("RGB", (lw, lab_h), (233, 228, 216)))
    lab = rounded(lab, S(3))
    ld = ImageDraw.Draw(lab)
    if g == "psa":
        ld.rounded_rectangle((0, 0, lw - 1, lab_h - 1), S(3), outline=(200, 38, 46), width=max(1, S(1.5)))
    elif g == "tag":
        ld.rounded_rectangle((0, 0, lw - 1, lab_h - 1), S(3), outline=(58, 58, 58), width=max(1, S(1)))
    gn, gw = grade_parts(item.get("grade"), grader)
    right_w = S(34)
    # right column: grade word + number
    rx0 = lw - S(6) - right_w
    if g in ("bgs", "cgc"):
        ld.rounded_rectangle((rx0, S(4), lw - S(6), lab_h - S(3)), S(3), fill=(27, 28, 32) if g == "bgs" else (234, 242, 255))
        rfg = (233, 215, 154) if g == "bgs" else (15, 35, 71)
    else:
        rfg = fg
        if g in ("psa", "tag"):
            ld.line((rx0, S(5), rx0, lab_h - S(5)), fill=(200, 38, 46, 90) if g == "psa" else (242, 242, 242), width=max(1, S(1)))
    rcx = rx0 + right_w / 2
    gf = INTER(S(19), 900)
    if gw:
        ld.text((rcx, S(13)), gw.upper(), font=INTER(S(4.4), 800), fill=rfg, anchor="ms")
        ld.text((rcx, S(32)), gn, font=gf, fill=rfg, anchor="ms")
    else:
        ld.text((rcx, S(28)), gn, font=gf, fill=rfg, anchor="ms")
    if g == "psa":
        for i in range(0, S(22), max(2, S(2))):       # little barcode
            ld.line((lw - S(6) - S(22) + i, lab_h - S(5.5), lw - S(6) - S(22) + i, lab_h - S(3)), fill=(20, 20, 20, 90), width=max(1, S(.6)))
    # left column
    maxw = rx0 - S(6) - S(4)
    x0 = S(6)
    tracked(ld, x0, S(11), "GRADED" if grader == "Other" else grader.upper(), INTER(S(7), 900), gcol, S(1))
    st = SETS.get(c.get("s"), {})
    yr = (re.search(r"(19|20)\d\d", st.get("rel") or "") or [""])[0]
    lines = [((" ".join(x for x in (yr, st.get("name", "")) if x)).upper(), INTER(S(5), 600), 190),
             ((c.get("name") or "").upper(), INTER(S(6.3), 800), 255),
             (" · ".join(x for x in ("#" + (c.get("n") or ""), PSHORT.get(item.get("printing") or "", item.get("printing") or ""),
                                       "1st Ed" if "1st" in (item.get("edition") or "") else "Unl" if "unl" in (item.get("edition") or "").lower() else "") if x).upper(),
              INTER(S(5), 600), 205)]
    y = S(19)
    for t, f, a in lines:
        while t and ld.textlength(t, font=f) > maxw:
            t = t[:-2].rstrip() + "…"
        ld.text((x0, y), t, font=f, fill=(*fg, a), anchor="ls")
        y += S(7.6)
    out.alpha_composite(lab, (lx, ly))
    # card window
    wy = by + lab_h + S(5) + S(6)
    d.rounded_rectangle((pad, wy, pad + inner - 1, wy + win_h + 2 * S(5) - 1), S(4), fill=(0, 0, 0, 64), outline=(255, 255, 255, 31), width=max(1, S(1)))
    src = photo(item, cards)
    if src is not None:
        out.alpha_composite(rounded(cover(src, win_w, win_h), S(4)), (pad + S(5), wy + S(5)))
    # diagonal sheen across the case
    sheen = Image.new("L", (w, H), 0)
    sd = ImageDraw.Draw(sheen)
    for i in range(-H, w, 2):
        t = (i + H) / (w + H)
        a = int(36 * max(0, 1 - abs(t - .47) / .06))
        if a:
            sd.line([(i, H), (i + H * .47, 0)], fill=a, width=2)
    out.alpha_composite(Image.merge("RGBA", (Image.new("L", (w, H), 255),) * 3 + (Image.composite(sheen, Image.new("L", (w, H), 0), out.getchannel("A")),)))
    return out


PSA_IMG = re.compile(r"^(https://d1htnxwo4o0jhw\.cloudfront\.net/cert/[^/]+/)(?!(?:thumbnail|small|medium|large)/)([^/]+)$")


def psa_photo(item):
    """PSA's own photo of a verified PSA slab (front only), as on the site's showcase; None for every other slab.
    db/127 _showcase_rows only fills front for verified PSA certs."""
    f = item.get("front") or ""
    if item.get("grader") != "PSA" or not f.startswith("https://"):
        return None
    return card_image(PSA_IMG.sub(r"\1large/\2", f))


def tile(item, cards, w, max_h=None):
    """A showcase card (rounded photo) or slab, fitting width w (and max_h).
    Verified PSA slabs use PSA's real photo (David, Dec 18 2026); BGS/CGC/TAG and unverified PSA get the drawn slab."""
    ph = psa_photo(item) if item.get("grader") else None
    if ph is not None:
        im = ph.resize((w, max(1, round(ph.height * w / ph.width))), Image.LANCZOS)
        t = rounded(im, max(6, w // 22))
    elif item.get("grader"):
        t = slab(item, cards, w)
    else:
        src = photo(item, cards)
        h = round(w * 7 / 5)
        im = cover(src, w, h) if src is not None else Image.new("RGB", (w, h), (40, 34, 30))
        t = rounded(im, max(6, w // 22))
    if max_h and t.height > max_h:
        t = fit_box(t, w, max_h)
    return t


# ---------------------------------------------------------------- backgrounds

def art_bg(item, cards, w, h, dark):
    src = photo(item, cards) if item else None
    if src is None:
        im = Image.new("RGBA", (w, h), (*SUMI, 255))
        glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        ImageDraw.Draw(glow).ellipse((w * .2, h * .1, w * 1.1, h * .9), fill=(*SHU, 90))
        im.alpha_composite(glow.filter(ImageFilter.GaussianBlur(max(w, h) // 5)))
        return im
    art = src.crop((int(src.width * .1), int(src.height * .1), int(src.width * .9), int(src.height * .6)))
    im = cover(art, w, h).filter(ImageFilter.GaussianBlur(max(w, h) // 32)).convert("RGBA")
    im.alpha_composite(Image.new("RGBA", (w, h), (*SUMI, dark)))
    return im


def fade(im, axis, start, strength=230):
    w, h = im.size
    n = h if axis == "y" else w
    g = Image.new("L", (1, n) if axis == "y" else (n, 1))
    for i in range(n):
        v = int(max(0, (i - n * start) / (n * (1 - start))) * strength) if axis == "y" else int(max(0, 1 - i / (n * start)) * strength)
        g.putpixel((0, i) if axis == "y" else (i, 0), v)
    blk = Image.new("RGBA", (w, h), (*SUMI, 255))
    blk.putalpha(g.resize((w, h)))
    im.alpha_composite(blk)


def grid(im, items, cards, top, cw, gap, cols=3, rowgap=50):
    ch = round(cw * 7 / 5)
    for i, it in enumerate(items):
        r, c = divmod(i, cols)
        in_row = min(cols, len(items) - r * cols)
        x0 = (im.width - (in_row * cw + (in_row - 1) * gap)) / 2
        t = tile(it, cards, cw, round(ch * 1.12))
        shadow(im, t, x0 + c * (cw + gap) + (cw - t.width) / 2, top + r * (ch + rowgap) + (ch - t.height) / 2)


def fan(im, items, cards, cx, cy, w, step):
    n = len(items)
    for i, it in enumerate(items):
        k = i - (n - 1) / 2
        t = tile(it, cards, w, round(w * 1.55)).rotate(-k * 7, resample=Image.BICUBIC, expand=True)
        shadow(im, t, cx + k * step - t.width / 2, cy + abs(k) * 16 - t.height / 2, 18, 170, (4, 12))


def url_text(j):
    return ("jonin.cards/@" + j["handle"]).upper()


# ---------------------------------------------------------------- Story images (1080x1920)

W, H = 1080, 1920


def story_a(j, cards):
    sc = (j.get("showcase") or [])[:6]
    im = art_bg(sc[0] if sc else None, cards, W, H, 120)
    fade(im, "y", .55)
    d = ImageDraw.Draw(im)
    f = BARLOW(34, 700)
    d.rounded_rectangle((72, 88, 72 + twidth(d, "MY COLLECTION", f, 3) + 48, 148), 30, fill=SHU)
    tracked(d, 96, 130, "MY COLLECTION", f, (26, 12, 6), 3)
    logo(im, W - 72, 84, 50, "r")
    rows = (len(sc) + 2) // 3
    grid(im, sc, cards, 230 if rows == 2 else 470, 300, 34)
    d = ImageDraw.Draw(im)
    name = "@" + j["handle"]
    d.text((72, 1440), name, font=shrink(d, name, BALOO, 120, W - 144), fill=INK, anchor="ls")
    tracked(d, 74, 1510, "   ·   ".join(f"{v} {l}" for v, l in stats(j)), BARLOW(46, 700), SHU, 3)
    d.line((72, 1580, W - 72, 1580), fill=(255, 255, 255, 40), width=2)
    u = url_text(j)
    tracked(d, 72, 1700, u, shrink(d, u, lambda s: BARLOW(s, 700), 54, W - 144, 3), INK, 3)
    tracked(d, 72, 1770, (j.get("title") or "Naruto CCG collection").upper(), BARLOW(34, 500), GOLD if j.get("title") else MUTE, 4)
    return im


def story_b(j, cards):
    sc = (j.get("showcase") or [])[:6]
    im = Image.new("RGBA", (W, H), (*SUMI, 255))
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((W * .5 - 700, 420, W * .5 + 700, 1500), fill=(*SHU, 70))
    im.alpha_composite(glow.filter(ImageFilter.GaussianBlur(220)))
    d = ImageDraw.Draw(im)
    d.rectangle((36, 36, W - 37, H - 37), outline=SHU, width=3)
    logo(im, W / 2, 96, 46, "m")
    d.text((W / 2, 330), j["handle"], font=shrink(d, j["handle"], MINCHO, 118, W - 160), fill=INK, anchor="ms")
    tracked(d, W / 2, 392, (j.get("title") or "Naruto CCG collection").upper(), BARLOW(34, 600), GOLD if j.get("title") else SHU, 6, "ms")
    rows = (len(sc) + 2) // 3
    grid(im, sc, cards, 470 if rows == 2 else 700, 290, 40)
    d = ImageDraw.Draw(im)
    st = stats(j)
    colw = (W - 160) / max(1, len(st))
    for i, (v, l) in enumerate(st):
        cx = 80 + colw * (i + .5)
        d.text((cx, 1560), v, font=MINCHO(92), fill=INK, anchor="ms")
        tracked(d, cx, 1612, l, BARLOW(30, 600), MUTE, 4, "ms")
        if i:
            d.line((80 + colw * i, 1490, 80 + colw * i, 1610), fill=(70, 60, 56), width=2)
    u = url_text(j)
    f = shrink(d, u, lambda s: BARLOW(s, 700), 46, W - 220, 2.5)
    tw = twidth(d, u, f, 2.5)
    d.rectangle((W / 2 - tw / 2 - 36, 1690, W / 2 + tw / 2 + 36, 1770), fill=SHU)
    tracked(d, W / 2, 1746, u, f, ONSHU, 2.5, "ms")
    return im


def story_c(j, cards):
    sc = (j.get("showcase") or [])[:6]
    hero = sc[0] if sc else None
    im = art_bg(hero, cards, W, H, 95)
    d = ImageDraw.Draw(im)
    logo(im, W / 2, 90, 48, "m")
    if hero:
        t = tile(hero, cards, 600, 820)
        halo = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ImageDraw.Draw(halo).rounded_rectangle(((W - t.width) / 2 - 30, 230, (W + t.width) / 2 + 30, 250 + t.height + 30), 60, fill=(255, 255, 255, 60))
        im.alpha_composite(halo.filter(ImageFilter.GaussianBlur(60)))
        shadow(im, t, (W - t.width) / 2, 250 + (820 - t.height) / 2, 40, 220, (0, 30))
    rest = sc[1:6]
    cw, gap = 168, 22
    x0 = (W - (len(rest) * cw + max(0, len(rest) - 1) * gap)) / 2
    for i, it in enumerate(rest):
        tt = tile(it, cards, cw, round(cw * 1.4 * 1.12))
        shadow(im, tt, x0 + i * (cw + gap) + (cw - tt.width) / 2, 1110 + (round(cw * 1.4) - tt.height) / 2, 16, 170, (0, 10))
    d = ImageDraw.Draw(im)
    hs = j["handle"].upper()
    tracked(d, W / 2, 1500, hs, shrink(d, hs, lambda s: BARLOW(s, 700), 128, W - 140, 4), INK, 4, "ms")
    tracked(d, W / 2, 1572, "  ·  ".join(f"{v} {l}" for v, l in stats(j)), BARLOW(42, 600), GOLD, 3, "ms")
    u = url_text(j)
    f = shrink(d, u, lambda s: BARLOW(s, 700), 46, W - 240, 2.5)
    tw = twidth(d, u, f, 2.5)
    d.rounded_rectangle((W / 2 - tw / 2 - 44, 1680, W / 2 + tw / 2 + 44, 1770), 45, fill=SHU)
    tracked(d, W / 2, 1741, u, f, ONSHU, 2.5, "ms")
    return im


# ---------------------------------------------------------------- link previews (1200x630)

OW, OH = 1200, 630


def og_a(j, cards):
    sc = (j.get("showcase") or [])[:5]
    im = art_bg(sc[0] if sc else None, cards, OW, OH, 140)
    fade(im, "x", .62, 200)
    if sc:
        fan(im, sc, cards, 945, 330, 185, 76)
    d = ImageDraw.Draw(im)
    logo(im, 64, 56, 40)
    name = "@" + j["handle"]
    d.text((62, 300), name, font=shrink(d, name, BALOO, 96, 520 if sc else 1070), fill=INK, anchor="ls")
    tracked(d, 64, 360, "   ·   ".join(f"{v} {l}" for v, l in stats(j)), BARLOW(36, 700), SHU, 2.5)
    u = url_text(j)
    tracked(d, 64, 560, u, shrink(d, u, lambda s: BARLOW(s, 700), 38, 560, 2.5), INK, 2.5)
    return im


def og_b(j, cards):
    sc = (j.get("showcase") or [])[:5]
    im = Image.new("RGBA", (OW, OH), (*SUMI, 255))
    glow = Image.new("RGBA", (OW, OH), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((620, -100, 1300, 760), fill=(*SHU, 80))
    im.alpha_composite(glow.filter(ImageFilter.GaussianBlur(160)))
    d = ImageDraw.Draw(im)
    d.rectangle((22, 22, OW - 23, OH - 23), outline=SHU, width=3)
    if sc:
        fan(im, sc, cards, 945, 325, 185, 76)
    d = ImageDraw.Draw(im)
    logo(im, 70, 62, 38)
    d.text((68, 290), j["handle"], font=shrink(d, j["handle"], MINCHO, 88, 520 if sc else 1060), fill=INK, anchor="ls")
    tracked(d, 72, 340, (j.get("title") or "Naruto CCG collection").upper(), BARLOW(28, 600), GOLD if j.get("title") else SHU, 5)
    x = 72
    for v, l in stats(j):
        d.text((x, 450), v, font=MINCHO(58), fill=INK, anchor="ls")
        tracked(d, x + 2, 486, l, BARLOW(22, 600), MUTE, 3)
        x += max(150, d.textlength(v, font=MINCHO(58)) + 40)
    u = url_text(j)
    f = shrink(d, u, lambda s: BARLOW(s, 700), 32, 500, 2)
    tw = twidth(d, u, f, 2)
    d.rectangle((70, 520, 70 + tw + 44, 578), fill=SHU)
    tracked(d, 92, 560, u, f, ONSHU, 2)
    return im


def og_c(j, cards):
    sc = (j.get("showcase") or [])[:5]
    hero = sc[0] if sc else None
    im = art_bg(hero, cards, OW, OH, 100)
    if hero:
        t = tile(hero, cards, 400, 540)
        halo = Image.new("RGBA", (OW, OH), (0, 0, 0, 0))
        ImageDraw.Draw(halo).rounded_rectangle((950 - t.width / 2 - 25, (OH - t.height) / 2 - 25, 950 + t.width / 2 + 25, (OH + t.height) / 2 + 15), 50, fill=(255, 255, 255, 60))
        im.alpha_composite(halo.filter(ImageFilter.GaussianBlur(50)))
        shadow(im, t, 950 - t.width / 2, (OH - t.height) / 2 - 8, 30, 220, (0, 20))
    d = ImageDraw.Draw(im)
    logo(im, 64, 56, 40)
    hs = j["handle"].upper()
    tracked(d, 64, 300, hs, shrink(d, hs, lambda s: BARLOW(s, 700), 104, 640 if hero else 1070, 3), INK, 3)
    tracked(d, 66, 360, "  ·  ".join(f"{v} {l}" for v, l in stats(j)), BARLOW(36, 600), GOLD, 2.5)
    u = url_text(j)
    f = shrink(d, u, lambda s: BARLOW(s, 700), 34, 600, 2)
    tw = twidth(d, u, f, 2)
    d.rounded_rectangle((62, 510, 62 + tw + 56, 576), 33, fill=SHU)
    tracked(d, 90, 555, u, f, ONSHU, 2)
    return im


DRAW = {"A": (og_a, story_a), "B": (og_b, story_b), "C": (og_c, story_c)}


def draw_og(j, cards, style=DEFAULT_STYLE):
    return DRAW[style][0](j, cards).convert("RGB")


def draw_story(j, cards, style=DEFAULT_STYLE):
    return DRAW[style][1](j, cards).convert("RGB")


def png(im):
    b = io.BytesIO()
    im.save(b, "PNG", optimize=False)
    return b.getvalue()


def thumb(im):
    b = io.BytesIO()
    im.resize((270, 480), Image.LANCZOS).save(b, "JPEG", quality=82)
    return b.getvalue()


# ---------------------------------------------------------------- run

def main():
    local = "--local" in sys.argv
    import supa  # noqa: E402  (needs env)
    data = json.load(open(os.path.join(ROOT, "cards.json")))
    cards = {f"{c['s']}:{c['n']}": c for c in data["cards"]}
    SETS.update({s["id"]: s for s in data.get("sets", [])})
    try:
        PART.update(json.load(open(os.path.join(ROOT, "printing-art.json")))["cards"])
    except Exception as e:
        print("no printing photos:", e)
    with supa.Run("profile_cards") as run:
        jobs = supa.rpc("profile_card_jobs") or []
        todo = [j for j in jobs if local or j["state"] != j.get("drawn_state") or not j.get("keys")][:MAX_PER_RUN]
        if not local:
            import r2
            if todo and not r2.configured():
                print("R2 not configured; skipping", len(todo))
                todo = []
        # Warm the image cache in parallel (most time is downloads).
        urls = {photo_url(it, cards) for j in todo for it in (j.get("showcase") or [])[:6]}
        with ThreadPoolExecutor(8) as ex:
            list(ex.map(card_image, [u for u in urls if u]))
        done = failed = 0
        for j in todo:
            try:
                keys, files = {}, []
                for st in STYLES:
                    h = hashlib.md5((j["state"] + st).encode()).hexdigest()[:8]
                    og, story = draw_og(j, cards, st), draw_story(j, cards, st)
                    k = {"og": f"site/profiles/{j['slug']}-{st}-og-{h}.png", "story": f"site/profiles/{j['slug']}-{st}-story-{h}.png",
                         "thumb": f"site/profiles/{j['slug']}-{st}-thumb-{h}.jpg"}
                    keys[st] = k
                    files += [(k["og"], png(og), "image/png"), (k["story"], png(story), "image/png"), (k["thumb"], thumb(story), "image/jpeg")]
                if local:
                    os.makedirs("profile_cards_out", exist_ok=True)
                    for key, b, _ in files:
                        open(os.path.join("profile_cards_out", f"{j['handle']}-" + key.rsplit("/", 1)[1].split("-", 1)[1]), "wb").write(b)
                else:
                    for key, b, ct in files:
                        r2.put(key, b, ct)
                    supa.upsert("profile_cards", [{"user_id": j["user_id"], "state": j["state"], "keys": keys,
                                                   "og_key": keys[DEFAULT_STYLE]["og"], "story_key": keys[DEFAULT_STYLE]["story"],
                                                   "drawn_at": datetime.now(timezone.utc).isoformat()}], "user_id")
                    old = {j.get("og_key"), j.get("story_key")} | {v for s in (j.get("keys") or {}).values() for v in s.values()}
                    for o in old - {key for key, _, _ in files}:
                        if o:
                            try:
                                r2.client().delete_object(Bucket=r2.bucket(), Key=o)
                            except Exception:
                                pass
                done += 1
            except Exception as e:
                failed += 1
                print("failed:", j.get("handle"), e)
        run.stats = {"sharing": len(jobs), "drawn": done, "failed": failed}
        print(run.stats)


if __name__ == "__main__":
    main()
