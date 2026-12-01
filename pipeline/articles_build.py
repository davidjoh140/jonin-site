"""Articles for jonin.cards, built by build_pages.py.

Articles live in pipeline/articles/<slug>.md: a front-matter block, then the body in simple Markdown.
  ---
  title: ...            (required; the on-page heading)
  seo_title: ...        (optional; shorter Google/tab title, ~60 chars. Defaults to title)
  description: ...      (search/social snippet)
  date: 2026-11-25      (publish date)
  cover: P:PR088        (card whose scan is the cover image; defaults to the first card mentioned)
  tag: Top sales        (label on the articles list tile; defaults to Guide)
  group: Identification (section on the guides hub: Identification, Collecting or Market values; defaults to Guides)
  updated: 2026-12-01   (last real content change; shown on the page and used as dateModified. Defaults to date)
  draft: true           (built at its URL but hidden: noindex, not listed, not in the sitemap, no "Featured in")
  ---
Body: blank-line paragraphs, ## / ### headings, "- " lists, **bold**, *italic*, [text](url).
Sales: {{sale 123}} on its own line = that exact sale (card scan, price, version, where/when, link). Sale IDs come
       from the "Add a sale" list on jonin.cards/admin; build reads them from pipeline/article_sales.json (export_cards.py).
Cards: {{card SET:NUM}} on its own line = a card block (scan, set, top sale, eBay sale link, card page);
       {{cards SET:NUM, SET:NUM}} on its own line = a row of card tiles; [[SET:NUM]] inline = a link to the card page.
Photos: {{figs SRC | ALT | CAPTION ;; SRC | ALT | CAPTION}} on its own line = a row of captioned photos
       (site paths like /img/guide/x.webp, or https URLs).
Tables: rows of "| a | b |" lines; the first row is the header (a "|---|" separator row is optional).
Guides: {{editions}} on its own line = the live set table of 1st Edition / Unlimited status and stamp position.
"""
import datetime, html, os, re, shutil
from urllib.parse import quote

ARTICLES = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'articles')
INSTAGRAM = 'https://www.instagram.com/jonin.cards/'
FEATURED = {}   # "SET:NUM" -> [(slug, title)] of published articles that mention the card
SALES_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'article_sales.json')
SALES = {}      # sale id (str) -> {c, p, d, v, src, url}


def load_sales():
    import json
    SALES.clear()
    if os.path.exists(SALES_FILE):
        SALES.update(json.load(open(SALES_FILE, encoding='utf-8')))
B = None        # build_pages module, set by setup()


def setup(build_pages):
    global B
    B = build_pages


def parse_article(path):
    raw = open(path, encoding='utf-8').read()
    m = re.match(r'^---\s*\n(.*?)\n---\s*\n(.*)$', raw, re.S)
    meta, body = {}, (m.group(2) if m else raw)
    if m:
        for line in m.group(1).splitlines():
            if ':' in line:
                k, v = line.split(':', 1)
                meta[k.strip().lower()] = v.strip()
    meta['slug'] = os.path.splitext(os.path.basename(path))[0]
    meta['draft'] = meta.get('draft', '').lower() in ('true', 'yes', '1')
    meta['body'] = body
    keys = []
    for kind, grp, inl in re.findall(r'\{\{(cards?|sales?)\s+([^}]+)\}\}|\[\[([^\]]+)\]\]', body):
        for k in (grp or inl).split(','):
            k = k.strip()
            if kind.startswith('sale'):
                k = SALES.get(k, {}).get('c', '')
            if k:
                keys.append(k)
    meta['refs'] = list(dict.fromkeys(keys))
    return meta


def load_articles():
    if not os.path.isdir(ARTICLES):
        return []
    arts = [parse_article(os.path.join(ARTICLES, f)) for f in sorted(os.listdir(ARTICLES)) if f.endswith('.md')]
    return sorted([a for a in arts if a.get('title')], key=lambda a: (a.get('date', ''), a['slug']), reverse=True)


def set_featured(arts, cards_by_key):
    FEATURED.clear()
    LIVE.clear()
    LIVE.update(a['slug'] for a in arts if not a['draft'])
    for a in arts:
        if not a['draft']:
            for k in a['refs']:
                if k in cards_by_key:
                    FEATURED.setdefault(k, []).append((a['slug'], a['title']))


LIVE = set()    # slugs of published (non-draft) articles, filled by set_featured(): other pages link only these


