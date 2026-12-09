"""Weekly social posts for @jonin.cards Instagram + the Jonin Facebook Page (David, Dec 9 2026).

Hands-off: no Claude in the loop. Every Sunday the "Social week" workflow builds next week's 7 daily posts from site data
(images + captions), plus a copy-paste pack for the Facebook groups and r/jonincards, and emails David a preview:
    python pipeline/social_week.py build [YYYY-MM-DD]     (Monday of the week; blank = the coming Monday)
David looks at https://jonin.cards/social/<Monday>/ and approves (optionally skipping days):
    python pipeline/social_week.py approve YYYY-MM-DD [--skip wed,fri]
An hourly run posts whatever is due (approved, its time has passed, not posted yet) to Instagram and the Facebook Page:
    python pipeline/social_week.py post [--dry-run]
Without META_TOKEN set it only prints what it would post.

Post mix David OK'd (Dec 9): top sales/records, vote posts, card spotlights, news/guides; daily; he approves each week.
The day order, times, thresholds, captions and hashtags below are PLACEHOLDERS for him to tune.
Facebook groups can't be posted to by any tool (Meta closed the Groups API in 2024) and Reddit closed self-serve API
access (Nov 2025), so those stay hand-posted from the pack.
"""
import datetime
import json
import os
import pathlib
import re
import sys
import time

from PIL import Image, ImageDraw

HERE = pathlib.Path(__file__).resolve().parent
PUBLIC = HERE.parent / 'public'
DIR = HERE / 'social'                 # <Monday>.json per week + history.json
SITE = 'https://jonin.cards'
TZ_OFFSET = -5                         # New York, standard time (PLACEHOLDER: no DST handling; posts shift 1h in summer)

# PLACEHOLDER rotation (David decides): day -> post kind
SLOTS = [('mon', 'report'), ('tue', 'top_sale'), ('wed', 'vote'), ('thu', 'spotlight'),
         ('fri', 'guide'), ('sat', 'most_valuable'), ('sun', 'spotlight')]
POST_AT = '18:00'                      # PLACEHOLDER: 6pm New York every day
REPORT_GRACE_DAYS = 2                  # the Monday report post waits for David's report approval up to 2 days, then drops
SPOTLIGHT_MIN = 100                    # PLACEHOLDER: spotlight cards sold for at least $100 in the last 30 days
REPEAT_WEEKS = 8                       # PLACEHOLDER: a card isn't spotlighted again within 8 weeks
MV_TOP = 5
HASHTAGS = '#narutoccg #narutocards #bandai #narutocardgame #tcgcollector #psa'   # PLACEHOLDER, same as the report
MAX_TRIES = 5                          # PLACEHOLDER: hourly retries before a post is given up
GRAPH = 'https://graph.facebook.com/v23.0'

W, H = 1080, 1350


# ---------- data

def load_cards():
    d = json.loads((PUBLIC / 'cards.json').read_text())
    return {c['s'] + ':' + c['n']: c for c in d['cards']}


def card_url(key):
    s, n = key.split(':', 1)
    return f'{SITE}/card/{s}-{n}/'.lower()


def fetch_sales():
    """Counted sales (site rules). SOCIAL_SALES_FILE = a JSON dump of the sales table, for testing without the key."""
    import reports
    f = os.environ.get('SOCIAL_SALES_FILE')
    if f:
        rows = json.loads(pathlib.Path(f).read_text())
    else:
        import supa
        rows = supa.select('sales', {'select': 'id,card_id,price,sold_at,status,printing,edition,grader,grade,url,source,external_id,created_at'})
    return reports.counted(rows)


def dated(sales):
    """For "this week"/"recent" posts: private sales entered without their real date are left out (same rule as the
    weekly report). Most-valuable lists keep them, like the site's lists."""
    import market_week as MW
    return [x for x in sales if not MW.undated_private(x)]


def fetch_votes():
    f = os.environ.get('SOCIAL_VOTES_FILE')
    if f:
        return json.loads(pathlib.Path(f).read_text())
    import supa
    return supa.select('card_votes', {'select': 'character,card_id'})


def version(x):
    import export_cards as X
    return X.version_label(x)


def money(v):
    v = float(v)
    return f'${v:,.0f}' if v >= 100 or v == int(v) else f'${v:,.2f}'


def nice_date(s):
    d = datetime.date.fromisoformat(s[:10])
    return f'{d:%b} {d.day}, {d.year}'


