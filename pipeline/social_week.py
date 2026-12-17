"""Weekly social posts for @jonin.cards Instagram + the Jonin Cards Facebook Page (David, Dec 9 2026).

No Claude in the loop. Every Sunday the "Social week" workflow builds next week's posts from site data and emails David:
    python pipeline/social_week.py build [YYYY-MM-DD] [--notify]   (Monday of the week; blank = the coming Monday)
David reviews each post in Jonin Hub → Overview → Social posts (or https://jonin.cards/admin/social/):
Approve / Skip / edit caption / Replace photo.
Every 15 minutes the workflow redraws posts whose photo he replaced, then posts approved posts that are due:
    python pipeline/social_week.py tick [--dry-run]
    python pipeline/social_week.py check        does META_TOKEN reach the Page and Instagram? Posts nothing.
State lives in Supabase (social_weeks, social_posts, social_photos; db/114). Pictures go to public/social/<Monday>/.

Look (David approved Dec 9, "V1"): the slab or card big on a blurred backdrop of its own art, a coloured post-type
label top left, the Jonin logo top right, the price in Baloo 2 ExtraBold and details in Barlow Condensed capitals.
Photos (David, Dec 9): only cleaned-up slab photos (slab_tiles.py status ok), his own uploads, or the site's card
scans; never crops of eBay photos. A graded post with no slab photo falls back to the card scan and is marked
"needs photo" so he can find one. Nothing posts until he approves it.

Schedule (David left it to Claude, Dec 9; PLACEHOLDERS he can change): 5 posts a week at 7pm New York.
    Mon  weekly market report carousel (once he has approved the report itself)
    Tue  new sale: the biggest sale of the past week
    Thu  spotlight, rotating weekly: grail, rookie (a character's first card), art, character
    Fri  sold vs listed: a recent graded sale next to the cheapest copy for sale now
    Sun  rotating weekly: vote, guide/news, most valuable
Facebook groups and Reddit can't be posted to by any tool, so each week also gets a copy-paste pack for those.
"""
import datetime
import io
import json
import os
import pathlib
import re
import sys
import time

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = pathlib.Path(__file__).resolve().parent
PUBLIC = HERE.parent / 'public'
FONTS = HERE / 'fonts'
SITE = 'https://jonin.cards'
TZ_OFFSET = -5                 # New York, standard time (PLACEHOLDER: no DST handling; posts shift 1h in summer)
POST_AT = '19:00'              # PLACEHOLDER: 7pm New York
SLOTS = [('mon', 'report'), ('tue', 'new_sale'), ('thu', 'spotlight'), ('fri', 'new_sale'), ('sun', 'rotating')]
# David, Dec 17: no automated price posts except significant sales. Sold vs listed is off (Post styles in the Hub).
# A sale is significant if it is $5,000+, OR a new record for that card + grade, OR one of the week's top 2 sales.
# Up to 2 new-sale posts a week (Tue + Fri): records and $5k+ sales first, then the biggest.
BIG_SALE = 5000
TOP_SALES = 2
RECORD_MIN = 500             # PLACEHOLDER: a new record only counts at $500+ (skips $50 cards beating $40)
# Only kinds whose style David approved in Jonin Hub -> Post styles (social_templates) are built; 'off' or 'review' are left out.
SPOTLIGHTS = ['grail', 'rookie', 'art', 'character']        # Thursday, one per week in turn
SUNDAYS = ['vote', 'guide', 'most_valuable']                # Sunday, one per week in turn
REPEAT_WEEKS = 8               # PLACEHOLDER: a card or character isn't featured again within 8 weeks
GRAIL_MIN = 2000               # PLACEHOLDER: a grail's best sale is at least $2,000
SOLD_LISTED_MIN = 200          # PLACEHOLDER: sold-vs-listed sales of at least $200, sold in the last 30 days
REPORT_GRACE_DAYS = 2          # the Monday report post waits up to 2 days for the report's approval, then drops
MAX_TRIES = 5                  # failed posts retry every run, up to 5 tries
MIN_SIDE = 500                 # photos smaller than this (px) look soft on Instagram and aren't used
HASHTAGS = '#narutoccg #narutocards #bandai #narutocardgame #tcgcollector #psa'   # PLACEHOLDER
GRAPH = 'https://graph.facebook.com/v23.0'

W, H, M = 1080, 1350, 64
INK, MUTE, DARK, EMPTY = (255, 246, 234), (214, 200, 184), (26, 15, 2), (40, 34, 46)
COLORS = {'new_sale': (255, 138, 31), 'sold_listed': (127, 178, 255), 'grail': (232, 180, 80),
          'rookie': (127, 203, 107), 'art': (244, 143, 177), 'character': (255, 138, 31),
          'most_valuable': (232, 180, 80), 'vote': (196, 150, 255), 'guide': (143, 184, 207)}
LABELS = {'new_sale': 'NEW SALE', 'sold_listed': 'SOLD VS LISTED', 'grail': 'GRAIL', 'rookie': 'ROOKIE CARD',
          'art': 'ART SPOTLIGHT', 'character': 'CHARACTER SPOTLIGHT', 'most_valuable': 'MOST VALUABLE',
          'vote': 'COMMUNITY VOTE', 'guide': 'GUIDE'}


# ---------- small helpers

def money(v):
    v = float(v)
    return f'${v:,.0f}' if v >= 100 or v == int(v) else f'${v:,.2f}'


def nice_date(s):
    d = datetime.date.fromisoformat(str(s)[:10])
    return f'{d:%b} {d.day}, {d.year}'


def grade_key(x):
    gr = (x or {}).get('grader') or 'Raw'
    return '' if gr == 'Raw' else f"{gr} {x.get('grade') or ''}".strip()


def version(x):
    import export_cards as X
    return X.version_label(x)


def caps(s):
    return (s or '').upper().replace(' · ', '  ·  ')


def card_url(key):
    s, n = key.split(':', 1)
    return f'{SITE}/card/{s}-{n}/'.lower()


def load_cards():
    d = json.loads((PUBLIC / 'cards.json').read_text())
    sets = {x['id']: x for x in d['sets']} if isinstance(d['sets'], list) else d['sets']
    return {c['s'] + ':' + c['n']: c for c in d['cards']}, sets


# ---------- fonts and drawing

def BALOO(s):
    return ImageFont.truetype(str(FONTS / 'Baloo2-ExtraBold.woff'), s)


def BARLOW(s, w=700):
    return ImageFont.truetype(str(FONTS / f'BarlowCondensed-{w}.woff'), s)


def twidth(d, text, f, track):
    return sum(d.textlength(c, font=f) for c in text) + track * (len(text) - 1)


def tracked(d, x, y, text, f, fill, track=2.5, anchor='ls'):
    """Capitals with letter spacing (PIL has none). anchor ls = left baseline, rs = right, ms = centre."""
    w = twidth(d, text, f, track)
    if anchor == 'rs':
        x -= w
    elif anchor == 'ms':
        x -= w / 2
    for c in text:
        d.text((x, y), c, font=f, fill=fill, anchor='ls')
        x += d.textlength(c, font=f) + track
    return w


def fit_text(d, text, f, width, track=2.5):
    while text and twidth(d, text, f, track) > width:
        text = text[:-2].rstrip() + '…'
    return text


def fit_font(d, text, size, width, make=None):
    make = make or BALOO
    f = make(size)
    while d.textlength(text, font=f) > width and size > 30:
        size -= 4
        f = make(size)
    return f


def fit_h(im, h):
    return im.resize((max(1, int(im.width * h / im.height)), h), Image.LANCZOS)


def fit_box(im, w, h):
    s = min(w / im.width, h / im.height)
    return im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS)


def cover(im, w, h):
    s = max(w / im.width, h / im.height)
    im = im.resize((int(im.width * s) + 1, int(im.height * s) + 1), Image.LANCZOS)
    x, y = (im.width - w) // 2, (im.height - h) // 2
    return im.crop((x, y, x + w, y + h))


def rounded(im, r=18):
    mask = Image.new('L', im.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, im.width - 1, im.height - 1), r, fill=255)
    o = im.convert('RGBA')
    o.putalpha(mask)
    return o