def guide_link(slug, text, anchor=''):
    """<a> to a published guide, or '' while it's a draft (a hidden page gets no links from the rest of the site)."""
    return f'<a href="/articles/{slug}/{anchor}">{text}</a>' if slug in LIVE else ''


def featured_in(c):
    arts = FEATURED.get(c['s'] + ':' + c['n'])
    if not arts:
        return ''
    return '<p class="featin">📰 Featured in ' + ' · '.join(
        f'<a href="/articles/{sl}/">{B.e(t)}</a>' for sl, t in arts) + '</p>'


def inline_md(t, cards_by_key):
    t = B.e(t).replace('&#x27;', "'")

    def cardlink(m):
        c = cards_by_key.get(html.unescape(m.group(1)).strip())
        return f'<a href="/card/{B.slug(c)}/">{B.e(c["name"])} {B.e(c["n"])}</a>' if c else m.group(0)
    t = re.sub(r'\[\[([^\]]+)\]\]', cardlink, t)
    def mdlink(m):
        url = m.group(2)
        if 'ebay.com/' in url and 'customid=' not in url:
            # eBay links typed into article text get the affiliate tag too (plan v2 step 2, 2026-12-01).
            url += ('&amp;' if '?' in url else '?') + B.e(B.epn('article-text').lstrip('&'))
            return f'<a href="{url}" target="_blank" rel="sponsored noopener">{m.group(1)}</a>'
        return (f'<a href="{url}"' + (' target="_blank" rel="noopener"' if url.startswith('http') else '')
                + f'>{m.group(1)}</a>')
    t = re.sub(r'\[([^\]]+)\]\(([^)\s]+)\)', mdlink, t)
    t = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', t)
    return re.sub(r'(?<![*\w])\*(?!\s)(.+?)\*', r'<i>\1</i>', t)


def sale_link(url, src, card=''):
    if not url:
        return ' · Private sale' if src in ('', 'Private') else ' · ' + B.e(src)
    ebay = 'ebay.com' in url
    href = url + (("&" if "?" in url else "?") + B.epn('article', card).lstrip("&") if ebay else '')
    where = 'eBay' if ebay else (src if src and src not in ('Private', 'Other') else 'the sale')
    return (f' · <a href="{B.e(href)}" target="_blank" rel="{"sponsored " if ebay else ""}noopener">'
            f'See it on {B.e(where)} ↗</a>')


def sale_slab(sid):
    """Site path of the saved listing photo (the sold slab) for sale id sid, or '' (see export_cards.sale_photo)."""
    d = os.path.join(B.ROOT, 'img', 'sales')
    if not sid or not os.path.isdir(d):
        return ''
    for f in sorted(os.listdir(d)):
        if f == f'{sid}.jpg' or f.endswith(f'-{sid}.jpg'):
            return f'/img/sales/{f}'
    return ''


def card_block(c, s, sale=None):
    e = B.e
    slab = sale_slab(sale.get('id')) if sale else ''
    if slab:   # a {{sale}} block shows the actual copy that sold, when we have its photo
        img = (f'<img class="slab" loading="lazy" src="{e(slab)}" alt="{e(c["name"])} {e(c["n"])} {e(sale["v"])} '
               f'Naruto card, the copy that sold for {e(B.money(sale["p"]))}" width="600" height="1000">')
    else:
        img = (f'<img loading="lazy" src="{e(c["img"])}" alt="{e(c["name"])} {e(c["n"])} Naruto CCG card" width="750" height="1050">'
               if re.match(r'^https://', c.get('img') or '') else f'<span class="noimg sm"><b>{e(c["n"])}</b></span>')
    top = c.get('top') or []
    if sale:
        label, price, ver, day, url, src = 'Sold for', sale['p'], sale['v'], sale['d'], sale['url'], sale['src']
    else:
        label, price, ver, day = 'Top sale', (top[4] if len(top) > 4 else None), (top[2] if len(top) > 2 else ''), (top[3] if len(top) > 3 else '')
        url, src = (top[5] if len(top) > 5 else ''), (top[6] if len(top) > 6 else '')
    sale = ''
    if price:
        sale = (f'<dl><dt>{label}</dt><dd><b class="band">{e(B.money(price))}</b></dd>'
                f'<dt>Version</dt><dd>{e(ver) or "—"}</dd><dt>Sold</dt><dd>{e(day) or "—"}{sale_link(url, src, B.slug(c))}</dd></dl>')
    card = B.slug(c)
    return (f'<figure class="acard"><a class="mvart" href="/card/{card}/">{img}</a><figcaption>'
            f'<h3><a href="/card/{card}/">{e(c["name"])}</a></h3>'
            f'<p class="mt"><span class="stag">{B.sym_img(s)}{e(s["name"])}</span> · {e(c["n"])} · {e(c["r"])}</p>{sale}'
            f'<p class="btns"><a class="ghostbtn" href="/card/{card}/">Card page</a>'
            f'<a class="ghostbtn" href="/club/?card={quote(c["s"] + ":" + c["n"])}&amp;name={quote(c["name"])}">🔔 Alerts</a></p>'
            f'</figcaption></figure>')


# Styles for {{figs}} and {{editions}}, inlined on the articles that use them so pages.css (and every page's
# ?v= stamp) doesn't change.
GUIDE_CSS = ('<style>.figs{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;margin:8px 0 22px}'
             '.figs figure{margin:0;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px}'
             '.figs img{width:100%;height:auto;display:block;border-radius:8px}'
             '.figs figcaption{font-size:14px;color:var(--mute);margin-top:8px;line-height:1.45}'
             '.edtbl{width:100%;border-collapse:collapse;font-size:15px;margin:8px 0 22px}'
             '.edtbl th,.edtbl td{text-align:left;padding:7px 8px;border-top:1px solid var(--line)}'
             '.edtbl th{color:var(--mute);font-weight:600;font-size:13px}.edtbl td.n{color:var(--mute);width:2.5em}</style>')


# Articles look (David, 2026-11-30): list tiles with a Read button, roomier article text, a sticky
# "In this article" box (dropdown on phones), bolder links and solid buttons. Inlined on article pages and
# the articles list so pages.css (and every page's ?v= stamp) doesn't change.
ARTICLE_CSS = '<style>.sethead .btns{display:none}.alist.big{max-width:none;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:20px;margin-top:8px}.alist.big li{display:flex}.alist.big a{flex-direction:column;align-items:stretch;gap:0;padding:0;overflow:hidden;border-radius:16px;width:100%;transition:transform .15s ease,border-color .15s ease,box-shadow .15s ease}.alist.big a:hover{transform:translateY(-3px);border-color:var(--acc);box-shadow:0 10px 28px rgba(0,0,0,.35)}.alist.big .cov{position:relative;display:block;height:250px;overflow:hidden;background:var(--panel);border-bottom:1px solid var(--line)}.alist.big .cov::before{content:"";position:absolute;inset:-30px;background:var(--bg) center/cover;filter:blur(22px) brightness(.45) saturate(1.2)}.alist.big .cov img{position:relative;display:block;height:100%;width:auto;max-width:none;aspect-ratio:750/1050;margin:0 auto;padding:16px 0;box-sizing:border-box;object-fit:contain;border-radius:0;filter:drop-shadow(0 8px 18px rgba(0,0,0,.5));transition:transform .2s ease}.alist.big a:hover .cov img{transform:scale(1.04) rotate(-1.5deg)}.alist.big a>div{display:flex;flex-direction:column;flex:1;padding:16px 18px 18px}.alist.big .tag{align-self:flex-start;font:700 11px/1 Inter,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--acc);background:color-mix(in srgb,var(--acc) 14%,transparent);border-radius:999px;padding:5px 9px;margin-bottom:10px}.alist.big b{font-size:23px;line-height:1.2;color:var(--ink)}.alist.big span.d{margin-top:6px}.alist.big p{font-size:15px;line-height:1.55;color:color-mix(in srgb,var(--ink) 78%,var(--mute));margin:10px 0 16px;flex:1}.alist .read{align-self:flex-start;display:inline-flex;align-items:center;gap:6px;background:var(--acc);color:#1A0F02;font:700 14px/1 Inter,sans-serif;padding:10px 16px;border-radius:10px}.alist a:hover .read{background:var(--acc2)}.postwrap{display:grid;grid-template-columns:minmax(0,720px) 240px;gap:56px;align-items:start}.toc{position:sticky;top:20px;margin-top:8px;padding:16px 18px;background:var(--panel);border:1px solid var(--line);border-radius:14px}.toc h4{margin:0 0 10px;font:700 12px/1 Inter,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--mute)}.toc a{display:block;padding:7px 10px;margin:0 -10px;border-radius:8px;color:var(--ink);text-decoration:none;font-size:14px;line-height:1.35}.toc a:hover{background:var(--line);color:var(--acc)}.toc a.on{color:var(--acc);background:color-mix(in srgb,var(--acc) 12%,transparent)}@media (max-width:1000px){.postwrap{grid-template-columns:1fr}.toc{position:static;order:-1;margin:0 0 6px}}.post{max-width:720px}.post>.mt{color:var(--mute);margin:0 0 26px;padding-bottom:20px;border-bottom:1px solid var(--line2)}.post>p,.post>ul{font-size:18px;line-height:1.75;margin:0 0 20px;color:color-mix(in srgb,var(--ink) 92%,var(--mute))}.post>ul li{margin-bottom:6px}.post>h2{font:700 28px/1.2 "Baloo 2",sans-serif;margin:52px 0 14px;padding-left:14px;border-left:4px solid var(--acc);scroll-margin-top:20px}.post>h3{margin:32px 0 10px}.post>p a,.post>ul li a,.figs figcaption a{color:var(--acc);font-weight:600;text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:3px;text-decoration-color:color-mix(in srgb,var(--acc) 55%,transparent)}.post>p a:hover,.post>ul li a:hover,.figs figcaption a:hover{text-decoration-color:var(--acc);color:var(--acc2)}.post .acard dd a{text-decoration:none}.figs figcaption{font-size:15px!important;color:color-mix(in srgb,var(--ink) 80%,var(--mute))!important}.figs figure{border-radius:14px!important}.acard{padding:20px;gap:22px;border-radius:16px}.acard dl{border-radius:12px;border:1px solid var(--line)}.acard .band{font-size:26px}.acard .btns{display:flex;flex-wrap:wrap;gap:10px}.post a.ghostbtn{font-weight:700;padding:11px 18px;border-radius:10px;font-size:15px}.post .acard .btns a.ghostbtn:first-child{background:var(--acc);border-color:var(--acc);color:#1A0F02}.post .acard .btns a.ghostbtn:first-child:hover{background:var(--acc2);border-color:var(--acc2)}.post .acard .btns a.ghostbtn:first-child::after{content:" →"}.acard h3 a:hover{color:var(--acc);text-decoration:underline;text-underline-offset:3px}.post .acard dd a[href*="ebay"]{display:inline-flex;align-items:center;margin-left:4px;padding:3px 10px;border-radius:999px;border:1px solid var(--acc);color:var(--acc);font-weight:600;font-size:13px}.post .acard dd a[href*="ebay"]:hover{background:var(--acc);color:#1A0F02}.post .others h2,.others h2{font-size:24px}.chip{padding:7px 14px 7px 7px;font-size:14px;font-weight:500}.chip:hover{border-color:var(--acc);color:var(--acc)}.others .alist{grid-template-columns:repeat(auto-fill,minmax(280px,1fr));max-width:none}.others .alist a{padding:16px 18px;border-radius:14px;flex-direction:column;align-items:flex-start;gap:6px}.others .alist a::after{content:"Read article →";color:var(--acc);font-weight:700;font-size:14px;margin-top:6px}.others .alist a:hover{border-color:var(--acc);transform:translateY(-2px)}.tocm{display:none}@media (max-width:1000px){.postwrap>.toc{display:none}.tocm{display:block;margin:0 0 26px;background:var(--panel);border:1px solid var(--line);border-radius:12px}.tocm summary{cursor:pointer;padding:12px 16px;font:700 14px Inter,sans-serif;color:var(--ink);list-style:none;display:flex;justify-content:space-between}.tocm summary::after{content:"▾";color:var(--acc)}.tocm[open] summary::after{content:"▴"}.tocm .toc{position:static;border:0;background:none;margin:0;padding:0 16px 12px}.tocm .toc h4{display:none}.post>.mt{margin-bottom:16px;border:0;padding:0}}</style>'


def h2_id(text, used):
    base = re.sub(r'[^a-z0-9]+', '-', re.sub(r'<[^>]+>', '', html.unescape(text)).lower()).strip('-')[:60] or 'section'
    i, k = 1, base
    while k in used:
        i += 1
        k = f'{base}-{i}'
    used.add(k)
    return k


def toc_html(body):
    """(desktop box, phone dropdown) linking to the article's ## headings; empty below 3 headings."""
    hs = re.findall(r'<h2 id="([^"]+)">(.*?)</h2>', body)
    if len(hs) < 3:
        return '', ''
    links = ''.join(f'<a href="#{i}">{B.e(re.sub(r":\s*\$[\d,.]+$", "", html.unescape(re.sub(r"<[^>]+>", "", t))))}</a>' for i, t in hs)
    box = f'<nav class="toc" aria-label="In this article"><h4>In this article</h4>{links}</nav>'
    return box, f'<details class="tocm"><summary>In this article</summary>{box}</details>'


def img_size(src):
    """(width, height) of a local .webp/.png under public/ read from its header (no Pillow: the CI SEO job doesn't
    install it, and the build must match there), or None. Lets {{figs}} photos reserve their space (no layout shift)."""
    import struct
    if not src.startswith('/') or src.startswith('//'):
        return None
    p = os.path.join(B.ROOT, src.split('?', 1)[0].lstrip('/'))
    try:
        with open(p, 'rb') as f:
            h = f.read(40)
    except OSError:
        return None
    if h[:8] == b'\x89PNG\r\n\x1a\n':
        return struct.unpack('>II', h[16:24])
    if h[:4] != b'RIFF' or h[8:12] != b'WEBP':
        return None
    kind = h[12:16]
    if kind == b'VP8 ':
        w, hh = struct.unpack('<HH', h[26:30])
        return w & 0x3fff, hh & 0x3fff
    if kind == b'VP8L':
        b = h[21:25]
        return 1 + (((b[1] & 0x3f) << 8) | b[0]), 1 + (((b[3] & 0xf) << 10) | (b[2] << 2) | ((b[1] & 0xc0) >> 6))
    if kind == b'VP8X':
        return 1 + int.from_bytes(h[24:27], 'little'), 1 + int.from_bytes(h[27:30], 'little')
    return None


FIGS_SEEN = [0]   # photos already placed on the current article: the first one loads eagerly (it's near the top)


def figs_block(spec, cards_by_key):
    """{{figs SRC | ALT | CAPTION ;; SRC | ALT | CAPTION}}: a row of photos with captions (site paths or https URLs)."""
    items = []
    for part in spec.split(';;'):
        f = [x.strip() for x in part.split('|')] + ['', '']
        src, alt, cap = f[0], f[1], f[2]
        if not (src.startswith('/') or src.startswith('https://')):
            continue
        wh = img_size(src)
        dims = f' width="{wh[0]}" height="{wh[1]}"' if wh else ''
        lazy = ' loading="lazy"' if FIGS_SEEN[0] else ''
        FIGS_SEEN[0] += 1
        items.append(f'<figure><img{lazy} decoding="async" src="{B.e(src)}" alt="{B.e(alt)}"{dims}>'
                     + (f'<figcaption>{inline_md(cap, cards_by_key)}</figcaption>' if cap else '') + '</figure>')
    return f'<div class="figs">{"".join(items)}</div>' if items else ''


def editions_table(sets_by_id):
    """{{editions}}: every main set with its 1st Edition / Unlimited status and stamp position, read from the
    sets table (sets.first_edition, sets.unlimited, sets.stamp_position) on each build, so it stays current."""
    rows = []
    for s in sorted((x for x in sets_by_id.values() if x.get('kind') == 'Main'), key=lambda x: int(x['id']) if str(x['id']).isdigit() else 999):
        rows.append(f'<tr><td class="n">{B.e(s["id"])}</td><td><a href="/set/{B.set_slug(s)}/">{B.e(s["name"])}</a></td>'
                    f'<td>{B.e(s.get("first") or "—")}</td><td>{B.e(s.get("unl") or "—")}</td><td>{B.e(s.get("stamp") or "—")}</td></tr>')
    return ('<table class="edtbl"><tr><th>Set</th><th>Name</th><th>1st Edition</th><th>Unlimited</th><th>Stamp</th></tr>'
            + ''.join(rows) + '</table>')


def md_table(block, cards_by_key):
    """Simple Markdown table: first row is the header; a |---| separator row is skipped."""
    rows = [[c.strip() for c in l.strip()[1:-1].split('|')] for l in block.splitlines()
            if not re.fullmatch(r'\|[\s:|-]+\|', l.strip())]
    if not rows:
        return ''
    head = ''.join(f'<th>{inline_md(c, cards_by_key)}</th>' for c in rows[0])
    body = ''.join('<tr>' + ''.join(f'<td>{inline_md(c, cards_by_key)}</td>' for c in r) + '</tr>' for r in rows[1:])
    return f'<table class="edtbl"><tr>{head}</tr>{body}</table>'


def article_body(a, cards_by_key, sets_by_id):
    out, used = [], set()
    FIGS_SEEN[0] = 0
    if re.search(r'\{\{(figs|editions)\b', a['body']) or re.search(r'(?m)^\s*\|.*\|\s*$', a['body']):
        out.append(GUIDE_CSS)
    for block in re.split(r'\n\s*\n', a['body'].strip()):
        b = block.strip()
        if b == '{{editions}}':
            out.append(editions_table(sets_by_id))
            continue
        mf = re.fullmatch(r'\{\{figs\s+(.+)\}\}', b, re.S)
        if mf:
            out.append(figs_block(mf.group(1), cards_by_key))
            continue
        m = re.fullmatch(r'\{\{(cards?|sales?)\s+([^}]+)\}\}', b)
        if m and m.group(1).startswith('sale'):
            for k in m.group(2).split(','):
                x = SALES.get(k.strip())
                if x and x['c'] in cards_by_key:
                    c = cards_by_key[x['c']]
                    out.append(card_block(c, sets_by_id[c['s']], dict(x, id=k.strip())))
        elif m:
            cs = [cards_by_key[k.strip()] for k in m.group(2).split(',') if k.strip() in cards_by_key]
            if m.group(1) == 'card':
                out += [card_block(c, sets_by_id[c['s']]) for c in cs]
            elif cs:
                out.append(f'<div class="grid">{"".join(B.tile(c, sets_by_id[c["s"]]) for c in cs)}</div>')
        elif all(l.strip().startswith('|') and l.strip().endswith('|') for l in b.splitlines()):
            out.append(md_table(b, cards_by_key))
        elif b.startswith('### '):
            out.append(f'<h3>{inline_md(b[4:], cards_by_key)}</h3>')
        elif b.startswith('## '):
            out.append(f'<h2 id="{h2_id(b[3:], used)}">{inline_md(b[3:], cards_by_key)}</h2>')
        elif all(l.strip().startswith('- ') for l in b.splitlines()):
            out.append('<ul>' + ''.join(f'<li>{inline_md(l.strip()[2:], cards_by_key)}</li>' for l in b.splitlines()) + '</ul>')
        else:
            out.append(f'<p>{inline_md(" ".join(b.splitlines()), cards_by_key)}</p>')
    return '\n'.join(out)


def nice_date(d):
    try:
        x = datetime.date.fromisoformat(d)
        return x.strftime('%b ') + str(x.day) + x.strftime(', %Y')
    except ValueError:
        return d


def share_row(url, title):
    u, t = quote(url, safe=''), quote(title, safe='')
    return ('<div class="share"><span>Share</span>'
            f'<a href="https://twitter.com/intent/tweet?url={u}&amp;text={t}" target="_blank" rel="noopener">X</a>'
            f'<a href="https://www.facebook.com/sharer/sharer.php?u={u}" target="_blank" rel="noopener">Facebook</a>'
            f'<a href="https://www.reddit.com/submit?url={u}&amp;title={t}" target="_blank" rel="noopener">Reddit</a>'
            f'<button type="button" data-copy="{B.e(url)}" onclick="navigator.clipboard.writeText(this.dataset.copy).then(()=>this.textContent=\'Copied ✓\')">Copy link</button>'
            f'<a class="igbtn" href="{INSTAGRAM}" target="_blank" rel="noopener">{B.IG_SVG}<span>Follow <b class="h">@jonin.cards</b></span></a></div>')


def cover_of(a, cards_by_key):
    return cards_by_key.get(a.get('cover', '')) or next((cards_by_key[k] for k in a['refs'] if k in cards_by_key), None)


def og_extra(w, h, alt, pub='', mod=''):
    """Open Graph extras: image size and alt (so link previews don't wait to measure the image), article dates."""
    e = B.e
    out = (f'<meta property="og:image:width" content="{w}"><meta property="og:image:height" content="{h}">'
           f'<meta property="og:image:alt" content="{e(alt)}">')
    if pub:
        out += f'\n<meta property="article:published_time" content="{e(pub)}">'
    if mod:
        out += f'<meta property="article:modified_time" content="{e(mod)}">'
    return out


def article_page(a, arts, cards_by_key, sets_by_id):
    e, SITE = B.e, B.SITE
    url = f'{SITE}/articles/{a["slug"]}/'
    title = a['title']
    desc = a.get('description') or title
    cover = cover_of(a, cards_by_key)
    has_cover = bool(cover and re.match(r'^https://', cover.get('img') or ''))
    img = cover['img'] if has_cover else SITE + '/og.png'
    img_w, img_h = (750, 1050) if has_cover else (1200, 630)   # card scans are 750x1050 (as on card pages); og.png 1200x630
    img_alt = B.card_alt(cover, sets_by_id[cover['s']]) if has_cover else 'Jonin: the Naruto CCG card database'
    pub = a.get('date', '')
    mod = a.get('updated') or pub
    words = len(re.findall(r'\w+', re.sub(r'\{\{.*?\}\}|\[\[.*?\]\]', '', a['body'])))  # card/sale blocks not counted
    mentioned = [cards_by_key[k] for k in a['refs'] if k in cards_by_key]
    more = [x for x in arts if x is not a and not x['draft']][:4]
    more_html = ('<section class="others"><h2>More articles</h2><ul class="alist">'
                 + ''.join(f'<li><a href="/articles/{x["slug"]}/"><div><b>{e(x["title"])}</b><span>{e(nice_date(x.get("date", "")))}</span></div></a></li>' for x in more)
                 + '</ul></section>') if more else ''
    chips = ''.join(f'<a class="chip" href="/card/{B.slug(c)}/">{e(c["name"])} {e(c["n"])}</a>' for c in mentioned)
    chips_html = f'<section class="others"><h2>Cards in this article</h2><div class="chips">{chips}</div></section>' if chips else ''
    body_html = article_body(a, cards_by_key, sets_by_id)
    toc_box, toc_drop = toc_html(body_html)
    draft = '<p class="draftnote">Draft: only people with this link can see it. Not listed or indexed yet.</p>' if a['draft'] else ''
    upd = f' · Updated <time datetime="{e(mod)}">{e(nice_date(mod))}</time>' if mod and mod != pub else ''
    body = (f'<nav class="crumb"><a href="/">All cards</a> › <a href="/articles/">Guides</a> › {e(title)}</nav>\n'
            f'{ARTICLE_CSS}<div class="postwrap"><article class="post">\n{draft}<h1>{e(title)}</h1>\n'
            f'<p class="mt"><time datetime="{e(pub)}">{e(nice_date(pub))}</time>{upd} · {max(1, round(words / 220))} min read</p>\n'
            f'{toc_drop}{body_html}\n'
            f'{share_row(url, title)}\n{chips_html}\n</article>{toc_box}</div>\n{more_html}\n')
    ld = B.ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'Article', 'headline': title, 'description': desc, 'url': url, 'mainEntityOfPage': url, 'inLanguage': 'en',
         'image': {'@type': 'ImageObject', 'url': img, 'width': img_w, 'height': img_h},
         'datePublished': pub, 'dateModified': mod, 'author': {'@type': 'Organization', 'name': 'Jonin', 'url': SITE},
         'publisher': {'@type': 'Organization', 'name': 'Jonin', 'url': SITE, 'sameAs': [INSTAGRAM, B.FB_URL]},
         'mentions': [{'@type': 'Thing', 'name': f"{c['name']} ({c['n']})", 'url': f'{SITE}/card/{B.slug(c)}/'} for c in mentioned]},
        B.crumbs(('Naruto CCG cards', SITE + '/'), ('Guides', SITE + '/articles/'), (title, url))]})
    page = B.HEAD.format(title=e((a.get('seo_title') or title) + ' | Jonin'), desc=e(desc), url=url, img=e(img), tw='summary_large_image', ld=ld) + body + B.FOOT
    page = page.replace('<meta property="og:type" content="website">', '<meta property="og:type" content="article">', 1)
    page = page.replace('<meta name="twitter:card"', og_extra(img_w, img_h, img_alt, pub, mod) + '\n<meta name="twitter:card"', 1)
    if a['draft']:
        page = page.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex">', 1)
        page = B.drop_canonical(page)   # F05: noindex and a canonical send Google two signals; drafts get noindex only
    return page


HUB_GROUPS = ('Identification', 'Collecting', 'Market values')   # guides hub sections, in order (brief, 2026-12-01)
HUB_CSS = ('<style>.hubgrp h2{font:700 26px/1.2 "Baloo 2",sans-serif;margin:34px 0 4px}'
           '.hubgrp>p.mt{margin:0 0 12px}.hubmore a{color:var(--acc);font-weight:600}</style>')
HUB_BLURB = {'Identification': 'Read the marks on your cards: rarity, edition stamp and foil pattern.',
             'Collecting': 'The rarest printings and what to look for when you hunt them.',
             'Market values': 'What Naruto CCG cards actually sell for, from checked sales.'}