def history():
    p = DIR / 'history.json'
    return json.loads(p.read_text()) if p.exists() else {'cards': {}, 'vote_i': -1, 'mv_i': -1, 'guides': []}


# ---------- pictures (same look as the weekly report slides)

def S():
    import market_week_slides as m
    return m


def canvas(eyebrow, title, tag):
    m = S()
    img = Image.new('RGB', (W, H), m.BG)
    d = ImageDraw.Draw(img)
    lx = m.PAD
    try:
        logo = Image.open(PUBLIC / 'logo-mark.png').convert('RGBA')
        logo = logo.resize((int(logo.width * 56 / logo.height), 56), Image.LANCZOS)
        img.paste(logo, (m.PAD, 60), logo)
        lx += logo.width + 12
    except Exception:
        pass
    d.text((lx, 50), 'JONIN', font=m.font('b', 52, 'ExtraBold'), fill=m.INK)
    f = m.font('i', 24, 'SemiBold')
    d.text((W - m.PAD - d.textlength(tag, font=f), 72), tag, font=f, fill=m.MUTE)
    d.line((m.PAD, 140, W - m.PAD, 140), fill=m.LINE, width=2)
    d.text((m.PAD, 172), eyebrow.upper(), font=m.font('i', 26, 'Bold'), fill=m.ACC)
    ft = m.font('b', 72, 'ExtraBold')
    lines = m.wrap(d, title, ft, W - 2 * m.PAD)[:2]
    for i, ln in enumerate(lines):
        d.text((m.PAD, 206 + i * 78), ln, font=ft, fill=m.INK)
    d.text((m.PAD, H - 78), 'jonin.cards', font=m.font('i', 26, 'Medium'), fill=m.MUTE)
    return img, d, 206 + len(lines) * 78


def center(d, y, text, f, fill):
    d.text(((W - d.textlength(text, font=f)) // 2, y), text, font=f, fill=fill)


def card_slide(eyebrow, title, tag, cards, key, lines):
    """Big card scan, then centered lines [(text, size, colour-name)]."""
    m = S()
    img, d, y = canvas(eyebrow, title, tag)
    c = cards.get(key) or {}
    top = y + 30
    m.paste_card(img, c.get('img'), ((W - 500) // 2, top, 500, 690))
    yy = top + 720
    for text, size, col in lines:
        f = m.font('b' if size >= 56 else 'i', size, 'ExtraBold' if size >= 56 else ('SemiBold' if size >= 32 else 'Regular'))
        for ln in m.wrap(d, text, f, W - 2 * m.PAD)[:2]:
            center(d, yy, ln, f, {'ink': m.INK, 'mute': m.MUTE, 'acc': m.ACC}[col])
            yy += int(size * 1.25)
    return img


def three_cards(eyebrow, title, tag, cards, keys, labels, foot):
    m = S()
    img, d, y = canvas(eyebrow, title, tag)
    cw, gap = 290, 33
    x0 = (W - 3 * cw - 2 * gap) // 2
    top = y + 60
    fl = m.font('i', 26, 'SemiBold')
    for i, k in enumerate(keys[:3]):
        x = x0 + i * (cw + gap)
        m.paste_card(img, (cards.get(k) or {}).get('img'), (x, top, cw, 406))
        lab = m.fit(d, labels[i], fl, cw)
        d.text((x + (cw - d.textlength(lab, font=fl)) // 2, top + 426), lab, font=fl, fill=m.INK)
    fb = m.font('b', 54, 'ExtraBold')
    yy = top + 520
    for ln in foot:
        center(d, yy, ln, fb, m.ACC if ln == foot[-1] else m.INK)
        yy += 70
    return img


def list_slide(eyebrow, title, tag, cards, rows):
    """rows: [(card key, second line, value)] with a small scan on each row."""
    m = S()
    img, d, y = canvas(eyebrow, title, tag)
    y += 40
    rowh = min(170, (H - 140 - y) // max(1, len(rows)))
    fname, fsub, fval = m.font('i', 32, 'SemiBold'), m.font('i', 23, 'Regular'), m.font('b', 44, 'ExtraBold')
    for i, (k, sub, val) in enumerate(rows):
        c = cards.get(k) or {}
        d.text((m.PAD, y + 40), f'{i + 1}', font=m.font('b', 44, 'ExtraBold'), fill=m.MUTE)
        m.paste_card(img, c.get('img'), (m.PAD + 52, y, 104, rowh - 24))
        tx = m.PAD + 180
        vw = d.textlength(val, font=fval)
        d.text((tx, y + 28), m.fit(d, f"{c.get('name', k)}  {c.get('n', '')}", fname, W - m.PAD - vw - 28 - tx), font=fname, fill=m.INK)
        d.text((tx, y + 72), m.fit(d, sub, fsub, W - m.PAD - vw - 28 - tx), font=fsub, fill=m.MUTE)
        d.text((W - m.PAD - vw, y + 34), val, font=fval, fill=m.ACC)
        y += rowh
    return img


def save(img, week, name):
    out = PUBLIC / 'social' / week
    out.mkdir(parents=True, exist_ok=True)
    p = out / f'{name}.jpg'                       # Instagram's API takes JPEG only
    img.convert('RGB').save(p, quality=90, optimize=True)
    return f'{SITE}/social/{week}/{name}.jpg'


# ---------- the posts

def pick_spotlights(sales, cards, hist, today, n):
    since = (today - datetime.timedelta(days=30)).isoformat()
    cutoff = (today - datetime.timedelta(weeks=REPEAT_WEEKS)).isoformat()
    best = {}
    for x in sales:
        if str(x.get('sold_at'))[:10] >= since and float(x['price']) >= SPOTLIGHT_MIN and x['card_id'] in cards:
            if x['card_id'] not in best or float(x['price']) > float(best[x['card_id']]['price']):
                best[x['card_id']] = x
    ok = [x for k, x in best.items() if hist['cards'].get(k, '') < cutoff and (cards[k].get('img') or '').startswith('https://')]
    return sorted(ok, key=lambda x: -float(x['price']))[:n]


def build(week):
    import build_pages
    cards = load_cards()
    sales = fetch_sales()
    hist = history()
    mon = datetime.date.fromisoformat(week)
    today = mon - datetime.timedelta(days=1)
    used = set()
    posts = []
    tag = 'NARUTO CARD MARKET'

    def add(slot, kind, title, images, caption, link, **extra):
        i = [s for s, _ in SLOTS].index(slot)
        posts.append(dict(slot=slot, day=(mon + datetime.timedelta(days=i)).isoformat(), at=POST_AT, kind=kind,
                          title=title, images=images, caption=caption + '\n\n' + HASHTAGS, link=link, **extra))

    # top sale of the last 7 days
    wk = [x for x in dated(sales) if str(x['sold_at'])[:10] >= (today - datetime.timedelta(days=6)).isoformat() and x['card_id'] in cards]
    top = max(wk, key=lambda x: float(x['price'])) if wk else None
    spots = pick_spotlights(dated(sales), cards, hist, today, 3)
    if top:
        used.add(top['card_id'])
        c = cards[top['card_id']]
        img = card_slide('Top sale this week', money(top['price']), tag, cards, top['card_id'],
                         [(f"{c['name']}  {c['n']}", 36, 'ink'), (version(top), 26, 'mute'), (nice_date(str(top['sold_at'])), 26, 'mute')])
        add('tue', 'top_sale', f"Top sale: {c['name']} {money(top['price'])}", [save(img, week, 'tue')],
            f"Top Naruto card sale this week: {c['name']} ({c['n']}), {version(top)}, sold for {money(top['price'])} 🔥\n\n"
            f"Every sale and price for this card: link in bio (jonin.cards)", card_url(top['card_id']), card=top['card_id'])
    spots = [x for x in spots if x['card_id'] not in used][:2]
    for slot, x in zip(('thu', 'sun'), spots):
        k = x['card_id']
        c = cards[k]
        used.add(k)
        nsales = sum(1 for y in sales if y['card_id'] == k)
        vs = ', '.join(c.get('v') or [])
        img = card_slide('Card spotlight', c['name'], tag, cards, k,
                         [(f"{c['n']} · {c.get('r', '')}", 30, 'mute'), (f"Recent sale {money(x['price'])}", 40, 'acc'),
                          (version(x), 26, 'mute')])
        add(slot, 'spotlight', f"Spotlight: {c['name']} {c['n']}", [save(img, week, slot)],
            f"Card spotlight: {c['name']} ({c['n']}, {c.get('r', '')}) 🃏\n\n"
            f"Recent sale: {money(x['price'])} ({version(x)}). {nsales} sales tracked on Jonin."
            + (f"\nPrintings: {vs}." if vs else '') + "\n\nPrices, printings and listings: link in bio (jonin.cards)",
            card_url(k), card=k)

    chars = build_pages.load_chars()
    allc = list(cards.values())

    # vote post: next character in the rotation, its current top 3 by votes
    votes = fetch_votes()
    hist['vote_i'] = (hist.get('vote_i', -1) + 1) % len(chars)
    ch = chars[hist['vote_i']]
    mine = {c['s'] + ':' + c['n'] for c in build_pages.char_cards(ch, allc)}
    counts = {}
    for v in votes:
        if v.get('card_id') in mine:
            counts[v['card_id']] = counts.get(v['card_id'], 0) + 1
    ranked = sorted(counts, key=lambda k: -counts[k])[:3]
    if len(ranked) < 3:   # not enough votes yet: fill with the character's highest-selling cards
        best = {}
        for x in sales:
            if x['card_id'] in mine:
                best[x['card_id']] = max(best.get(x['card_id'], 0), float(x['price']))
        ranked += [k for k in sorted(best, key=lambda k: -best[k]) if k not in ranked][:3 - len(ranked)]
    if len(ranked) == 3:
        img = three_cards('Community vote', f"Coolest {ch['label']} card?", tag, cards, ranked,
                          [cards[k]['n'] for k in ranked], ['Cast your 3 votes', 'jonin.cards'])
        add('wed', 'vote', f"Vote: coolest {ch['label']} card", [save(img, week, 'wed')],
            f"Which {ch['label']} card is the coolest? 🗳️ Here's the current top 3.\n\n"
            f"Everyone gets 3 votes per character on Jonin, and you can move them anytime. Vote at the link in bio (jonin.cards)",
            f"{SITE}/character/{ch['slug']}/", character=ch['slug'])

    # most valuable: next character (with enough sales) in the rotation
    for _ in range(len(chars)):
        hist['mv_i'] = (hist.get('mv_i', -1) + 1) % len(chars)
        ch = chars[hist['mv_i']]
        mine = {c['s'] + ':' + c['n'] for c in build_pages.char_cards(ch, allc)}
        best = {}
        for x in sales:
            if x['card_id'] in mine and float(x['price']) > float((best.get(x['card_id']) or {}).get('price', 0)):
                best[x['card_id']] = x
        if len(best) >= MV_TOP:
            rows = sorted(best.values(), key=lambda x: -float(x['price']))[:MV_TOP]
            img = list_slide('Highest recorded sales', f"Most valuable {ch['label']} cards", tag, cards,
                             [(x['card_id'], version(x), money(x['price'])) for x in rows])
            add('sat', 'most_valuable', f"Most valuable {ch['label']} cards", [save(img, week, 'sat')],
                f"The 5 most valuable {ch['label']} cards, by highest recorded sale 💰\n\n"
                + '\n'.join(f"{i + 1}. {cards[x['card_id']]['name']} {cards[x['card_id']]['n']}: {money(x['price'])}" for i, x in enumerate(rows))
                + f"\n\nFull list: link in bio (jonin.cards)", f"{SITE}/character/{ch['slug']}/most-valuable/", character=ch['slug'])
            break

    # guide / news: newest one not posted before
    g = next_guide(hist)
    if g:
        img = card_slide(g['eyebrow'], g['title'], tag, cards, g.get('cover') or '', [('Read it at jonin.cards', 34, 'acc')]) \
            if g.get('cover') in cards else text_slide(g['eyebrow'], g['title'], tag, g.get('description', ''))
        add('fri', 'guide', g['title'], [save(img, week, 'fri')],
            f"{g['title']} 📖\n\n{g.get('description', '')}\n\nRead it free: link in bio (jonin.cards)", g['url'], guide=g['slug'])

    # Monday: last week's market report carousel, posted once David approves the report (market-week workflow)
    add('mon', 'report', 'Weekly market report (after you approve it)', [], '', '',
        report_week=(mon - datetime.timedelta(days=7)).isoformat())
    posts.sort(key=lambda p: p['day'])

    data = {'week': week, 'status': 'draft', 'built': datetime.date.today().isoformat(), 'posts': posts,
            'pack': pack(posts, cards), 'hist': hist}
    DIR.mkdir(parents=True, exist_ok=True)
    (DIR / f'{week}.json').write_text(json.dumps(data, indent=1, ensure_ascii=False) + '\n')
    preview(data)
    print(f"{week}: {len(posts)} posts built -> {SITE}/social/{week}/")
    return data


def text_slide(eyebrow, title, tag, desc):
    m = S()
    img, d, y = canvas(eyebrow, title, tag)
    f = m.font('i', 34, 'Regular')
    yy = y + 80
    for ln in m.wrap(d, desc, f, W - 2 * m.PAD)[:8]:
        d.text((m.PAD, yy), ln, font=f, fill=m.MUTE)
        yy += 48
    d.text((m.PAD, yy + 60), 'Read it at jonin.cards', font=m.font('b', 56, 'ExtraBold'), fill=m.ACC)
    return img


def guides():
    """Articles + News posts (not weekly reports, which have their own day), newest first."""
    out = []
    for p in (HERE / 'articles').glob('*.md'):
        meta = dict(re.findall(r'^(\w+):\s*(.*)$', p.read_text().split('---')[1], re.M))
        if meta.get('draft', 'false') == 'true':
            continue
        out.append({'slug': p.stem, 'title': meta.get('title', p.stem), 'description': meta.get('description', ''),
                    'date': meta.get('updated') or meta.get('date', ''), 'cover': meta.get('cover', ''),
                    'url': f'{SITE}/articles/{p.stem}/', 'eyebrow': 'Guide'})
    for p in (HERE / 'news').glob('*.html'):
        if 'market-report' in p.stem:
            continue
        m = re.search(r'<!--meta\n(.*?)\n-->', p.read_text(), re.S)
        meta = json.loads(m.group(1)) if m else {}
        out.append({'slug': p.stem, 'title': meta.get('title', p.stem), 'description': meta.get('description', ''),
                    'date': meta.get('published', ''), 'cover': '', 'url': f'{SITE}/news/{p.stem}/', 'eyebrow': 'News'})
    return sorted(out, key=lambda g: g['date'], reverse=True)


def next_guide(hist):
    g = next((g for g in guides() if g['slug'] not in hist['guides']), None)
    if g:
        hist['guides'] = hist['guides'] + [g['slug']]
    return g


def pack(posts, cards):
    """Copy-paste posts for the Facebook groups and r/jonincards (PLACEHOLDER: 3 a week, no hard sell)."""
    by = {p['kind']: p for p in posts}
    out = []
    if 'top_sale' in by:
        p = by['top_sale']
        c = cards.get(p.get('card'), {})
        out.append({'title': f"Top sale this week: {c.get('name', '')}", 'image': p['images'][0],
                    'text': p['caption'].split('\n\n')[0].replace(' 🔥', '') +
                    f"\n\nI track every Naruto CCG sale on jonin.cards (free). Full sale history for this card: {p['link']}"})
    if 'guide' in by:
        p = by['guide']
        out.append({'title': p['title'], 'image': p['images'][0],
                    'text': f"Wrote up a free guide: {p['title']}\n\n{p['caption'].split(chr(10) + chr(10))[1]}\n\n{p['link']}"})
    if 'most_valuable' in by:
        p = by['most_valuable']
        body = p['caption'].split('\n\n')
        out.append({'title': p['title'], 'image': p['images'][0],
                    'text': body[0].replace(' 💰', '') + '\n\n' + body[1] + f"\n\nFull list with photos of the sold copies: {p['link']}"})
    return out


# ---------- preview page + email

def preview(data):
    e = lambda s: __import__('html').escape(str(s or ''))
    w = data['week']

    def block(p):
        imgs = ''.join(f'<img src="{u}" alt="">' for u in p['images']) or '<div class="ph">Last week\'s market report slides, posted once you approve the report</div>'
        return (f'<div class="post"><div class="imgs">{imgs}</div><div><h3>{e(p["slot"].title())} {e(p["day"])} · {e(p["at"])} · {e(p["kind"])}</h3>'
                f'<pre>{e(p["caption"]) or "(the report caption)"}</pre>' + (f'<a href="{e(p["link"])}">{e(p["link"])}</a>' if p['link'] else '') + '</div></div>')

    packs = ''.join(f'<div class="post"><div class="imgs"><img src="{p["image"]}" alt=""></div><div><h3>{e(p["title"])}</h3><pre>{e(p["text"])}</pre></div></div>'
                    for p in data['pack'])
    status = '<b style="color:#5fbf77">APPROVED</b>' if data['status'] == 'approved' else '<b style="color:#e0603f">DRAFT, waiting on you</b>'
    html = f'''<!doctype html><html><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><meta name="description" content="Jonin social posts for the week of {w} (private preview).">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Jonin social week {w}</title>
<style>body{{background:#15120f;color:#f7f1e3;font:15px/1.5 Inter,system-ui,sans-serif;max-width:1000px;margin:0 auto;padding:24px}}
.post{{display:flex;gap:18px;border-top:1px solid #2e2822;padding:18px 0}}.imgs img{{width:260px;border-radius:8px;display:block;margin-bottom:6px}}
.ph{{width:260px;height:325px;background:#1e1a16;border-radius:8px;display:flex;align-items:center;justify-content:center;text-align:center;color:#bdb2a2;padding:16px;box-sizing:border-box}}
pre{{white-space:pre-wrap;font:14px/1.5 Inter,system-ui,sans-serif;color:#e8e0cf}}h3{{margin:0 0 6px;color:#e0603f}}a{{color:#e0603f}}</style></head><body>
<h1>Social week of {w}</h1><p>{status}. Instagram + Facebook Page, one post a day at {POST_AT} New York.</p>
{''.join(block(p) for p in data['posts'])}
<h2 style="margin-top:40px">Groups pack: post these yourself</h2><p>For the Facebook groups and r/jonincards. Long-press an image to save it.</p>{packs}
</body></html>'''
    out = PUBLIC / 'social' / w
    out.mkdir(parents=True, exist_ok=True)
    (out / 'index.html').write_text(html)


def notify(data):
    import supa
    w = data['week']
    lines = [f"Next week's Instagram + Facebook posts are ready for you to check (about 15 minutes after this email):",
             f"{SITE}/social/{w}/", '',
             *[f"  {p['slot'].title()} {p['day']}: {p['title']}" for p in data['posts']], '',
             'To approve:',
             '1. Open https://github.com/davidjoh140/jonin-site/actions/workflows/social-week.yml',
             '2. Click "Run workflow" (right side). Set "action" to approve and "week" to ' + w + '.',
             '   To drop a day, type it in "skip", e.g. wed,fri. Click the green "Run workflow".',
             'Nothing posts until you approve. The groups pack (copy-paste posts for the Facebook groups and r/jonincards) is at the bottom of the page.']
    supa.insert('email_outbox', [{'subject': f'Jonin posts for the week of {w} are waiting on you', 'body_text': '\n'.join(lines)}],
                returning=False)


def approve(week, skip):
    p = DIR / f'{week}.json'
    if not p.exists():
        sys.exit(f'No posts built for {week}.')
    data = json.loads(p.read_text())
    bad = [s for s in skip if s not in [x for x, _ in SLOTS]]
    if bad:
        sys.exit(f'"skip" must be days like mon,wed (got {bad}).')
    for x in data['posts']:
        x['skip'] = x['slot'] in skip
    data['status'] = 'approved'
    hist = data.pop('hist', None)                 # the rotation moves on only once a week is approved
    if hist:
        for x in data['posts']:
            if x.get('card') and not x['skip']:
                hist['cards'][x['card']] = x['day']
        (DIR / 'history.json').write_text(json.dumps(hist, indent=1, ensure_ascii=False) + '\n')
    p.write_text(json.dumps(data, indent=1, ensure_ascii=False) + '\n')
    preview(data)
    print(f'{week} approved; skipping {skip or "nothing"}')


# ---------- posting (Meta Graph API)

def now_ny():
    return datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=TZ_OFFSET)


def report_post(p):
    """Fill the Monday slot from the approved weekly report: its slides (as JPEGs) + caption."""
    snap_p = HERE / 'reports' / 'weekly' / f"{p['report_week']}.json"
    snap = json.loads(snap_p.read_text()) if snap_p.exists() else {}
    if snap.get('status') != 'approved' or not snap.get('slides'):
        return False
    src = PUBLIC / 'reports' / 'weekly' / p['report_week'] / 'instagram'
    urls, made = [], False
    for name in snap['slides']:
        jpg = src / (pathlib.Path(name).stem + '.jpg')
        if not jpg.exists():   # reports approved before Dec 9 only have PNGs; Instagram needs JPEGs
            Image.open(src / name).convert('RGB').save(jpg, quality=90, optimize=True)
            made = True
        urls.append(f"{SITE}/reports/weekly/{p['report_week']}/instagram/{jpg.name}")
    if made:
        return False       # new files go live after this run's commit; post on the next hourly run
    p['images'], p['caption'] = urls, snap['caption']
    p['link'] = f"{SITE}/news/{snap.get('news', '')}/"
    return True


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


def due(p, now):
    t = datetime.datetime.fromisoformat(f"{p['day']}T{p['at']}")
    return now.replace(tzinfo=None) >= t


def post(dry):
    token = os.environ.get('META_TOKEN', '')
    dry = dry or not token
    now = now_ny()
    errors = []
    acct = None
    for f in sorted(DIR.glob('20*.json')):
        data = json.loads(f.read_text())
        if data.get('status') != 'approved':
            continue
        changed = False
        for p in data['posts']:
            done = p.setdefault('posted', {})
            if p.get('skip') or (done.get('ig') and done.get('fb')) or done.get('tries', 0) >= MAX_TRIES or not due(p, now):
                continue
            if p['kind'] == 'report' and not p['images']:
                if not report_post(p):
                    late = now.date() - datetime.date.fromisoformat(p['day'])
                    if late.days > REPORT_GRACE_DAYS:
                        p['skip'] = True
                        changed = True
                        print(f"{p['day']} report: never approved, dropped")
                    continue
                changed = True
            if dry:
                print(f"[dry run] {p['day']} {p['kind']}: {len(p['images'])} image(s)\n{p['caption']}\n")
                continue
            try:
                acct = acct or accounts(token)
                page, ptoken, ig = acct
                if not done.get('ig'):
                    done['ig'] = post_ig(ig, token, p['images'], p['caption'])
                if not done.get('fb'):
                    done['fb'] = post_fb(page, ptoken, p['images'], p['caption'])
                print(f"{p['day']} {p['kind']} posted: {done}")
            except Exception as e:
                done['tries'] = done.get('tries', 0) + 1
                if done['tries'] in (1, MAX_TRIES):      # email on the first failure and when it gives up
                    errors.append(f"{p['day']} {p['kind']} (try {done['tries']} of {MAX_TRIES}): {e}")
                print(f"{p['day']} {p['kind']} failed: {e}")
            changed = True
        if changed:
            f.write_text(json.dumps(data, indent=1, ensure_ascii=False) + '\n')
    if errors:
        print('\n'.join(errors))
        alert(errors)
        sys.exit(1)


def alert(errors):
    """Email David when a post fails (once per failure, on its first try)."""
    try:
        import supa
        supa.insert('email_outbox', [{'subject': 'Jonin social post failed', 'body_text':
                    f'A scheduled post did not go out. It retries every hour, up to {MAX_TRIES} tries.\n\n' + '\n'.join(errors) +
                    '\n\nDetails: https://github.com/davidjoh140/jonin-site/actions/workflows/social-week.yml'}], returning=False)
    except Exception as e:
        print('alert email failed:', e)


def next_monday(today=None):
    t = today or datetime.date.today()
    return t + datetime.timedelta(days=(7 - t.weekday()) % 7 or 7)


if __name__ == '__main__':
    sys.path.insert(0, str(HERE))
    a = sys.argv[1:]
    if not a or a[0] not in ('build', 'approve', 'post', 'check'):
        sys.exit('usage: social_week.py build [YYYY-MM-DD] [--notify] | approve YYYY-MM-DD [--skip mon,wed] | post [--dry-run] | check')
    if a[0] == 'check':   # does META_TOKEN reach the Page and Instagram? Posts nothing.
        tok = os.environ.get('META_TOKEN', '')
        if not tok:
            sys.exit('META_TOKEN is not set (GitHub > Settings > Secrets and variables > Actions).')
        page, ptok, ig = accounts(tok)
        pg = g('get', page, access_token=ptok, fields='name')
        u = g('get', ig, access_token=tok, fields='username')
        print(f"OK: Facebook Page '{pg['name']}' ({page}), Instagram @{u['username']} ({ig}). Ready to post.")
        sys.exit(0)
    wk = next((x for x in a[1:] if re.fullmatch(r'\d{4}-\d{2}-\d{2}', x)), '')
    if a[0] == 'build':
        d = build(wk or next_monday().isoformat())
        if '--notify' in a:
            notify(d)
    elif a[0] == 'approve':
        sk = a[a.index('--skip') + 1] if '--skip' in a and a.index('--skip') + 1 < len(a) else ''
        approve(wk, [s.strip().lower() for s in sk.split(',') if s.strip()])
    else:
        post('--dry-run' in a)