def paste(base, im, x, y, r=18):
    t = rounded(im, r)
    sh = Image.new('RGBA', base.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle((x + 6, y + 18, x + t.width + 6, y + t.height + 18), 24, fill=(0, 0, 0, 170))
    base.alpha_composite(sh.filter(ImageFilter.GaussianBlur(40)))
    base.alpha_composite(t, (x, y))


def canvas(backdrop, label, color, fade=0.55, dark=110):
    """Blurred backdrop from the picture's own art, darkened toward the bottom; label pill + logo on top."""
    b = backdrop or Image.new('RGB', (600, 1000), EMPTY)
    art = b.crop((int(b.width * .12), int(b.height * .3), int(b.width * .88), int(b.height * .9)))
    img = cover(art, W, H).filter(ImageFilter.GaussianBlur(42)).convert('RGBA')
    img.alpha_composite(Image.new('RGBA', (W, H), (10, 8, 14, dark)))
    g = Image.new('L', (1, H))
    for y in range(H):
        g.putpixel((0, y), int(max(0, (y - H * fade) / (H * (1 - fade))) * 235))
    blk = Image.new('RGBA', (W, H), (8, 6, 10, 255))
    blk.putalpha(g.resize((W, H)))
    img.alpha_composite(blk)
    d = ImageDraw.Draw(img)
    f = BARLOW(30, 700)
    d.rounded_rectangle((M, M, M + twidth(d, label, f, 3) + 44, M + 54), 27, fill=color)
    tracked(d, M + 22, M + 39, label, f, DARK, 3)
    size = 44                     # the site logo: card mark 1.3em tall + JONIN in Baloo 2 800, .22em apart
    fb = BALOO(size)
    mark = fit_h(Image.open(PUBLIC / 'logo-mark.png').convert('RGBA'), int(size * 1.3))
    x = int(W - M - d.textlength('JONIN', font=fb) - mark.width - size * 0.22)
    img.alpha_composite(mark, (x, M - 4))
    d.text((x + mark.width + size * 0.22, M - 4 + mark.height / 2), 'JONIN', font=fb, fill=INK, anchor='lm')
    return img, d


def footer(d, color):
    tracked(d, W - M, 1276, 'JONIN.CARDS', BARLOW(30, 700), color, 2.5, 'rs')


# ---------- photos

_IMG = {}


def load_image(src):
    """A PIL image from a site path (/img/...), a local path or an https URL; None if missing or too small."""
    if not src:
        return None
    if src in _IMG:
        return _IMG[src]
    im = None
    try:
        if src.startswith('/'):
            p = PUBLIC / src.lstrip('/')
            if p.exists():
                im = Image.open(p).convert('RGB')
        elif src.startswith('https://'):
            import requests
            r = requests.get(src, timeout=30)
            r.raise_for_status()
            im = Image.open(io.BytesIO(r.content)).convert('RGB')
    except Exception as e:
        print('image skipped:', src, e)
    if im is not None and max(im.size) < MIN_SIDE:
        print('image too small:', src, im.size)
        im = None
    _IMG[src] = im
    return im


class Photos:
    """Which picture to use for a card: David's upload > a cleaned-up slab photo > the site's card scan."""

    def __init__(self, sales, cards, uploads):
        self.cards = cards
        self.uploads = uploads                     # {(card_id, grade_key): url}
        tp = HERE / 'slab_tiles.json'
        tiles = json.loads(tp.read_text()) if tp.exists() else {}
        self.by_sale = {}
        for p in (PUBLIC / 'img' / 'sales').glob('*.jpg'):
            m = re.search(r'-(\d+)\.jpg$', p.name)
            if m and tiles.get(p.name, {}).get('status') == 'ok':
                self.by_sale[int(m.group(1))] = f'/img/sales/{p.name}'
        self.by_grade = {}
        for x in sorted(sales, key=lambda x: str(x.get('sold_at')), reverse=True):
            if x.get('id') in self.by_sale:
                self.by_grade.setdefault((x['card_id'], grade_key(x)), self.by_sale[x['id']])

    def slab(self, card_id, gk, sale_id=None):
        if (card_id, gk) in self.uploads:
            return self.uploads[(card_id, gk)]
        return self.by_sale.get(sale_id) or self.by_grade.get((card_id, gk))

    def scan(self, card_id):
        if (card_id, '') in self.uploads:
            return self.uploads[(card_id, '')]
        img = (self.cards.get(card_id) or {}).get('img') or ''
        if img.startswith('https://'):        # the site's full scan (R2)
            return img
        s, n = card_id.split(':', 1)
        return f'/scans/{s}/{n}.webp' if (PUBLIC / 'scans' / s / f'{n}.webp').exists() else None

    def best(self, card_id, gk='', sale_id=None):
        """(picture, needs_photo). A graded post shown with a card scan needs a photo."""
        if gk:
            src = self.slab(card_id, gk, sale_id)
            if src:
                return src, False
        src = self.scan(card_id)
        return src, bool(gk) or not src


# ---------- pictures for each post type

def pic_hero(photo, label, color, big, line1, line2, name_mode=False):
    """One slab or card, big; a big line (price, or the card name) and two detail lines under it."""
    im = load_image(photo)
    img, d = canvas(im, label, color)
    if im:
        t = fit_box(im, W - 2 * M - 120, 880)
        paste(img, t, (W - t.width) // 2, 140)
    else:
        d.rounded_rectangle((W // 2 - 260, 140, W // 2 + 260, 1020), 18, fill=EMPTY)
        tracked(d, W // 2, 590, 'PHOTO NEEDED', BARLOW(40, 700), MUTE, 3, 'ms')
    if name_mode:
        d.text((M, 1150), big, font=fit_font(d, big, 104, W - 2 * M), fill=INK, anchor='ls')
        tracked(d, M, 1212, fit_text(d, line1, BARLOW(40, 700), W - 2 * M, 1.5), BARLOW(40, 700), color, 1.5)
        tracked(d, M, 1262, fit_text(d, line2, BARLOW(30, 500), W - 2 * M - 220), BARLOW(30, 500), MUTE)
    else:
        d.text((M, 1170), big, font=fit_font(d, big, 140, W - 2 * M), fill=INK, anchor='ls')
        tracked(d, M, 1226, fit_text(d, line1, BARLOW(42, 700), W - 2 * M, 1.5), BARLOW(42, 700), INK, 1.5)
        tracked(d, M, 1276, fit_text(d, line2, BARLOW(30, 500), W - 2 * M - 220), BARLOW(30, 500), MUTE)
    footer(d, color)
    return img


def pic_sold_listed(photo, line1, sold, sold_date, listed, delta):
    color = COLORS['sold_listed']
    im = load_image(photo)
    img, d = canvas(im, LABELS['sold_listed'], color, 0.5)
    if im:
        t = fit_box(im, W - 2 * M - 200, 800)
        paste(img, t, (W - t.width) // 2, 140)
    tracked(d, M, 1012, fit_text(d, line1, BARLOW(40, 700), W - 2 * M, 1.5), BARLOW(40, 700), INK, 1.5)
    cw = (W - 2 * M - 24) // 2
    for i, (lab, val, sub, col) in enumerate([('LAST SOLD', sold, sold_date, INK), ('CHEAPEST LISTED', listed, 'BUY IT NOW ON EBAY', color)]):
        x = M + i * (cw + 24)
        d.rounded_rectangle((x, 1040, x + cw, 1236), 22, fill=(30, 26, 38), outline=(60, 54, 70), width=2)
        tracked(d, x + 28, 1088, lab, BARLOW(28, 700), MUTE)
        d.text((x + 26, 1180), val, font=fit_font(d, val, 96, cw - 52), fill=col, anchor='ls')
        tracked(d, x + 28, 1216, sub, BARLOW(24, 500), MUTE, 2)
    tracked(d, M, 1290, delta, BARLOW(28, 700), color)
    footer(d, color)
    return img


def pic_list(label, color, title, sub, rows):
    """rows: [(photo or None, NAME, detail line, value)] for up to 5 cards."""
    first = next((load_image(r[0]) for r in rows if load_image(r[0])), None)
    img, d = canvas(first, label, color, 0.3, 150)
    d.text((M, 250), title, font=fit_font(d, title, 92, W - 2 * M), fill=INK, anchor='ls')
    tracked(d, M, 300, sub, BARLOW(30, 600), MUTE, 3)
    y, rh, box = 340, 176, 86
    for i, (p, nm, line, val) in enumerate(rows[:5]):
        d.rounded_rectangle((M, y, W - M, y + rh - 16), 20, fill=(22, 18, 26))
        d.text((M + 28, y + rh / 2 - 8), str(i + 1), font=BALOO(64), fill=color if i == 0 else MUTE, anchor='lm')
        tx = M + 86
        im = load_image(p)
        if im:
            t = rounded(fit_box(im, box, rh - 40), 8)
            img.alpha_composite(t, (tx + (box - t.width) // 2, y + 12 + (rh - 40 - t.height) // 2))
        else:
            d.rounded_rectangle((tx, y + 12, tx + box, y + rh - 28), 8, fill=EMPTY)
        tx += box + 28
        fv = BALOO(58)
        room = W - M - 28 - d.textlength(val, font=fv) - 20 - tx
        tracked(d, tx, y + rh / 2 - 10, fit_text(d, nm, BARLOW(38, 700), room, 1.5), BARLOW(38, 700), INK, 1.5)
        tracked(d, tx, y + rh / 2 + 30, fit_text(d, line, BARLOW(24, 500), room, 1.5), BARLOW(24, 500), MUTE, 1.5)
        d.text((W - M - 28, y + rh / 2 - 6), val, font=fv, fill=color if i == 0 else INK, anchor='rm')
        y += rh
    footer(d, color)
    return img


def pic_three(label, color, title, sub, items, cta, cta_sub):
    """items: [(photo, number line, small line)] x3, same size side by side."""
    first = next((load_image(r[0]) for r in items if load_image(r[0])), None)
    img, d = canvas(first, label, color, 0.6, 150)
    d.text((M, 260), title, font=fit_font(d, title, 96, W - 2 * M), fill=INK, anchor='ls')
    tracked(d, M, 312, sub, BARLOW(32, 600), MUTE, 3)
    cw, chh = 296, 414
    gap = (W - 2 * M - 3 * cw) // 2
    for i, (p, num, small) in enumerate(items[:3]):
        x, ty = M + i * (cw + gap), 470
        im = load_image(p)
        if im:
            t = fit_box(im, cw, chh)
            paste(img, t, x + (cw - t.width) // 2, ty + (chh - t.height) // 2, 14)
        else:
            d.rounded_rectangle((x, ty, x + cw, ty + chh), 14, fill=EMPTY)
        d.text((x + cw / 2, ty + chh + 70), f'#{i + 1}', font=BALOO(64), fill=color if i == 0 else INK, anchor='ms')
        tracked(d, x + cw / 2, ty + chh + 112, num, BARLOW(28, 700), INK, 2, 'ms')
        tracked(d, x + cw / 2, ty + chh + 146, small, BARLOW(24, 500), MUTE, 2, 'ms')
    d.text((M, 1190), cta, font=BALOO(72), fill=INK, anchor='ls')
    tracked(d, M, 1262, cta_sub, BARLOW(30, 500), MUTE)
    footer(d, color)
    return img


def save(img, week, slot):
    """public/social/<week>/<slot>-<time>.jpg: a new name per redraw, so no cache shows an old picture."""
    out = PUBLIC / 'social' / week
    out.mkdir(parents=True, exist_ok=True)
    p = out / f'{slot}-{int(time.time() * 1000)}.jpg'
    img.convert('RGB').save(p, quality=90, optimize=True)    # Instagram's API takes JPEG only
    return f'{SITE}/social/{week}/{p.name}'


def preview_b64(url):
    """Small JPEG of a rendered picture as base64, for Jonin Hub (which can only show images stored as data)."""
    import base64
    p = PUBLIC / url.replace(SITE + '/', '', 1)
    im = Image.open(p).convert('RGB').resize((540, 675), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, 'JPEG', quality=80, optimize=True)
    return base64.b64encode(buf.getvalue()).decode()


def render(post, cards, week, slot):
    """Draw a post's picture from its data; returns the image URLs ([] for the report, which uses its own slides)."""
    k, dt = post['kind'], post['data']
    cs = dt.get('cards', [])

    def nm(key):
        c = cards.get(key) or {}
        return c.get('name', key), c.get('n', ''), c.get('r', '')

    if k == 'new_sale':
        c = cs[0]
        name, n, _ = nm(c['card'])
        img = pic_hero(c['photo'], LABELS[k], COLORS[k], money(dt['price']), f'{name.upper()}  ·  {n}',
                       f'{caps(dt["version"])}  ·  SOLD {nice_date(dt["sold"]).upper()}')
    elif k == 'sold_listed':
        c = cs[0]
        name, n, _ = nm(c['card'])
        img = pic_sold_listed(c['photo'], f'{name.upper()}  ·  {n}  ·  {c["grade"]}', money(dt['sold']),
                              nice_date(dt['sold_date']).upper(), money(dt['listed']), dt['delta'])
    elif k == 'spotlight' and dt['spot'] == 'character':
        img = pic_three(LABELS['character'], COLORS['character'], dt['label'], f'{dt["n_cards"]} CARDS  ·  BIGGEST SALES',
                        [(c['photo'], nm(c['card'])[1], money(c['price'])) for c in cs], 'Every card and price',
                        f'{dt["label"].upper()} ON JONIN.CARDS')
    elif k == 'spotlight':
        sp, c = dt['spot'], cs[0]
        name, n, r = nm(c['card'])
        if sp == 'grail':
            line1, line2 = f'{n}  ·  {r.upper()}  ·  TOP SALE {money(dt["price"])}', caps(dt['version'])
        else:
            line1, line2 = dt['line1'], dt['line2']
        img = pic_hero(c['photo'], LABELS[sp], COLORS[sp], name, line1, line2, name_mode=True)
    elif k == 'vote':
        img = pic_three(LABELS[k], COLORS[k], f'Coolest {dt["label"]} card?', 'THE CURRENT TOP 3. DO YOU AGREE?',
                        [(c['photo'], nm(c['card'])[1], f'{c["votes"]} VOTE{"S" if c["votes"] != 1 else ""}') for c in cs],
                        'Cast your 3 votes', 'FREE ACCOUNT  ·  MOVE YOUR VOTES ANYTIME')
    elif k == 'most_valuable':
        img = pic_list(LABELS[k], COLORS[k], f'Top 5 {dt["label"]} cards', 'BY HIGHEST RECORDED SALE',
                       [(c['photo'], nm(c['card'])[0].upper(), f'{nm(c["card"])[1]}  ·  {caps(c["version"])}', money(c['price']))
                        for c in cs])
    elif k == 'guide':
        img = pic_hero(cs[0]['photo'] if cs else None, LABELS[k], COLORS[k], 'New guide', dt['title'].upper(),
                       'READ IT FREE AT JONIN.CARDS', name_mode=True)
    else:
        return []
    return [save(img, week, slot)]


# ---------- choosing what to post

def fetch_sales():
    import reports
    import supa
    rows = supa.select('sales', {'select': 'id,card_id,price,sold_at,status,printing,edition,grader,grade,url,source,external_id,created_at'})
    return reports.counted(rows)


def dated(sales):
    """Private sales entered without their real date don't count as recent (same rule as the weekly report)."""
    import market_week as MW
    return [x for x in sales if not MW.undated_private(x)]


def recent_features(week, weeks=REPEAT_WEEKS):
    """Cards, characters and guides in posts that weren't skipped, over the last few weeks (not the week being built,
    so building a week again doesn't avoid its own earlier picks)."""
    import supa
    since = (datetime.date.fromisoformat(week) - datetime.timedelta(weeks=weeks)).isoformat()
    cards, chars, guides_ = set(), set(), set()
    for r in supa.select('social_posts', {'select': 'data,status,week', 'day': f'gte.{since}'}):
        if r['status'] == 'skipped' or str(r['week']) == week:
            continue
        dt = r.get('data') or {}
        cards.update(c['card'] for c in dt.get('cards', []) if c.get('card'))
        chars.update([dt['character']] if dt.get('character') else [])
        guides_.update([dt['guide']] if dt.get('guide') else [])
    return cards, chars, guides_


def guides():
    out = []
    for p in (HERE / 'articles').glob('*.md'):
        meta = dict(re.findall(r'^(\w+):\s*(.*)$', p.read_text().split('---')[1], re.M))
        if meta.get('draft', 'false') == 'true':
            continue
        out.append({'slug': p.stem, 'title': meta.get('title', p.stem), 'description': meta.get('description', ''),
                    'date': meta.get('updated') or meta.get('date', ''), 'cover': meta.get('cover', ''), 'url': f'{SITE}/articles/{p.stem}/'})
    for p in (HERE / 'news').glob('*.html'):
        if 'market-report' in p.stem:
            continue
        m = re.search(r'<!--meta\n(.*?)\n-->', p.read_text(), re.S)
        meta = json.loads(m.group(1)) if m else {}
        out.append({'slug': p.stem, 'title': meta.get('title', p.stem), 'description': meta.get('description', ''),
                    'date': meta.get('published', ''), 'cover': '', 'url': f'{SITE}/news/{p.stem}/'})
    return sorted(out, key=lambda g: g['date'], reverse=True)


def plan_week(week, sales, cards, sets, ph, seen_cards, seen_chars, seen_guides, votes, listings):
    """The week's posts as dicts (kind, title, caption, link, data); data['cards'] lists every card pictured with its
    photo, so the review page can replace any of them. No pictures drawn here."""
    import build_pages
    mon = datetime.date.fromisoformat(week)
    wn = mon.isocalendar()[1]
    today = mon - datetime.timedelta(days=1)
    recent = [x for x in dated(sales) if x['card_id'] in cards]
    used = set(seen_cards)
    seen_chars = set(seen_chars)          # grows as this week's posts pick characters
    chars = [ch for ch in build_pages.load_chars()]
    allc = list(cards.values())
    char_keys = {ch['slug']: {c['s'] + ':' + c['n'] for c in build_pages.char_cards(ch, allc)} for ch in chars}
    best = {}
    for x in sales:
        if x['card_id'] in cards and float(x['price']) > float((best.get(x['card_id']) or {}).get('price', 0)):
            best[x['card_id']] = x
    posts = {}

    def entry(key, x=None, **extra):
        gk = grade_key(x) if x else ''
        src, need = ph.best(key, gk, (x or {}).get('id'))
        c = cards.get(key) or {}
        return dict({'card': key, 'name': c.get('name', key), 'n': c.get('n', ''), 'grade': gk, 'photo': src,
                     'needs_photo': need}, **extra)

    def nm(key):
        c = cards.get(key) or {}
        return c.get('name', key), c.get('n', '')

    def has_slab(x):
        return ph.slab(x['card_id'], grade_key(x), x['id']) is not None or not grade_key(x)

    # Monday: last week's report (filled in once David approves the report)
    posts['mon'] = {'kind': 'report', 'title': 'Weekly market report (posts once you approve the report)', 'caption': '',
                    'link': '', 'data': {'report_week': (mon - datetime.timedelta(days=7)).isoformat(), 'cards': []}}

    # Tuesday + Friday: significant sales of the past 7 days only (see BIG_SALE / TOP_SALES)
    start = (today - datetime.timedelta(days=6)).isoformat()
    wk = sorted([x for x in recent if start <= str(x['sold_at'])[:10] <= today.isoformat()], key=lambda x: -float(x['price']))
    for x in significant_sales(wk, sales):
        slot = next((sl for sl in ('tue', 'fri') if sl not in posts), None)
        if not slot:
            break
        used.add(x['card_id'])
        name, n = nm(x['card_id'])
        why = x['_why']
        posts[slot] = {'kind': 'new_sale', 'title': f'New sale: {name} {money(x["price"])} ({why})', 'link': card_url(x['card_id']),
                       'caption': f'{name} ({n}), {version(x)}, just sold for {money(x["price"])}'
                                  + (' — a new record for this card and grade' if why.startswith('record') else '') + ' 🔥\n\n'
                                  'Every sale and price for this card: link in bio (jonin.cards)',
                       'data': {'cards': [entry(x['card_id'], x)], 'price': float(x['price']), 'version': version(x),
                                'sold': str(x['sold_at'])[:10], 'why': why}}

    # Friday (old): sold vs listed. Kept for reference; only built if David turns the style back on (Post styles).
    since = (today - datetime.timedelta(days=30)).isoformat()
    cheapest = {}
    for l in listings:
        k = (l['card_id'], f"{l.get('grader') or ''} {l.get('grade') or ''}".strip())
        if not cheapest.get(k) or float(l['price']) < float(cheapest[k]['price']):
            cheapest[k] = l
    cands = [x for x in recent if grade_key(x) and str(x['sold_at'])[:10] >= since and float(x['price']) >= SOLD_LISTED_MIN
             and (x['card_id'], grade_key(x)) in cheapest and x['card_id'] not in used]
    cands.sort(key=lambda x: (not has_slab(x), -float(x['price'])))
    if cands and 'fri' not in posts:
        x = cands[0]
        l = cheapest[(x['card_id'], grade_key(x))]
        used.add(x['card_id'])
        name, n = nm(x['card_id'])
        pct = (float(l['price']) - float(x['price'])) / float(x['price']) * 100
        delta = f'{abs(pct):.0f}% {"ABOVE" if pct >= 0 else "BELOW"} THE LAST SALE'
        posts['fri'] = {'kind': 'sold_listed', 'title': f'Sold vs listed: {name} {grade_key(x)}', 'link': card_url(x['card_id']),
                        'caption': f'{name} ({n}) {grade_key(x)}: last sold for {money(x["price"])} on {nice_date(x["sold_at"])}. '
                                   f'The cheapest one listed right now is {money(l["price"])}, {delta.lower()}.\n\n'
                                   'Would you pay it? Live listings and every sale: link in bio (jonin.cards)',
                        'data': {'cards': [entry(x['card_id'], x)], 'sold': float(x['price']), 'sold_date': str(x['sold_at'])[:10],
                                 'listed': float(l['price']), 'listing_url': l.get('url', ''), 'delta': delta}}

    # Thursday: spotlight, rotating by week
    sp = SPOTLIGHTS[wn % len(SPOTLIGHTS)]
    if sp == 'grail':
        gs = sorted([x for k, x in best.items() if float(x['price']) >= GRAIL_MIN and k not in used],
                    key=lambda x: (not has_slab(x), -float(x['price'])))
        if gs:
            x = gs[0]
            used.add(x['card_id'])
            name, n = nm(x['card_id'])
            posts['thu'] = {'kind': 'spotlight', 'title': f'Grail: {name} {n}', 'link': card_url(x['card_id']),
                            'caption': f'Grail spotlight: {name} ({n}, {cards[x["card_id"]].get("r", "")}) 🏆\n\n'
                                       f'Top recorded sale: {money(x["price"])} ({version(x)}).\n\nEvery printing and sale: link in bio (jonin.cards)',
                            'data': {'spot': 'grail', 'cards': [entry(x['card_id'], x)], 'price': float(x['price']), 'version': version(x)}}
    elif sp == 'rookie':
        for ch in chars:
            if ch['slug'] in seen_chars:
                continue
            first, _ = build_pages.char_firsts(build_pages.char_cards(ch, allc), sets)
            k = first and first['s'] + ':' + first['n']
            if not k or k in used:
                continue
            used.add(k)
            setname = (sets.get(first['s']) or {}).get('name', f'Set {first["s"]}')
            top = best.get(k)
            seen_chars.add(ch['slug'])
            posts['thu'] = {'kind': 'spotlight', 'title': f"Rookie: {ch['label']}'s first card", 'link': card_url(k),
                            'caption': f"{ch['label']}'s first card: {first['name']} ({first['n']}) from {setname} 🍃"
                                       + (f'\n\nTop recorded sale: {money(top["price"])} ({version(top)}).' if top else '')
                                       + "\n\nEvery character's first card: link in bio (jonin.cards)",
                            'data': {'spot': 'rookie', 'character': ch['slug'], 'cards': [entry(k)],
                                     'line1': f"{ch['label'].upper()}'S FIRST CARD  ·  {first['n']}",
                                     'line2': setname.upper() + (f'  ·  TOP SALE {money(top["price"])}' if top else '')}}
            break
    elif sp == 'art':
        counts = {}
        for v in votes:
            if v.get('card_id') in cards and v['card_id'] not in used:
                counts[v['card_id']] = counts.get(v['card_id'], 0) + 1
        if counts:
            k = max(counts, key=counts.get)
            used.add(k)
            name, n = nm(k)
            posts['thu'] = {'kind': 'spotlight', 'title': f'Art: {name} {n}', 'link': card_url(k),
                            'caption': f"Art spotlight: {name} ({n}) 🎨\n\nOne of the community's favourite pieces of art, "
                                       f'with {counts[k]} votes on Jonin.\n\nVote for your favourites: link in bio (jonin.cards)',
                            'data': {'spot': 'art', 'cards': [entry(k)], 'line1': f'{n}  ·  {cards[k].get("r", "").upper()}',
                                     'line2': f'{counts[k]} COMMUNITY VOTES'}}
    else:   # character
        for ch in chars:
            mine = [k for k in char_keys[ch['slug']] if k in best]
            if ch['slug'] in seen_chars or len(mine) < 3:
                continue
            top3 = sorted(mine, key=lambda k: -float(best[k]['price']))[:3]
            seen_chars.add(ch['slug'])
            posts['thu'] = {'kind': 'spotlight', 'title': f"Character: {ch['label']}", 'link': f"{SITE}/character/{ch['slug']}/",
                            'caption': f"Character spotlight: {ch['label']} ⚡\n\n{len(char_keys[ch['slug']])} cards in the Bandai Naruto CCG. "
                                       'The three biggest sales:\n'
                                       + '\n'.join(f'{i + 1}. {nm(k)[0]} {nm(k)[1]}: {money(best[k]["price"])}' for i, k in enumerate(top3))
                                       + '\n\nEvery card and price: link in bio (jonin.cards)',
                            'data': {'spot': 'character', 'character': ch['slug'], 'label': ch['label'],
                                     'n_cards': len(char_keys[ch['slug']]),
                                     'cards': [entry(k, price=float(best[k]['price'])) for k in top3]}}
            break

    # Sunday: rotating by week (falls back to most valuable)
    su = SUNDAYS[wn % len(SUNDAYS)]
    if su == 'vote':
        for ch in chars:
            counts = {}
            for v in votes:
                if v.get('card_id') in char_keys[ch['slug']]:
                    counts[v['card_id']] = counts.get(v['card_id'], 0) + 1
            top3 = sorted(counts, key=lambda k: -counts[k])[:3]
            if ch['slug'] in seen_chars or len(top3) < 3:
                continue
            seen_chars.add(ch['slug'])
            posts['sun'] = {'kind': 'vote', 'title': f"Vote: coolest {ch['label']} card", 'link': f"{SITE}/character/{ch['slug']}/",
                            'caption': f"Which {ch['label']} card is the coolest? 🗳️ This is the current top 3.\n\n"
                                       'Everyone gets 3 votes per character on Jonin and can move them anytime. Vote at the link in bio (jonin.cards)',
                            'data': {'character': ch['slug'], 'label': ch['label'], 'cards': [entry(k, votes=counts[k]) for k in top3]}}
            break
    elif su == 'guide':
        gd = next((g for g in guides() if g['slug'] not in seen_guides), None)
        if gd:
            posts['sun'] = {'kind': 'guide', 'title': gd['title'], 'link': gd['url'],
                            'caption': f"{gd['title']} 📖\n\n{gd['description']}\n\nRead it free: link in bio (jonin.cards)",
                            'data': {'guide': gd['slug'], 'title': gd['title'],
                                     'cards': [entry(gd['cover'])] if gd['cover'] in cards else []}}
    if 'sun' not in posts:
        for ch in chars:
            rows = sorted([best[k] for k in char_keys[ch['slug']] if k in best], key=lambda x: -float(x['price']))[:5]
            if ch['slug'] in seen_chars or len(rows) < 5:
                continue
            seen_chars.add(ch['slug'])
            posts['sun'] = {'kind': 'most_valuable', 'title': f"Most valuable {ch['label']} cards",
                            'link': f"{SITE}/character/{ch['slug']}/most-valuable/",
                            'caption': f"The 5 most valuable {ch['label']} cards, by highest recorded sale 💰\n\n"
                                       + '\n'.join(f'{i + 1}. {nm(x["card_id"])[0]} {nm(x["card_id"])[1]}: {money(x["price"])}' for i, x in enumerate(rows))
                                       + '\n\nFull list: link in bio (jonin.cards)',
                            'data': {'character': ch['slug'], 'label': ch['label'],
                                     'cards': [entry(x['card_id'], x, price=float(x['price']), version=version(x)) for x in rows]}}
            break
    return posts


def significant_sales(week_sales, all_sales):
    """The week's sales that count as significant, best first: new records and $5k+ before the rest of the top 2.
    One per card. Each gets x['_why']."""
    prev = {}
    for y in all_sales:
        prev.setdefault((y['card_id'], grade_key(y)), []).append(y)
    out, seen = [], set()
    for i, x in enumerate(week_sales):
        if x['card_id'] in seen:
            continue
        older = [float(y['price']) for y in prev.get((x['card_id'], grade_key(x)), [])
                 if str(y['sold_at'])[:10] < str(x['sold_at'])[:10]]
        why = ('record' if older and float(x['price']) > max(older) and float(x['price']) >= RECORD_MIN else
               '$5k+' if float(x['price']) >= BIG_SALE else
               'top sale' if i < TOP_SALES else None)
        if why:
            seen.add(x['card_id'])
            out.append(dict(x, _why=why))
    out.sort(key=lambda x: (x['_why'] == 'top sale', -float(x['price'])))
    return out


def approved_kinds():
    """Kinds David approved in Jonin Hub -> Post styles. None if the table can't be read (then nothing is filtered)."""
    import supa
    try:
        return {r['key'] for r in supa.select('social_templates', {'select': 'key,status', 'status': 'eq.approved'})}
    except Exception as e:   # noqa: BLE001
        print('post styles not readable, building every kind:', e)
        return None


def pack(posts):
    """Copy-paste posts for the Facebook groups and r/jonincards (PLACEHOLDER: up to 3 a week, no hard sell)."""
    out = []
    p = posts.get('tue')
    if p:
        out.append({'title': p['title'], 'text': p['caption'].split('\n\n')[0].replace(' 🔥', '')
                    + f'\n\nI track every Naruto CCG sale on jonin.cards (free). Full sale history for this card: {p["link"]}'})
    p = posts.get('fri')
    if p:
        out.append({'title': p['title'], 'text': p['caption'].split('\n\n')[0] + f'\n\nLive listings and every sale: {p["link"]}'})
    p = posts.get('sun')
    if p and p['kind'] in ('guide', 'most_valuable'):
        body = p['caption'].split('\n\n')
        out.append({'title': p['title'], 'text': re.sub(r' [📖💰]$', '', body[0]) + ('\n\n' + body[1] if len(body) > 2 else '')
                    + f'\n\n{p["link"]}'})
    return out


# ---------- build / tick

def uploads_map():
    import supa
    return {(r['card_id'], r['grade_key']): r['url'] for r in supa.select('social_photos', {'select': 'card_id,grade_key,url'})}


def build(week, notify=False):
    import supa
    cards, sets = load_cards()
    sales = fetch_sales()
    ph = Photos(sales, cards, uploads_map())
    seen_cards, seen_chars, seen_guides = recent_features(week)
    votes = supa.select('card_votes', {'select': 'card_id'})
    listings = supa.select('listings', {'select': 'card_id,price,grader,grade,url', 'state': 'eq.active', 'kind': 'neq.AUCTION',
                                        'card_id': 'not.is.null', 'grader': 'not.in.(Raw)'})
    keep = {r['slot'] for r in supa.select('social_posts', {'select': 'slot,status', 'week': f'eq.{week}'})
            if r['status'] in ('approved', 'posted')}
    posts = plan_week(week, sales, cards, sets, ph, seen_cards, seen_chars, seen_guides, votes, listings)
    ok = approved_kinds()
    if ok is not None:
        for slot in [sl for sl, p in posts.items() if p['kind'] not in ok]:
            print(f"{slot}: {posts[slot]['kind']} style not approved in Post styles, left out")
            del posts[slot]
    mon = datetime.date.fromisoformat(week)
    offset = {'mon': 0, 'tue': 1, 'thu': 3, 'fri': 4, 'sun': 6}
    now = datetime.datetime.now(datetime.timezone.utc).isoformat()
    supa.upsert('social_weeks', [{'week': week, 'built_at': now, 'pack': pack(posts)}], 'week')
    rows = []
    for slot, _ in SLOTS:
        if slot not in posts or slot in keep:
            print(f'{slot}: {"already approved, left alone" if slot in keep else "nothing suitable this week"}')
            continue
        p = posts[slot]
        rows.append({'week': week, 'slot': slot, 'day': (mon + datetime.timedelta(days=offset[slot])).isoformat(),
                     'post_at': POST_AT, 'kind': p['kind'], 'title': p['title'],
                     'caption': (p['caption'] + '\n\n' + HASHTAGS) if p['caption'] else '', 'link': p['link'], 'data': p['data'],
                     'images': (imgs := render(p, cards, week, slot)), 'preview_b64': preview_b64(imgs[0]) if imgs else None,
                     'needs_photo': any(c.get('needs_photo') for c in p['data'].get('cards', [])),
                     'status': 'draft', 'tries': 0, 'error': None, 'ig_id': None, 'fb_id': None, 'updated_at': now})
        print(f"{slot} {p['kind']}: {p['title']}{'  [needs photo]' if rows[-1]['needs_photo'] else ''}")
    if rows:
        supa.upsert('social_posts', rows, 'week,slot')
    if notify:
        notify_david(week, rows)
    return rows


def notify_david(week, rows):
    import supa
    need = sum(1 for r in rows if r['needs_photo'])
    lines = ["Next week's Instagram + Facebook posts are ready for you to review in Jonin Hub → Social posts:",
             'https://claude.ai/artifact/Ay7MPQfKNGMbU7xRVB6ucg#social', f'(or on the site: {SITE}/admin/social/)', '',
             *[f"  {r['slot'].title()} {r['day']}: {r['title']}{'  (needs a photo)' if r['needs_photo'] else ''}" for r in rows], '',
             'Approve, skip, fix a caption or replace a photo on each post. Nothing posts until you approve it.']
    if need:
        lines.append(f'{need} post{"s" if need != 1 else ""} could use a better photo.')
    lines.append('The groups pack (copy-paste posts for the Facebook groups and r/jonincards) is at the bottom of the page.')
    supa.insert('email_outbox', [{'subject': f'Jonin posts for the week of {week} are waiting on you',
                                  'body_text': '\n'.join(lines)}], returning=False)


def now_ny():
    return (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=TZ_OFFSET)).replace(tzinfo=None)


def tick(dry):
    """Redraw posts whose photo David replaced (back to draft for another look), then post what's approved and due."""
    import supa
    rr = supa.select('social_posts', {'select': '*', 'status': 'eq.rerender'})
    if rr:
        cards, _ = load_cards()
        up = uploads_map()
        for r in rr:
            dt = r['data']
            for c in dt.get('cards', []):
                u = up.get((c['card'], c.get('grade', '')))
                if u:
                    c['photo'], c['needs_photo'] = u, False
            imgs = render({'kind': r['kind'], 'data': dt}, cards, r['week'], r['slot'])
            supa.update('social_posts', {'id': r['id']},
                        {'data': dt, 'images': imgs, 'preview_b64': preview_b64(imgs[0]) if imgs else None, 'status': 'draft',
                         'needs_photo': any(c.get('needs_photo') for c in dt.get('cards', [])),
                         'updated_at': datetime.datetime.now(datetime.timezone.utc).isoformat()})
            print(f"redrawn {r['week']} {r['slot']}")
    # posts with pictures but no Hub preview yet (e.g. approved before previews existed): add one, status unchanged
    for r in supa.select('social_posts', {'select': 'id,images', 'preview_b64': 'is.null', 'status': 'in.(draft,approved)'}):
        try:
            if r['images'] and (PUBLIC / r['images'][0].replace(SITE + '/', '', 1)).exists():
                supa.update('social_posts', {'id': r['id']}, {'preview_b64': preview_b64(r['images'][0])})
        except Exception as e:
            print('preview skipped:', r['id'], e)
    post_due(dry)


def report_post(r):
    """The Monday post's pictures from the approved weekly report: its slides (JPEG copies) + caption."""
    w = r['data']['report_week']
    sp = HERE / 'reports' / 'weekly' / f'{w}.json'
    snap = json.loads(sp.read_text()) if sp.exists() else {}
    if snap.get('status') != 'approved' or not snap.get('slides'):
        return None
    src = PUBLIC / 'reports' / 'weekly' / w / 'instagram'
    urls, made = [], False
    for name in snap['slides']:
        jpg = src / (pathlib.Path(name).stem + '.jpg')
        if not jpg.exists():
            Image.open(src / name).convert('RGB').save(jpg, quality=90, optimize=True)
            made = True
        urls.append(f'{SITE}/reports/weekly/{w}/instagram/{jpg.name}')
    if made:
        return None        # new files go live with this run's commit; post on the next run
    return urls, snap['caption'], f"{SITE}/news/{snap.get('news', '')}/"


def post_due(dry):
    import supa
    token = os.environ.get('META_TOKEN', '')
    dry = dry or not token
    now = now_ny()
    acct, errors = None, []
    for r in supa.select('social_posts', {'select': '*', 'status': 'eq.approved', 'order': 'day'}):
        if now < datetime.datetime.fromisoformat(f"{r['day']}T{r['post_at']}"):
            continue
        imgs, caption = r['images'], r['caption']
        if r['kind'] == 'report':
            got = report_post(r)
            if not got:
                if (now.date() - datetime.date.fromisoformat(r['day'])).days > REPORT_GRACE_DAYS:
                    supa.update('social_posts', {'id': r['id']}, {'status': 'skipped', 'error': 'report never approved'})
                continue
            imgs, caption, link = got
            supa.update('social_posts', {'id': r['id']}, {'images': imgs, 'caption': caption, 'link': link})
        if not imgs:
            continue
        if dry:
            print(f"[dry run] would post {r['day']} {r['kind']}: {len(imgs)} image(s)\n{caption}\n")
            continue
        try:
            acct = acct or accounts(token)
            page, ptoken, ig = acct
            ig_id = r.get('ig_id') or post_ig(ig, token, imgs, caption)
            supa.update('social_posts', {'id': r['id']}, {'ig_id': ig_id})
            fb_id = r.get('fb_id') or post_fb(page, ptoken, imgs, caption)
            supa.update('social_posts', {'id': r['id']}, {'fb_id': fb_id, 'status': 'posted', 'error': None})
            print(f"posted {r['day']} {r['kind']}: ig {ig_id}, fb {fb_id}")
        except Exception as e:
            tries = r['tries'] + 1
            supa.update('social_posts', {'id': r['id']},
                        {'tries': tries, 'error': str(e)[:500], 'status': 'failed' if tries >= MAX_TRIES else 'approved'})
            print(f"{r['day']} {r['kind']} failed: {e}")
            if tries in (1, MAX_TRIES):
                errors.append(f"{r['day']} {r['title']} (try {tries} of {MAX_TRIES}): {e}")
    if errors:
        supa.insert('email_outbox', [{'subject': 'Jonin social post failed', 'body_text':
                    f'A scheduled post did not go out. It retries every 15 minutes, up to {MAX_TRIES} tries.\n\n'
                    + '\n'.join(errors) + f'\n\nReview page: {SITE}/admin/social/'}], returning=False)
        sys.exit(1)


# ---------- Meta Graph API

def g(method, path, **params):
    import requests
    r = getattr(requests, method)(f'{GRAPH}/{path}', data=params if method == 'post' else None,
                                  params=params if method == 'get' else None, timeout=60)
    j = r.json()
    if 'error' in j:
        raise RuntimeError(f"{path}: {j['error'].get('message')}")
    return j


def accounts(token):
    """The Jonin Page (and its token) and the Instagram account linked to it, from the system-user token."""
    pages = g('get', 'me/accounts', access_token=token, fields='id,name,access_token,instagram_business_account')['data']
    pick = next((x for x in pages if 'jonin' in x['name'].lower()), pages[0] if len(pages) == 1 else None)
    if not pick:
        raise RuntimeError(f"Can't tell which Page is Jonin's: {[x['name'] for x in pages]}")
    ig = (pick.get('instagram_business_account') or {}).get('id')
    if not ig:
        raise RuntimeError(f"The Page {pick['name']} has no Instagram professional account linked")
    return pick['id'], pick['access_token'], ig


def post_ig(ig, token, images, caption):
    def wait(cid):
        for _ in range(30):
            if g('get', cid, access_token=token, fields='status_code')['status_code'] == 'FINISHED':
                return
            time.sleep(5)
        raise RuntimeError(f'Instagram media {cid} never finished processing')
    if len(images) == 1:
        cid = g('post', f'{ig}/media', access_token=token, image_url=images[0], caption=caption)['id']
    else:
        kids = [g('post', f'{ig}/media', access_token=token, image_url=u, is_carousel_item='true')['id'] for u in images[:10]]
        for k in kids:
            wait(k)
        cid = g('post', f'{ig}/media', access_token=token, media_type='CAROUSEL', children=','.join(kids), caption=caption)['id']
    wait(cid)
    return g('post', f'{ig}/media_publish', access_token=token, creation_id=cid)['id']


def post_fb(page, token, images, caption):
    if len(images) == 1:
        return g('post', f'{page}/photos', access_token=token, url=images[0], message=caption)['id']
    ids = [g('post', f'{page}/photos', access_token=token, url=u, published='false')['id'] for u in images[:10]]
    extra = {f'attached_media[{i}]': json.dumps({'media_fbid': x}) for i, x in enumerate(ids)}
    return g('post', f'{page}/feed', access_token=token, message=caption, **extra)['id']


def next_monday(today=None):
    t = today or datetime.date.today()
    return t + datetime.timedelta(days=(7 - t.weekday()) % 7 or 7)


if __name__ == '__main__':
    sys.path.insert(0, str(HERE))
    a = sys.argv[1:]
    if not a or a[0] not in ('build', 'tick', 'check'):
        sys.exit('usage: social_week.py build [YYYY-MM-DD] [--notify] | tick [--dry-run] | check')
    if a[0] == 'check':
        tok = os.environ.get('META_TOKEN', '')
        if not tok:
            sys.exit('META_TOKEN is not set (GitHub > Settings > Secrets and variables > Actions).')
        page, ptok, ig = accounts(tok)
        pg = g('get', page, access_token=ptok, fields='name')
        u = g('get', ig, access_token=tok, fields='username')
        print(f"OK: Facebook Page '{pg['name']}' ({page}), Instagram @{u['username']} ({ig}). Ready to post.")
    elif a[0] == 'build':
        wk = next((x for x in a[1:] if re.fullmatch(r'\d{4}-\d{2}-\d{2}', x)), '') or next_monday().isoformat()
        build(wk, '--notify' in a)
    else:
        tick('--dry-run' in a)