def articles_index(arts, cards_by_key):
    e, SITE = B.e, B.SITE
    url = f'{SITE}/articles/'
    title = 'Naruto CCG Guides, Rarities & Card Values | Jonin'
    desc = ('Learn to identify original Bandai Naruto cards, rarity symbols, foil patterns, 1st Edition stamps and rare '
            'alternate arts. Explore card prices and collector guides.')
    live = [a for a in arts if not a['draft']]

    seen = [0]

    def row(a):
        cover = cover_of(a, cards_by_key)
        lazy = ' loading="lazy"' if seen[0] >= 2 else ''   # the first two covers are above the fold on most screens
        seen[0] += 1
        img = (f'<span class="cov" style="--bg:url(\'{e(cover["img"])}\')"><img{lazy} src="{e(cover["img"])}" '
               f'alt="{e(B.card_alt(cover, B.SETS_BY_ID[cover["s"]]))}" width="750" height="1050"></span>'
               if cover and re.match(r'^https://', cover.get('img') or '') else '')
        d = a.get('date', '')
        return (f'<li><a href="/articles/{a["slug"]}/">{img}<div><span class="tag">{e(a.get("tag") or "Guide")}</span>'
                f'<b>{e(a["title"])}</b><span class="d"><time datetime="{e(d)}">{e(nice_date(d))}</time></span>'
                f'<p>{e(a.get("description", ""))}</p><span class="read">Read article →</span></div></a></li>')

    groups = list(HUB_GROUPS) + sorted({a.get('group') or 'Guides' for a in live} - set(HUB_GROUPS))
    secs = []
    for g in groups:
        ga = [a for a in live if (a.get('group') or 'Guides') == g]
        if ga:
            secs.append(f'<section class="hubgrp"><h2>{e(g)}</h2>'
                        + (f'<p class="mt">{e(HUB_BLURB[g])}</p>' if g in HUB_BLURB else '')
                        + f'<ul class="alist big">{"".join(row(a) for a in ga)}</ul></section>')
    items = ''.join(secs) or '<ul class="alist big"><li class="empty">First article coming soon.</li></ul>'
    body = (f'<nav class="crumb"><a href="/">All cards</a> › Guides</nav>\n'
            f'<section class="sethead"><h1>Naruto CCG Guides &amp; Collector Resources</h1>\n'
            f'<p class="lede">Guides to the original Bandai Naruto Collectible Card Game (2006–2013): how to read the '
            f'rarity, edition and foil of a card, which printings are rarest, and what cards sell for. Every guide links '
            f'straight to the cards in the Jonin database.</p>\n'
            f'<p class="mt hubmore">Looking for prices? <a href="/price-guide/">Naruto CCG price guide</a> · '
            f'<a href="/what-are-my-naruto-cards-worth/">What are my Naruto cards worth?</a> · '
            f'<a href="/most-valuable/">Most valuable Naruto cards</a> · <a href="/sets/">Every set</a></p>\n'
            f'</section>\n{ARTICLE_CSS}{HUB_CSS}{items}\n')
    ld = B.ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'CollectionPage', 'name': title, 'description': desc, 'url': url,
         'mainEntity': {'@type': 'ItemList', 'itemListElement': [
             {'@type': 'ListItem', 'position': i + 1, 'url': f'{SITE}/articles/{a["slug"]}/', 'name': a['title']}
             for i, a in enumerate(live)]}},
        B.crumbs(('Naruto CCG cards', SITE + '/'), ('Guides', url))]})
    page = B.HEAD.format(title=e(title), desc=e(desc), url=url, img=e(SITE + '/og.png'), tw='summary_large_image', ld=ld) + body + B.FOOT
    return page.replace('<meta name="twitter:card"', og_extra(1200, 630, 'Jonin: the Naruto CCG card database') + '\n<meta name="twitter:card"', 1)


def build_articles(arts, cards_by_key, sets_by_id):
    changed = 0
    base = os.path.join(B.ROOT, 'articles')
    for a in arts:
        changed += B.write(os.path.join(base, a['slug'], 'index.html'), article_page(a, arts, cards_by_key, sets_by_id))
    changed += B.write(os.path.join(base, 'index.html'), articles_index(arts, cards_by_key))
    keep = {a['slug'] for a in arts}
    for name in sorted(os.listdir(base)):
        if os.path.isdir(os.path.join(base, name)) and name not in keep:
            shutil.rmtree(os.path.join(base, name))
    return changed
