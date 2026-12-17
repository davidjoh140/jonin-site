"""Share images for jonin.cards/@handle collection pages (David, Dec 17 2026; db/127).

For every member with sharing on, draws two pictures from their showcase (picked or automatic) and stats:
  * 1200x630  link preview  -> R2 site/profiles/<slug>-og-<hash>.png     (og:image, functions/_middleware.js)
  * 1080x1920 Story image   -> R2 site/profiles/<slug>-story-<hash>.png  (Share panel download)
Only redraws a member when what the pictures show changed (profile_card_jobs().state), so most runs draw nothing.
Runs every 15 minutes in .github/workflows/profile-cards.yml (GitHub Actions, no Claude usage).

    python pipeline/profile_cards.py            # draw what changed
    python pipeline/profile_cards.py --local    # draw everyone into ./profile_cards_out/ (no uploads, no DB writes)

PLACEHOLDER look for David: palette/fonts from the site; fan of 5 cards on the preview, 6-card grid on the Story.
"""
import io
import json
import math
import os
import sys
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor

import requests
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "public")
FONT_B = os.path.join(HERE, "fonts", "Baloo2.ttf")
FONT_I = os.path.join(HERE, "fonts", "Inter.ttf")
BG, PANEL, INK, MUTE, ACC, GOLD = (21, 18, 15), (30, 26, 22), (247, 241, 227), (189, 178, 162), (224, 96, 63), (232, 190, 92)
FOILS = {"Diamond foil", "Prism foil", "Wavy foil", "Spiral foil", "Super Rare", "Alt Art /20", "1st Place prize",
         "Shonen Jump Championship prize", "Black & Gold foil", "Flat foil"}
MAX_PER_RUN = 60


def font(path, size, weight):
    f = ImageFont.truetype(path, size)
    try:
        f.set_variation_by_name(weight)
    except Exception:
        pass
    return f


def fit(draw, text, path, weight, size, max_w, min_size=24):
    while size > min_size:
        f = font(path, size, weight)
        if draw.textlength(text, font=f) <= max_w:
            return f
        size -= 2
    return font(path, min_size, weight)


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


def rounded(im, radius):
    mask = Image.new("L", im.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, im.size[0] - 1, im.size[1] - 1), radius, fill=255)
    out = im.convert("RGBA")
    out.putalpha(mask)
    return out


def sheen(im, printing):
    """A light diagonal shine on foils, so they read as foil in a flat picture."""
    if printing not in FOILS:
        return im
    w, h = im.size
    band = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(band)
    for i in range(-h, w, 3):
        t = (i + h) / (w + h)
        a = int(110 * math.exp(-((t - 0.45) ** 2) / 0.006)) + int(60 * math.exp(-((t - 0.7) ** 2) / 0.003))
        if a:
            d.line([(i, h), (i + h, 0)], fill=a, width=3)
    tint = {"Prism foil": (255, 170, 230), "Alt Art /20": (255, 170, 230), "Diamond foil": (190, 230, 255),
            "Wavy foil": (170, 210, 255)}.get(printing, (255, 230, 170))
    glow = Image.new("RGB", (w, h), tint)
    return Image.composite(glow, im, band.filter(ImageFilter.GaussianBlur(2)).point(lambda v: v * 0.55))


PART = {}


def card_tile(item, cards, w):
    """One showcase card (or slab) as an RGBA image of width w, showing the printing the member has when there's a
    photo of it (public/printing-art.json, Dec 17 2026)."""
    c = cards.get(item["card_id"])
    pa = PART.get(item["card_id"], {}).get(item.get("printing") or "", {})
    src = card_image(pa.get("i") or (c and (c.get("img") or c.get("th"))))
    h = round(w * 7 / 5)
    if src is None:
        im = Image.new("RGB", (w, h), PANEL)
    else:
        im = src.resize((w, h), Image.LANCZOS)
    im = sheen(im, item.get("printing") or "")
    if not item.get("grader"):
        return rounded(im, max(6, w // 18))
    # Slab: clear case with a label band on top, grade on the right.
    pad, lab = max(8, w // 16), round(w * 0.3)
    slab = Image.new("RGBA", (w + pad * 2, h + lab + pad * 3), (0, 0, 0, 0))
    d = ImageDraw.Draw(slab)
    d.rounded_rectangle((0, 0, slab.size[0] - 1, slab.size[1] - 1), max(10, w // 14), fill=(214, 218, 224, 235), outline=(255, 255, 255, 255), width=2)
    d.rounded_rectangle((pad, pad, slab.size[0] - pad - 1, pad + lab), max(6, w // 30), fill=(250, 250, 250, 255))
    red = (196, 30, 40) if item["grader"] == "PSA" else (30, 30, 30)
    gf = font(FONT_B, round(lab * 0.62), "ExtraBold")
    nf = font(FONT_I, round(lab * 0.22), "Bold")
    d.text((pad * 2, pad + lab * 0.18), item["grader"], font=nf, fill=red)
    d.text((pad * 2, pad + lab * 0.5), (c or {}).get("name", "")[:22], font=nf, fill=(40, 40, 40))
    grade = str(item.get("grade") or "")
    d.text((slab.size[0] - pad * 2 - d.textlength(grade, font=gf), pad + lab * 0.08), grade, font=gf, fill=(20, 20, 20))
    slab.alpha_composite(rounded(im, 4), (pad, lab + pad * 2))
    return slab


def shadowed(base, tile, xy, angle=0):
    t = tile.rotate(angle, resample=Image.BICUBIC, expand=True) if angle else tile
    m = 30
    mask = Image.new("L", (t.size[0] + m * 2, t.size[1] + m * 2), 0)
    mask.paste(t.getchannel("A").point(lambda v: int(v * 0.6)), (m, m))
    sh = Image.new("RGBA", mask.size, (0, 0, 0, 255))
    sh.putalpha(mask.filter(ImageFilter.GaussianBlur(14)))
    x, y = int(xy[0] - t.size[0] / 2), int(xy[1] - t.size[1] / 2)
    base.alpha_composite(sh, (max(0, x + 6 - m), max(0, y + 14 - m)))
    base.alpha_composite(t, (x, y))


def background(w, h):
    im = Image.new("RGB", (w, h), BG)
    glow = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(glow)
    r = max(w, h) * 0.55
    d.ellipse((w * 0.72 - r, h * 0.45 - r, w * 0.72 + r, h * 0.45 + r), fill=(84, 36, 24))
    im = Image.blend(im, glow.filter(ImageFilter.GaussianBlur(max(w, h) // 5)), 0.85)
    return im.convert("RGBA")


def logo(base, x, y, size):
    try:
        mark = Image.open(os.path.join(ROOT, "logo-mark.png")).convert("RGBA")
        mh = size
        mark = mark.resize((round(mark.size[0] * mh / mark.size[1]), mh), Image.LANCZOS)
        base.alpha_composite(mark, (x, y))
        x += mark.size[0] + size // 5
    except Exception:
        pass
    ImageDraw.Draw(base).text((x, y - size * 0.12), "JONIN", font=font(FONT_B, size, "ExtraBold"), fill=INK)


def pill(draw, xy, text, f, fill, ink, pad=(18, 8)):
    x, y = xy
    tw = draw.textlength(text, font=f)
    a, dsc = f.getmetrics()
    draw.rounded_rectangle((x, y, x + tw + pad[0] * 2, y + a + dsc + pad[1] * 2 - 6), (a + dsc) // 2 + pad[1], fill=fill)
    draw.text((x + pad[0], y + pad[1] - 4), text, font=f, fill=ink)
    return x + tw + pad[0] * 2


def stats_line(j):
    bits = []
    if j.get("cards"):
        bits.append(f"{j['cards']:,} cards")
    if j.get("foils"):
        bits.append(f"{j['foils']:,} foils")
    if j.get("slabs"):
        bits.append(f"{j['slabs']:,} slab" + ("s" if j["slabs"] != 1 else ""))
    return "  ·  ".join(bits)


def draw_og(j, cards):
    W, H = 1200, 630
    im = background(W, H)
    d = ImageDraw.Draw(im)
    logo(im, 64, 56, 44)
    sc = (j.get("showcase") or [])[:5]
    # Fan of up to 5 cards on the right.
    n = len(sc)
    cx, cy = 880, 340
    for i, it in enumerate(sc):
        k = i - (n - 1) / 2
        tile = card_tile(it, cards, 190)
        shadowed(im, tile, (cx + k * 92, cy + abs(k) * 18), angle=-k * 7)
    # Text on the left.
    left_w = 520 if n else 1070
    f = fit(d, j["handle"], FONT_B, "ExtraBold", 92, left_w)
    d.text((64, 150), j["handle"], font=f, fill=INK)
    y = 150 + f.getmetrics()[0] + f.getmetrics()[1] - 6
    d.text((66, y), "Naruto CCG collection", font=font(FONT_I, 30, "SemiBold"), fill=MUTE)
    y += 58
    x = 64
    if j.get("title"):
        x = pill(d, (x, y), j["title"], font(FONT_I, 24, "Bold"), GOLD, (40, 28, 6)) + 12
    if j.get("badge") == "founding":
        pill(d, (x, y), "★ Founding member", font(FONT_I, 24, "Bold"), (70, 52, 20), GOLD)
    y += 74 if (j.get("title") or j.get("badge") == "founding") else 6
    d.text((66, y), stats_line(j), font=font(FONT_I, 28, "Medium"), fill=INK)
    d.text((66, H - 86), f"jonin.cards/@{j['handle']}", font=font(FONT_I, 30, "Bold"), fill=ACC)
    return im.convert("RGB")


def draw_story(j, cards):
    W, H = 1080, 1920
    im = background(W, H)
    d = ImageDraw.Draw(im)
    lw = d.textlength("JONIN", font=font(FONT_B, 56, "ExtraBold")) + 80
    logo(im, int((W - lw) / 2), 110, 56)
    f = fit(d, j["handle"], FONT_B, "ExtraBold", 120, W - 140)
    tw = d.textlength(j["handle"], font=f)
    d.text(((W - tw) / 2, 230), j["handle"], font=f, fill=INK)
    sub = "Naruto CCG collection"
    sf = font(FONT_I, 38, "SemiBold")
    d.text(((W - d.textlength(sub, font=sf)) / 2, 395), sub, font=sf, fill=MUTE)
    if j.get("title"):
        pf = font(FONT_I, 34, "Bold")
        pw = d.textlength(j["title"], font=pf) + 44
        pill(d, ((W - pw) / 2, 462), j["title"], pf, GOLD, (40, 28, 6), pad=(22, 10))
    sc = (j.get("showcase") or [])[:6]
    cols, cw, gap = 3, 280, 40
    rows = max(1, math.ceil(len(sc) / cols))
    top = 600 if rows == 2 else 760
    for i, it in enumerate(sc):
        r, c = divmod(i, cols)
        in_row = min(cols, len(sc) - r * cols)
        x0 = (W - (in_row * cw + (in_row - 1) * gap)) / 2
        tile = card_tile(it, cards, cw if not it.get("grader") else cw - 40)
        shadowed(im, tile, (x0 + c * (cw + gap) + cw / 2, top + r * 470 + 210))
    st = stats_line(j)
    stf = font(FONT_I, 40, "Medium")
    d.text(((W - d.textlength(st, font=stf)) / 2, 1585), st, font=stf, fill=INK)
    url = f"jonin.cards/@{j['handle']}"
    uf = fit(d, url, FONT_I, "Bold", 44, W - 200)
    uw = d.textlength(url, font=uf) + 72
    pill(d, ((W - uw) / 2, 1680), url, uf, ACC, (255, 255, 255), pad=(36, 18))
    return im.convert("RGB")


def png(im):
    b = io.BytesIO()
    im.save(b, "PNG", optimize=False)
    return b.getvalue()


def main():
    local = "--local" in sys.argv
    import supa  # noqa: E402  (needs env)
    cards = {f"{c['s']}:{c['n']}": c for c in json.load(open(os.path.join(ROOT, "cards.json")))["cards"]}
    try:
        PART.update(json.load(open(os.path.join(ROOT, "printing-art.json")))["cards"])
    except Exception as e:
        print("no printing photos:", e)
    with supa.Run("profile_cards") as run:
        jobs = supa.rpc("profile_card_jobs") or []
        todo = [j for j in jobs if local or j["state"] != j.get("drawn_state")][:MAX_PER_RUN]
        if not local:
            import r2
            if todo and not r2.configured():
                print("R2 not configured; skipping", len(todo))
                todo = []
        # Warm the image cache in parallel (most time is downloads).
        urls = {PART.get(it["card_id"], {}).get(it.get("printing") or "", {}).get("i") or (cards.get(it["card_id"]) or {}).get("img")
                for j in todo for it in (j.get("showcase") or [])[:6]}
        with ThreadPoolExecutor(8) as ex:
            list(ex.map(card_image, [u for u in urls if u]))
        done = failed = 0
        for j in todo:
            try:
                og, story = png(draw_og(j, cards)), png(draw_story(j, cards))
                h = j["state"][:8]
                if local:
                    os.makedirs("profile_cards_out", exist_ok=True)
                    open(f"profile_cards_out/{j['handle']}-og.png", "wb").write(og)
                    open(f"profile_cards_out/{j['handle']}-story.png", "wb").write(story)
                else:
                    ok, sk = f"site/profiles/{j['slug']}-og-{h}.png", f"site/profiles/{j['slug']}-story-{h}.png"
                    r2.put(ok, og, "image/png")
                    r2.put(sk, story, "image/png")
                    supa.upsert("profile_cards", [{"user_id": j["user_id"], "state": j["state"], "og_key": ok,
                                                   "story_key": sk, "drawn_at": datetime.now(timezone.utc).isoformat()}], "user_id")
                    for old in (j.get("og_key"), j.get("story_key")):
                        if old and old not in (ok, sk):
                            try:
                                r2.client().delete_object(Bucket=r2.bucket(), Key=old)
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
