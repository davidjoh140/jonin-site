"""Instagram carousel for the weekly market report (David, Dec 7 2026): 1080x1350 PNG slides in Jonin's colors.

render(snap, cards, out_dir) -> [Path, ...]. Slides with nothing to show (no records, no movers) are left out.
Fonts are in pipeline/fonts (Baloo 2 + Inter, SIL Open Font License).
"""
import io
import pathlib

from PIL import Image, ImageDraw, ImageFont

HERE = pathlib.Path(__file__).resolve().parent
W, H = 1080, 1350
PAD = 72
BG, PANEL, LINE = (21, 18, 15), (30, 26, 22), (46, 40, 34)
INK, MUTE, ACC, GREEN = (247, 241, 227), (189, 178, 162), (224, 96, 63), (95, 191, 119)
_IMG = {}


def font(kind, size, weight):
    f = ImageFont.truetype(str(HERE / 'fonts' / ('Baloo2.ttf' if kind == 'b' else 'Inter.ttf')), size)
    try:
        if kind == 'b':
            f.set_variation_by_name(weight)
        else:
            f.set_variation_by_axes([min(32, max(14, size)), {'Regular': 400, 'Medium': 500, 'SemiBold': 600, 'Bold': 700, 'ExtraBold': 800}[weight]])
    except Exception:
        pass
    return f


def fit(d, text, f, width):
    """text cut with … so it fits width."""
    if d.textlength(text, font=f) <= width:
        return text
    while text and d.textlength(text + '…', font=f) > width:
        text = text[:-1]
    return text.rstrip() + '…'


def money(v):
    v = float(v)
    return f'${v:,.0f}' if v >= 100 or v == int(v) else f'${v:,.2f}'


def card_img(url):
    if url in _IMG:
        return _IMG[url]
    im = None
    if url and url.startswith('https://'):
        try:
            import requests
            r = requests.get(url, timeout=20)
            r.raise_for_status()
            im = Image.open(io.BytesIO(r.content)).convert('RGBA')
        except Exception as e:
            print('image skipped:', url, e)
    _IMG[url] = im
    return im


def paste_card(img, url, box):
    """Card scan fitted inside box (x, y, w, h), rounded corners; a plain panel when there's no scan."""
    x, y, w, h = box
    im = card_img(url)
    d = ImageDraw.Draw(img)
    if im is None:
        d.rounded_rectangle((x, y, x + w, y + h), 18, fill=PANEL, outline=LINE, width=2)
        return
    s = min(w / im.width, h / im.height)
    im = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS)
    mask = Image.new('L', im.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, im.width - 1, im.height - 1), max(8, im.width // 22), fill=255)
    img.paste(im, (x + (w - im.width) // 2, y + (h - im.height) // 2), mask)


def base(eyebrow, title):
    img = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(img)
    try:
        logo = Image.open(HERE.parent / 'public' / 'logo-mark.png').convert('RGBA')
        logo = logo.resize((int(logo.width * 56 / logo.height), 56), Image.LANCZOS)
        img.paste(logo, (PAD, 60), logo)
        lx = PAD + logo.width + 12
    except Exception:
        lx = PAD
    d.text((lx, 50), 'JONIN', font=font('b', 52, 'ExtraBold'), fill=INK)
    f = font('i', 24, 'SemiBold')
    d.text((W - PAD - d.textlength('WEEKLY MARKET REPORT', font=f), 72), 'WEEKLY MARKET REPORT', font=f, fill=MUTE)
    d.line((PAD, 140, W - PAD, 140), fill=LINE, width=2)
    d.text((PAD, 172), eyebrow.upper(), font=font('i', 26, 'Bold'), fill=ACC)
    d.text((PAD, 206), title, font=font('b', 72, 'ExtraBold'), fill=INK)
    f = font('i', 26, 'Medium')
    d.text((PAD, H - 78), 'jonin.cards', font=f, fill=MUTE)
    return img, d


def name_of(cards, key):
    c = cards.get(key) or {}
    return (c.get('name') or key), (c.get('n') or '')


def rows_slide(eyebrow, title, items, cards, right, sub, accent=None, max_rows=10):
    """A list slide: card name + number, a grey second line, a big value on the right."""
    img, d = base(eyebrow, title)
    y, rowh = 330, min(92, (H - 140 - 330) // max(1, min(len(items), max_rows)))
    fname, fsub, fval = font('i', 32, 'SemiBold'), font('i', 23, 'Regular'), font('b', 44, 'ExtraBold')
    for i, x in enumerate(items[:max_rows]):
        nm, n = name_of(cards, x['card'])
        val = right(x)
        vw = d.textlength(val, font=fval)
        d.text((PAD, y + 4), f'{i + 1}', font=font('b', 38, 'ExtraBold'), fill=MUTE)
        tx = PAD + 62
        d.text((tx, y), fit(d, f'{nm}  {n}', fname, W - PAD - vw - 28 - tx), font=fname, fill=INK)
        d.text((tx, y + 42), fit(d, sub(x), fsub, W - PAD - vw - 28 - tx), font=fsub, fill=MUTE)
        d.text((W - PAD - vw, y + 2), val, font=fval, fill=(accent(x) if accent else ACC))
        y += rowh
        if i < min(len(items), max_rows) - 1:
            d.line((tx, y - 12, W - PAD, y - 12), fill=LINE, width=1)
    return img


def render(snap, cards, out_dir):
    import market_week as MW
    out_dir = pathlib.Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob('slide-*.*'):
        old.unlink()
    t = snap['totals']
    slides = []

    # 1. cover
    days, yr = MW.week_name(snap['week']).rsplit(', ', 1)
    img, d = base('Naruto card market · week of', days)
    d.text((PAD, 296), yr, font=font('b', 40, 'Bold'), fill=MUTE)
    for i, (v, k) in enumerate(((f"{t['sales']:,}", 'sales'), (money(t['dollars']), 'total sold'))):
        x = PAD + i * 476
        d.rounded_rectangle((x, 380, x + 456, 540), 22, fill=PANEL, outline=LINE, width=2)
        d.text((x + 30, 396), v, font=font('b', 76, 'ExtraBold'), fill=INK)
        d.text((x + 32, 492), k, font=font('i', 26, 'Medium'), fill=MUTE)
    if snap['top']:
        x = snap['top'][0]
        c = cards.get(x['card']) or {}
        paste_card(img, c.get('img'), (PAD, 590, 430, 600))
        tx = PAD + 470
        d.text((tx, 640), 'TOP SALE', font=font('i', 26, 'Bold'), fill=ACC)
        d.text((tx, 676), money(x['price']), font=font('b', 96, 'ExtraBold'), fill=INK)
        fn = font('i', 34, 'SemiBold')
        nm, n = name_of(cards, x['card'])
        yy = 810
        for line in wrap(d, nm, fn, W - PAD - tx)[:3]:
            d.text((tx, yy), line, font=fn, fill=INK)
            yy += 44
        fs = font('i', 26, 'Regular')
        d.text((tx, yy + 6), n, font=fs, fill=MUTE)
        for line in wrap(d, x['version'], fs, W - PAD - tx)[:3]:
            yy += 36
            d.text((tx, yy + 6), line, font=fs, fill=MUTE)
    slides.append(img)

    # 2. top sales
    if snap['top']:
        slides.append(rows_slide('This week', f'Top {len(snap["top"])} sales', snap['top'], cards,
                                 lambda x: money(x['price']), lambda x: x['version']))
    # 3. records
    if snap['records']:
        slides.append(rows_slide('This week', 'New records', snap['records'], cards, lambda x: money(x['price']),
                                 lambda x: x['tags'][0] if len(x['tags']) == 1 else f"{x['tags'][0]} +{len(x['tags']) - 1} more", max_rows=8))
    # 4. movers
    mv = snap['movers']['up'][:4] + snap['movers']['down'][:4]
    if mv:
        slides.append(rows_slide('Last sale vs this week', 'Movers', mv, cards,
                                 lambda m: f"{'+' if m['pct'] > 0 else '−'}{abs(m['pct']):.0f}%",
                                 lambda m: f"{money(m['prev'])} → {money(m['price'])} · {m['version']}",
                                 accent=lambda m: GREEN if m['pct'] > 0 else ACC, max_rows=8))
    # 5. card to watch
    if snap.get('watch'):
        wch = snap['watch']
        c = cards.get(wch['card']) or {}
        img, d = base('Card to watch', 'Card to watch')
        paste_card(img, c.get('img'), ((W - 520) // 2, 330, 520, 720))
        fn = font('i', 40, 'Bold')
        nm, n = name_of(cards, wch['card'])
        line = fit(d, f'{nm}  {n}', fn, W - 2 * PAD)
        d.text(((W - d.textlength(line, font=fn)) // 2, 1080), line, font=fn, fill=INK)
        fs = font('i', 28, 'Regular')
        yy = 1140
        for ln in wrap(d, wch.get('why') or '', fs, W - 2 * PAD)[:2]:
            d.text(((W - d.textlength(ln, font=fs)) // 2, yy), ln, font=fs, fill=MUTE)
            yy += 38
        slides.append(img)
    # 6. call to action
    img, d = base('Every sale, every card', 'Full report')
    fb = font('b', 64, 'ExtraBold')
    for i, ln in enumerate(('Prices, sold listings', 'and free alerts at', 'jonin.cards')):
        d.text((PAD, 420 + i * 86), ln, font=fb, fill=ACC if i == 2 else INK)
    d.text((PAD, 720), 'Link in bio', font=font('i', 34, 'SemiBold'), fill=MUTE)
    slides.append(img)

    paths = []
    for i, s in enumerate(slides):
        p = out_dir / f'slide-{i + 1}.png'
        s.save(p, optimize=True)
        s.convert('RGB').save(p.with_suffix('.jpg'), quality=90, optimize=True)   # JPEG copy for the Instagram API
        paths.append(p)
    return paths


def wrap(d, text, f, width):
    words, lines, cur = (text or '').split(), [], ''
    for w in words:
        t = (cur + ' ' + w).strip()
        if d.textlength(t, font=f) <= width or not cur:
            cur = t
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines
