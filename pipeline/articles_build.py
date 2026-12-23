"""Articles (the Naruto CCG collector's guide) for jonin.cards, built by build_pages.py.

Full editorial guide: docs/articles.md. Quick reference:

Articles live in pipeline/articles/<slug>.md: a front-matter block, then the body in simple Markdown.
  ---
  title: ...            (required; the on-page H1)
  seo_title: ...        (optional; shorter Google/tab title, ~60 chars. Defaults to title)
  description: ...      (search/social snippet, also the summary on the articles directory)
  short: ...            (optional; short name for the essentials list, breadcrumbs and related links)
  teaser: ...           (optional; one-line summary under the name on the essentials cards. Defaults to description)
  date: 2026-11-25      (publish date)
  updated: 2026-12-01   (last real content change; shown on the page and used as dateModified. Defaults to date.
                         Only move it for a meaningful edit, never to look fresh.)
  category: identification   (one key of TAXONOMY below; old "group:" values still map)
  tags: Diamond foil, Wavy foil   (comma list: search, related articles and homepage-search hints. Not pages.)
  essential: 1          (optional; position in "Essential collector guides" on the directory)
  related: slug, slug   (optional; hand-picked related articles, shown first)
  sets: 1, 2, main, tp  (optional; set ids the article is about. "main" = every main set, "tp" = every tournament
                         pack. Set pages link to it, and it counts toward related articles)
  sealed: product-id    (optional; sealed product ids or kind:booster_box. Those product pages link to it)
  tools: rarity, sets   (optional; "Put this guide to use" links, keys of TOOLS below or "Label | /path")
  sources: Label | https://... ;; Label | https://...   (optional; real sources only, listed under "Sources")
  corrections: ...      (optional; article-specific line for the "Spot something wrong?" box)
  author: David         (optional; defaults to David, linked to /about/. Only ever a real person or Jonin itself)
  cover: P:PR088        (card whose scan is the cover image; defaults to the first card mentioned)
  draft: true           (built at its URL but hidden: noindex, not listed, not in the sitemap, search, related
                         articles or any link from the rest of the site)
  ---
Body: blank-line paragraphs, ## / ### headings, "- " lists, **bold**, *italic*, [text](url).
Sales: {{sale 123}} on its own line = that exact sale (card scan, price, version, where/when, link). Sale IDs come
       from the "Add a sale" list on jonin.cards/admin; build reads them from pipeline/article_sales.json (export_cards.py).
Cards: {{card SET:NUM}} on its own line = a card block (scan, set, top sale, eBay sale link, card page);
       {{cards SET:NUM, SET:NUM}} on its own line = a row of card tiles; [[SET:NUM]] inline = a link to the card page.
Photos: {{figs SRC | ALT | CAPTION ;; SRC | ALT | CAPTION}} on its own line = a row of captioned photos
       (site paths like /img/guide/x.webp, or https URLs). Two or more side by side = a printing comparison.
Items: {{item SRC | ALT | NAME | WHAT IT IS | USE IT FOR | HOW TO USE IT | [Buy](url) [Buy](url)}} = a product with its picture.
Tables: rows of "| a | b |" lines; the first row is the header (a "|---|" separator row is optional).
Live data (read from the database on every build, labelled as such on the page):
       {{editions}}   every main set's 1st Edition / Unlimited status and stamp position
       {{sets main}} / {{sets tp}}   release table of the main sets / tournament packs
       {{topsales SET:NUM, ...}}     the recorded top sale of each listed card that has one
       {{sealed ID, ID}}             sealed product tiles (pipeline/sealed.json)
Notes: {{tip TEXT}} = a collector tip; {{note TEXT}} = something unconfirmed or still being researched.
"""
import datetime, html, json, os, re, shutil
from urllib.parse import quote
import titles as T

ARTICLES = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'articles')
INSTAGRAM = 'https://www.instagram.com/jonin.cards/'
FEATURED = {}   # "SET:NUM" -> [(slug, title)] of published articles that mention the card
SALES_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'article_sales.json')
SALES = {}      # sale id (str) -> {c, p, d, v, src, url}
SET_COUNTS = {}  # set id -> number of cards in the checklist, filled by set_featured()

# Topics for the directory. Only topics with a published article are shown, so planned ones stay invisible until
# there's something in them (no empty sections, no thin pages: topics are sections of /articles/, not URLs).
TAXONOMY = {
    'getting-started': ('Getting started', 'The basics of collecting the original Bandai Naruto CCG.'),
    'identification': ('Card identification', 'Read the marks on a card: rarity dots, edition stamp and foil pattern.'),
    'sets-history': ('Sets & history', 'Every set, tournament pack, tin and promo, in the order Bandai released them.'),
    'rare-cards': ('Rare cards & variants', 'The rarest printings in the game and how to recognize one.'),
    'sealed': ('Sealed collecting', 'Booster boxes, packs, theme decks and tins.'),
    'market': ('Prices & market', 'What cards actually sell for, from hand-checked sales.'),
}
GROUP_TO_CATEGORY = {'Identification': 'identification', 'Market values': 'market', 'Collecting': 'rare-cards'}

# Template sections (tools, corrections, related, cards) use <p class="sech"> not <h2>, so each guide's heading
# outline is only its own topics (SEO keyword audit, Dec 6 2026).
# "Put this guide to use" links: real routes only (seo_check fails the build on a link to a page that doesn't exist).
TOOLS = {
    'cards': ('/', 'Search every card', 'Filter the full checklist by set, rarity, character and more.'),
    'rarity': ('/#rar=Super%20Rare', 'Browse cards by rarity', 'Every Super Rare in the game, with filters for the other rarities.'),
    'sets': ('/sets/', 'Explore every set', 'Checklists, editions, foils and your completion for each set.'),
    'promos': ('/set/p/', 'Every promo card', 'The full promo checklist with what each one sells for.'),
    'price-guide': ('/price-guide/', 'Naruto CCG price guide', 'Every card with a recorded sale, grouped by value.'),
    'worth': ('/what-are-my-naruto-cards-worth/', 'What are my cards worth?', 'A step-by-step way to value your own cards.'),
    'most-valuable': ('/most-valuable/', 'Most valuable cards by character', 'The top cards for each character, from real sales.'),
    'top-100': ('/top-100/', 'Most expensive Naruto cards: Top 100', 'The 100 biggest sales, graded and raw.'),
    'lists': ('/lists/', 'Collector lists', 'Rankings, record sales and community favourites.'),
    'sealed': ('/sealed/', 'Sealed product catalog', 'Booster boxes, packs, decks and tins with their sales.'),
    'gallant-sage': ('/set/20/', 'Tales of the Gallant Sage checklist', 'Every card in set 20, alt arts included.'),
}
ARTICLE_SEARCH_MIN = 8   # the directory's filter box only shows once there are this many published articles
B = None        # build_pages module, set by setup()


def load_sales():
    SALES.clear()
    if os.path.exists(SALES_FILE):
        SALES.update(json.load(open(SALES_FILE, encoding='utf-8')))


def setup(build_pages):
    global B
    B = build_pages


def _list(v):
    return [x.strip() for x in (v or '').split(',') if x.strip()]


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
    cat = meta.get('category') or GROUP_TO_CATEGORY.get(meta.get('group', ''), '')
    meta['category'] = cat if cat in TAXONOMY else 'getting-started'
    meta['tags'] = _list(meta.get('tags'))
    meta['related'] = _list(meta.get('related'))
    meta['sets'] = _list(meta.get('sets'))
    meta['sealed'] = _list(meta.get('sealed'))
    # tools: keys separated by commas; a custom link is "Label | /path", separated from the rest by ;;
    meta['tools'] = [t.strip() for part in meta.get('tools', '').split(';;')
                     for t in ([part] if '|' in part else part.split(',')) if t.strip()]
    meta['essential'] = int(meta['essential']) if str(meta.get('essential', '')).isdigit() else 0
    meta['author'] = meta.get('author') or 'David'   # SEO 4.5 (David, Dec 1): default byline
    keys = []
    for kind, grp, inl in re.findall(r'\{\{(cards?|sales?)\s+([^}]+)\}\}|\[\[([^\]]+)\]\]', body):
        for k in (grp or inl).split(','):
            k = k.strip()
            if kind.startswith('sale'):
                k = SALES.get(k, {}).get('c', '')
            if k:
                keys.append(k)
    meta['refs'] = list(dict.fromkeys(keys))
    meta['sealed_refs'] = [x.strip() for g in re.findall(r'\{\{sealed\s+([^}]+)\}\}', body) for x in g.split(',') if x.strip()]
    meta['headings'] = [re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', h).strip() for h in re.findall(r'(?m)^#{2,3} (.+)$', body)]
    words = len(re.findall(r'\w+', re.sub(r'\{\{.*?\}\}|\[\[.*?\]\]', '', body)))  # card/sale blocks not counted
    meta['minutes'] = max(1, round(words / 220))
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
    LIVE_ARTS.clear()
    LIVE_ARTS.extend(a for a in arts if not a['draft'])
    SET_COUNTS.clear()
    for c in cards_by_key.values():
        SET_COUNTS[c['s']] = SET_COUNTS.get(c['s'], 0) + 1
    for a in arts:
        if not a['draft']:
            for k in a['refs']:
                if k in cards_by_key:
                    FEATURED.setdefault(k, []).append((a['slug'], a['title']))


LIVE = set()    # slugs of published (non-draft) articles, filled by set_featured(): other pages link only these
LIVE_ARTS = []  # the published articles themselves


def guide_link(slug, text, anchor=''):
    """<a> to a published guide, or '' while it's a draft (a hidden page gets no links from the rest of the site)."""
    return f'<a href="/articles/{slug}/{anchor}">{text}</a>' if slug in LIVE else ''


def set_ids(a):
    """Set ids an article declares in sets:, with main / tp expanded from the sets table."""
    out = []
    for x in a.get('sets') or []:
        kind = {'main': 'Main', 'tp': 'Tournament pack'}.get(x.lower())
        if kind and B is not None:
            out += [s['id'] for s in (B.SETS_BY_ID or {}).values() if s.get('kind') == kind]
        else:
            out.append(x.upper() if not x.isdigit() else x)
    return list(dict.fromkeys(out))


def set_extra_links(s, skip=()):
    """Links to published articles that declare this set in sets: and aren't already linked (set pages)."""
    sid = str(s.get('id'))
    return [f'<a href="/articles/{a["slug"]}/">{B.e(a.get("short") or a["title"])}</a>'
            for a in LIVE_ARTS if a['slug'] not in skip and sid in set_ids(a)]


def sealed_guides(p):
    """'Collector guides' line for a sealed product page: published articles that declare this product (or its kind,
    as kind:booster_box) in sealed:, or show it with {{sealed}}. Empty when none do."""
    keys = {p.get('id'), 'kind:' + (p.get('kind') or '')} | ({p.get('parent')} if p.get('parent') else set())
    links = [f'<a href="/articles/{a["slug"]}/">{B.e(a.get("short") or a["title"])}</a>'
             for a in LIVE_ARTS if keys & (set(a['sealed']) | set(a['sealed_refs']))]
    return f'<p class="mt guides">Collector guides: {" · ".join(links)} · <a href="/articles/">All articles</a></p>\n' if links else ''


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
        if re.match(r'https://www\.amazon\.com/', url):
            # Amazon links typed into article text get the Associates tag once build_pages.AMAZON_TAG is set.
            if B.AMAZON_TAG and 'tag=' not in url:
                url += ('&amp;' if '?' in url else '?') + 'tag=' + B.e(B.AMAZON_TAG)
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


def h2_id(text, used):
    base = re.sub(r'[^a-z0-9]+', '-', re.sub(r'<[^>]+>', '', html.unescape(text)).lower()).strip('-')[:60] or 'section'
    i, k = 1, base
    while k in used:
        i += 1
        k = f'{base}-{i}'
    used.add(k)
    return k


def toc_html(body):
    """One "In this article" box linking the ## headings (empty below 3). A <details>: a sticky side panel on wide
    screens (opened by the inline script right after it, before first paint), a tap-to-open box on phones. One copy in
    the HTML, so screen readers and crawlers see it once."""
    hs = re.findall(r'<h2 id="([^"]+)">(.*?)</h2>', body)
    if len(hs) < 3:
        return ''
    links = ''.join(f'<li><a href="#{i}">{B.e(re.sub(r":\s*\$[\d,.]+$", "", html.unescape(re.sub(r"<[^>]+>", "", t))))}</a></li>' for i, t in hs)
    return (f'<details class="toc" id="toc"><summary>In this article</summary><nav aria-label="In this article"><ol>{links}</ol></nav></details>'
            "<script>if(matchMedia('(min-width:1001px)').matches)document.getElementById('toc').open=true</script>")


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
    """{{figs SRC | ALT | CAPTION ;; SRC | ALT | CAPTION}}: a row of photos with captions (site paths or https URLs).
    Each photo links to its full-size file, so a reader can zoom into an edition stamp or a foil pattern."""
    items = []
    for part in spec.split(';;'):
        f = [x.strip() for x in part.split('|')] + ['', '']
        src, alt, cap = f[0], f[1], f[2]
        if not (src.startswith('/') or src.startswith('https://')):
            continue
        wh = img_size(src)
        dims = f' width="{wh[0]}" height="{wh[1]}"' if wh else ''
        lazy = ' loading="lazy"' if FIGS_SEEN[0] else ' fetchpriority="high"'
        FIGS_SEEN[0] += 1
        items.append(f'<figure><a class="zoom" href="{B.e(src)}" title="Open the full-size photo">'
                     f'<img{lazy} decoding="async" src="{B.e(src)}" alt="{B.e(alt)}"{dims}></a>'
                     + (f'<figcaption>{inline_md(cap, cards_by_key)}</figcaption>' if cap else '') + '</figure>')
    cls = 'figs cmp' if len(items) > 1 else 'figs'
    return f'<div class="{cls}">{"".join(items)}</div>' if items else ''


def item_block(spec, cards_by_key):
    """{{item SRC | ALT | NAME | WHAT IT IS | USE IT FOR | HOW TO USE IT | [link](url) [link](url)}}: one product with its
    picture beside a plain explanation (supplies guide). Links become buttons, the first one filled."""
    src, alt, name, what, use, how, links = ([x.strip() for x in spec.split('|')] + [''] * 7)[:7]
    wh = img_size(src)
    dims = f' width="{wh[0]}" height="{wh[1]}"' if wh else ''
    rows = ''.join(f'<p><b>{k}</b> {inline_md(v, cards_by_key)}</p>'
                   for k, v in (('What it is', what), ('Use it for', use), ('How to use it', how)) if v)
    btns = ''.join(re.findall(r'<a .*?</a>', inline_md(links, cards_by_key)))
    return (f'<div class="gitem"><img loading="lazy" decoding="async" src="{B.e(src)}" alt="{B.e(alt)}"{dims}>'
            f'<div><h3>{B.e(name)}</h3>{rows}{f"<div class=gbtns>{btns}</div>" if btns else ""}</div></div>')


LIVE_NOTE = '<span class="livetag">Live from the Jonin card database</span>'


def table_wrap(label, inner, live=False):
    """A table in a labelled, keyboard-scrollable box (wide tables scroll inside it on phones, not the page)."""
    cap = f'<caption>{LIVE_NOTE if live else B.e(label)}</caption>' if (live or label) else ''
    return (f'<div class="tscroll" role="region" aria-label="{B.e(label)}" tabindex="0">'
            f'<table class="edtbl">{cap}{inner}</table></div>')


def unl_cell(s):
    """Unlimited column: sets whose edition line says Unlimited only came from outside booster packs (sets 13-25,
    David Dec 5) read "Not in packs" instead of a plain Yes."""
    if s.get('unl') == 'Yes' and re.search(r'only from|not from booster packs', s.get('ednote') or ''):
        return 'Not in booster packs'
    return s.get('unl') or '—'


def editions_table(sets_by_id):
    """{{editions}}: every main set with its 1st Edition / Unlimited status and stamp position, read from the
    sets table (sets.first_edition, sets.unlimited, sets.stamp_position) on each build, so it stays current."""
    rows = []
    for s in sorted((x for x in sets_by_id.values() if x.get('kind') == 'Main'), key=lambda x: int(x['id']) if str(x['id']).isdigit() else 999):
        rows.append(f'<tr><td class="n">{B.e(s["id"])}</td><td><a href="/set/{B.set_slug(s)}/">{B.e(s["name"])}</a></td>'
                    f'<td>{B.e(s.get("first") or "—")}</td><td>{B.e(unl_cell(s))}</td><td>{B.e(s.get("stamp") or "—")}</td></tr>')
    return table_wrap('1st Edition and Unlimited by set',
                      '<thead><tr><th scope="col">Set</th><th scope="col">Name</th><th scope="col">1st Edition</th>'
                      '<th scope="col">Unlimited</th><th scope="col">Stamp</th></tr></thead><tbody>' + ''.join(rows) + '</tbody>', live=True)


def sets_table(which, sets_by_id):
    """{{sets main}} / {{sets tp}}: release table read from the sets table and the card checklist on each build, so
    dates, card counts and foils always match the set pages."""
    kind = {'main': 'Main', 'tp': 'Tournament pack'}.get(which.strip().lower())
    if not kind:
        return ''
    order = [x for x in sets_by_id.values() if x.get('kind') == kind]   # sets_by_id keeps cards.json release order
    rows = []
    for s in order:
        foils = ', '.join(re.sub(r'\s*\(.*\)$', '', f) for f in (s.get('foils') or [])) or '—'
        eds = ' and '.join(x for x, ok in (('1st Edition', s.get('first')), ('Unlimited', s.get('unl'))) if ok == 'Yes') or '—'
        num = f'<td class="n">{B.e(s["id"])}</td>' if kind == 'Main' else ''
        rows.append(f'<tr>{num}<td><a href="/set/{B.set_slug(s)}/">{B.sym_img(s)}{B.e(s["name"])}</a></td>'
                    f'<td>{B.e(s.get("rel") or "Not confirmed")}</td><td>{SET_COUNTS.get(s["id"], 0)}</td>'
                    + (f'<td>{B.e(foils)}</td>' if kind == 'Main' else f'<td>{B.e(eds)}</td>') + '</tr>')
    head = (('<th scope="col">#</th><th scope="col">Set</th>' if kind == 'Main' else '<th scope="col">Pack</th>')
            + '<th scope="col">Released</th><th scope="col">Cards</th>'
            + ('<th scope="col">Foils</th>' if kind == 'Main' else '<th scope="col">Editions</th>'))
    return table_wrap('Main sets' if kind == 'Main' else 'Tournament packs',
                      f'<thead><tr>{head}</tr></thead><tbody>{"".join(rows)}</tbody>', live=True)


def topsales_block(keys, cards_by_key, sets_by_id):
    """{{topsales SET:NUM, ...}}: each listed card's recorded top sale, highest first. Says so plainly when none of
    them has a checked sale yet, so the article never claims a number the database doesn't have."""
    cs = [cards_by_key[k.strip()] for k in keys.split(',') if k.strip() in cards_by_key]
    sold = sorted((c for c in cs if len(c.get('top') or []) > 4 and c['top'][4]), key=lambda c: -c['top'][4])
    if not sold:
        return (f'<div class="livebox"><p>{LIVE_NOTE}</p><p>Jonin doesn\'t have a checked sale for any of these '
                f'{len(cs)} cards yet. This list fills in on its own as soon as one is.</p></div>')
    li = ''.join(f'<li><a href="/card/{B.slug(c)}/">{B.e(c["name"])} {B.e(c["n"])}</a> <b>{B.e(B.money(c["top"][4]))}</b>'
                 f'<span class="mt"> {B.e(c["top"][2] if len(c["top"]) > 2 else "")}'
                 f'{" · " + B.e(c["top"][3]) if len(c["top"]) > 3 and c["top"][3] else ""}</span></li>' for c in sold)
    return (f'<div class="livebox"><p>{LIVE_NOTE}</p><p>Top recorded sale for {len(sold)} of these {len(cs)} cards:</p>'
            f'<ol>{li}</ol><p class="mt"><a href="/help/#which-sales">How sales are counted</a></p></div>')


def sealed_block(ids):
    ps = [B.SEALED_BY_ID[x.strip()] for x in ids.split(',') if x.strip() in B.SEALED_BY_ID]
    return f'<div class="grid sgrid">{"".join(B.SP.tile(p) for p in ps)}</div>' if ps else ''


def md_table(block, cards_by_key):
    """Simple Markdown table: first row is the header; a |---| separator row is skipped."""
    rows = [[c.strip() for c in l.strip()[1:-1].split('|')] for l in block.splitlines()
            if not re.fullmatch(r'\|[\s:|-]+\|', l.strip())]
    if not rows:
        return ''
    head = ''.join(f'<th scope="col">{inline_md(c, cards_by_key)}</th>' for c in rows[0])
    body = ''.join('<tr>' + ''.join(f'<td>{inline_md(c, cards_by_key)}</td>' for c in r) + '</tr>' for r in rows[1:])
    label = ' / '.join(re.sub(r'<[^>]+>', '', html.unescape(c)) for c in rows[0])[:80]
    return table_wrap(label, f'<thead><tr>{head}</tr></thead><tbody>{body}</tbody>')


def article_body(a, cards_by_key, sets_by_id, faq=None):
    """Body HTML. faq (a list) collects (question, answer text) from ### questions under a "... FAQ" ## heading."""
    out, used = [], set()
    FIGS_SEEN[0] = 0
    in_faq, q = False, None
    for block in re.split(r'\n\s*\n', a['body'].strip()):
        b = block.strip()
        if b == '{{editions}}':
            out.append(editions_table(sets_by_id))
            continue
        ms = re.fullmatch(r'\{\{sets\s+(\w+)\}\}', b)
        if ms:
            out.append(sets_table(ms.group(1), sets_by_id))
            continue
        mt = re.fullmatch(r'\{\{topsales\s+([^}]+)\}\}', b)
        if mt:
            out.append(topsales_block(mt.group(1), cards_by_key, sets_by_id))
            continue
        mse = re.fullmatch(r'\{\{sealed\s+([^}]+)\}\}', b)
        if mse:
            out.append(sealed_block(mse.group(1)))
            continue
        mn = re.fullmatch(r'\{\{(tip|note)\s+(.+)\}\}', b, re.S)
        if mn:
            label = 'Collector tip' if mn.group(1) == 'tip' else 'Still being researched'
            out.append(f'<aside class="callout {mn.group(1)}" aria-label="{label}"><b>{label}</b>'
                       f'<p>{inline_md(" ".join(mn.group(2).split()), cards_by_key)}</p></aside>')
            continue
        mf = re.fullmatch(r'\{\{figs\s+(.+)\}\}', b, re.S)
        if mf:
            out.append(figs_block(mf.group(1), cards_by_key))
            continue
        mi = re.fullmatch(r'\{\{item\s+(.+)\}\}', b, re.S)
        if mi:
            out.append(item_block(' '.join(mi.group(1).split()), cards_by_key))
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
            q = b[4:].strip() if in_faq and b.rstrip().endswith('?') else None
            if q and faq is not None:
                faq.append([q, ''])
        elif b.startswith('## '):
            out.append(f'<h2 id="{h2_id(b[3:], used)}">{inline_md(b[3:], cards_by_key)}</h2>')
            in_faq, q = bool(re.search(r'\bFAQ\b', b)), None
        elif all(l.strip().startswith('- ') for l in b.splitlines()):
            out.append('<ul>' + ''.join(f'<li>{inline_md(l.strip()[2:], cards_by_key)}</li>' for l in b.splitlines()) + '</ul>')
        else:
            p = inline_md(" ".join(b.splitlines()), cards_by_key)
            out.append(f'<p>{p}</p>')
            if q and faq is not None:
                faq[-1][1] = (faq[-1][1] + ' ' + html.unescape(re.sub(r'<[^>]+>', '', p))).strip()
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


def related(a, arts, n=3):
    """The n most related published articles: hand-picked related: first, then by shared topic, tags, sets and cards.
    Recency never counts, and an unrelated article is never shown just to fill the row."""
    sets_a, tags_a, refs_a = set(set_ids(a)), {t.lower() for t in a['tags']}, set(a['refs'])
    scored = []
    for x in arts:
        if x is a or x['draft']:
            continue
        sc = 0.0
        if x['slug'] in a['related']:
            sc += 100 - a['related'].index(x['slug'])
        if a['slug'] in x['related']:
            sc += 5
        sc += 3 * (x['category'] == a['category'])
        sc += 2 * len(tags_a & {t.lower() for t in x['tags']})
        sc += min(3, len(refs_a & set(x['refs'])))
        sc += min(2, len(sets_a & set(set_ids(x))) / 4)
        if sc >= 2:
            scored.append((-sc, x.get('essential') or 99, x['title'], x))
    return [x for *_, x in sorted(scored, key=lambda t: t[:3])][:n]


def thumb(c, cls='', lazy=True):
    src = (c or {}).get('th') or (c or {}).get('img') or ''
    if not re.match(r'^https://', src):
        return f'<span class="{cls} noth" aria-hidden="true"></span>'
    alt = B.card_alt(c, B.SETS_BY_ID[c['s']]) if c.get('s') in B.SETS_BY_ID else f"{c.get('name', '')} Naruto CCG card"
    return (f'<img class="{cls}" src="{B.e(src)}" alt="{B.e(alt)}" width="150" height="210"'
            f'{" loading=\"lazy\"" if lazy else ""} decoding="async">')


def art_bg(c):
    """Blurred copy of a card thumbnail behind the crisp one on the essentials cards (same file, no extra download)."""
    src = (c or {}).get('th') or (c or {}).get('img') or ''
    return f'<img class="ebg" src="{B.e(src)}" alt="" aria-hidden="true" decoding="async">' if re.match(r'^https://', src) else ''


HUB_FAN_N = 5   # PLACEHOLDER: how many cards in the fan beside the directory intro


def hub_fan(live, ess, cards_by_key):
    """Decorative fan of card scans beside the directory intro (desktop only). PLACEHOLDER pick: the essential guides'
    covers first, then the newest other articles' covers, no repeats."""
    rest = sorted((a for a in live if not a['essential']), key=lambda a: a.get('updated') or a.get('date', ''), reverse=True)
    srcs = []
    for a in list(ess) + rest:
        c = cover_of(a, cards_by_key) or {}
        src = c.get('th') or c.get('img') or ''
        if re.match(r'^https://', src) and src not in srcs:
            srcs.append(src)
        if len(srcs) == HUB_FAN_N:
            break
    if len(srcs) < 3:
        return ''
    imgs = ''.join(f'<img src="{B.e(s)}" alt="" aria-hidden="true" width="150" height="210" decoding="async" style="--i:{i - (len(srcs) - 1) / 2:g}">'
                   for i, s in enumerate(srcs))
    return f'<div class="ahub-fan" aria-hidden="true">{imgs}</div>'


def article_row(a, cards_by_key, lazy=True, show_cat=False):
    """One article in the directory or a related list: card thumbnail, title, summary, read time, date."""
    e = B.e
    mod = a.get('updated') or a.get('date', '')
    cat = f'<span class="acat">{e(TAXONOMY[a["category"]][0])}</span>' if show_cat else ''
    hay = ' '.join([a['title'], a.get('short', ''), a.get('description', ''), TAXONOMY[a['category']][0]] + a['tags'] + a['headings']
                   + [cards_by_key[k]['name'] for k in a['refs'][:40] if k in cards_by_key]).lower()
    return (f'<li class="arow" data-s="{e(hay)}">{thumb(cover_of(a, cards_by_key), "ath", lazy)}<div>{cat}'
            f'<h3><a href="/articles/{a["slug"]}/">{e(a["title"])}</a></h3>'
            f'<p>{e(a.get("description", ""))}</p>'
            f'<p class="ameta">{a["minutes"]} min read · <time datetime="{e(mod)}">{"Updated " if mod != a.get("date") else ""}{e(nice_date(mod))}</time></p>'
            f'</div></li>')


def hub_tile(a, cards_by_key, lazy=True):
    """One guide in the directory's single grid (David, Dec 6): card thumb, title, topic + read time. The summary stays
    in data-s so the search box still finds it."""
    e = B.e
    hay = ' '.join([a['title'], a.get('short', ''), a.get('description', ''), TAXONOMY[a['category']][0]] + a['tags'] + a['headings']
                   + [cards_by_key[k]['name'] for k in a['refs'][:40] if k in cards_by_key]).lower()
    return (f'<li class="htile" data-cat="{a["category"]}" data-s="{e(hay)}"><a href="/articles/{a["slug"]}/">'
            f'{thumb(cover_of(a, cards_by_key), "hth", lazy)}<span class="htx"><b>{e(a["title"])}</b>'
            f'<span class="hmeta">{e(TAXONOMY[a["category"]][0])} · {a["minutes"]} min read</span></span></a></li>')


def tools_block(a):
    items = []
    for t in a['tools']:
        if '|' in t:
            label, href = [x.strip() for x in t.split('|', 1)]
            sub = ''
        elif t in TOOLS:
            href, label, sub = TOOLS[t]
        else:
            continue
        items.append(f'<li><a href="{B.e(href)}"><b>{B.e(label)} →</b>{f"<span>{B.e(sub)}</span>" if sub else ""}</a></li>')
    return (f'<section class="atools" data-az="tools" aria-labelledby="atools-h"><p class="sech" id="atools-h">Put this guide to use</p>'
            f'<ul>{"".join(items)}</ul></section>') if items else ''


def sources_block(a):
    items = []
    for part in (a.get('sources') or '').split(';;'):
        if '|' in part:
            label, href = [x.strip() for x in part.split('|', 1)]
            if href.startswith('https://'):
                items.append(f'<li><a href="{B.e(href)}" target="_blank" rel="noopener">{B.e(label)}</a></li>')
    return (f'<section class="asources" aria-labelledby="asrc-h"><h2 id="asrc-h">Sources</h2><ul>{"".join(items)}</ul></section>'
            if items else '')


CORRECTIONS_DEFAULT = ('These guides get corrected when collectors send better evidence. If something here doesn\'t match a card '
                       'in your hands, tell us. A clear photo helps most, and nothing changes until we\'ve checked it.')


def corrections_block(a):
    return (f'<aside class="acorr" id="corrections" data-fbname="Correction: {B.e(a["title"])}"><p class="sech">Spot something wrong?</p>'
            f'<p>{B.e(a.get("corrections") or CORRECTIONS_DEFAULT)}</p>'
            '<p class="btns"><button type="button" class="ghostbtn" data-fb>Report a correction or send a photo</button></p></aside>')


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
    cat_key = a['category']
    cat_name = TAXONOMY[cat_key][0]
    mentioned = [cards_by_key[k] for k in a['refs'] if k in cards_by_key]
    rel = related(a, arts)
    more_html = ('<section class="others arel" data-az="related" aria-labelledby="arel-h"><p class="sech" id="arel-h">Keep reading</p>'
                 f'<ul class="alib">{"".join(article_row(x, cards_by_key, show_cat=True) for x in rel)}</ul>'
                 '<p class="mt"><a href="/articles/">All Naruto CCG articles and guides →</a></p></section>')
    chips = ''.join(f'<a class="chip" href="/card/{B.slug(c)}/">{e(c["name"])} {e(c["n"])}</a>' for c in mentioned)
    chips_html = (f'<section class="others" data-az="cards"><p class="sech">Cards in this article</p><div class="chips">{chips}</div></section>'
                  if chips else '')
    faq = []
    body_html = article_body(a, cards_by_key, sets_by_id, faq)
    toc = toc_html(body_html)
    draft = '<p class="draftnote">Draft: only people with this link can see it. Not listed or indexed yet.</p>' if a['draft'] else ''
    upd = f' · Updated <time datetime="{e(mod)}">{e(nice_date(mod))}</time>' if mod and mod != pub else ''
    by = '<a href="/about/">David</a>' if a['author'] == 'David' else e(a['author'])
    amazon_ad = B.AD_P.replace(B.AD, '#ad · ' + B.AMAZON_AD) if B.AMAZON_TAG and 'www.amazon.com/' in body_html else ''
    body = (f'<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/articles/">Guides</a> › {e(a.get("short") or title)}</nav>\n'
            f'<div class="apage" data-article="{e(a["slug"])}">\n<header class="ahead">{draft}'
            f'<p class="akicker"><a href="/articles/#{cat_key}">{e(cat_name)}</a></p>\n<h1>{e(title)}</h1>\n'
            f'<p class="ameta">By {by} · <time datetime="{e(pub)}">{e(nice_date(pub))}</time>{upd} · {a["minutes"]} min read</p>'
            # eBay Partner disclosure above the fold on articles that link to eBay (EPN messaging application, Dec 5 2026)
            f'{B.AD_P if "ebay.com" in body_html else ""}{amazon_ad}</header>\n'
            f'<div class="postwrap">{f"<aside class=\"aside\">{toc}</aside>" if toc else ""}<article class="post">\n{body_html}\n'
            f'{tools_block(a)}{sources_block(a)}{corrections_block(a)}\n{share_row(url, title)}\n{chips_html}\n</article></div>\n'
            f'{more_html if rel else ""}</div>\n'
            f'<script src="/articles.js?v={B.file_version("articles.js")}" defer></script>\n')
    art = {'@type': 'Article', 'headline': title, 'description': desc, 'url': url, 'mainEntityOfPage': url, 'inLanguage': 'en',
           'image': {'@type': 'ImageObject', 'url': img, 'width': img_w, 'height': img_h},
           'datePublished': pub, 'dateModified': mod, 'articleSection': cat_name,
           'author': ({'@type': 'Organization', 'name': 'Jonin', 'url': SITE} if a['author'] == 'Jonin'
                      else B.AUTHOR if a['author'] == 'David' else {'@type': 'Person', 'name': a['author']}),
           'publisher': {'@type': 'Organization', 'name': 'Jonin', 'url': SITE, 'sameAs': [INSTAGRAM, B.FB_URL]},
           'mentions': [{'@type': 'Thing', 'name': f"{c['name']} ({c['n']})", 'url': f'{SITE}/card/{B.slug(c)}/'} for c in mentioned]}
    if a['tags']:
        art['keywords'] = ', '.join(a['tags'])
    cites = [p.split('|', 1)[1].strip() for p in (a.get('sources') or '').split(';;') if '|' in p]
    if cites:
        art['citation'] = cites
    graph = [art, B.crumbs(('Naruto CCG cards', SITE + '/'), ('Articles', SITE + '/articles/'), (title, url))]
    faq = [x for x in faq if x[1]]
    if faq:   # describes the FAQ that's on the page; not expected to earn a rich result
        graph.append({'@type': 'FAQPage', 'url': url + '#faq', 'mainEntity': [
            {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': ans}} for q, ans in faq]})
    ld = B.ld_json({'@context': 'https://schema.org', '@graph': graph})
    page = B.HEAD.format(title=e(T.branded(a.get('seo_title') or title)), desc=e(desc), url=url, img=e(img), tw='summary_large_image', ld=ld) + body + B.FOOT
    page = page.replace('<meta property="og:type" content="website">', '<meta property="og:type" content="article">', 1)
    page = page.replace('<meta name="twitter:card"', og_extra(img_w, img_h, img_alt, pub, mod) + '\n<meta name="twitter:card"', 1)
    page = page.replace('</head>', f'<link rel="stylesheet" href="/articles.css?v={B.file_version("articles.css")}">\n</head>', 1)
    if a['draft']:
        page = page.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex">', 1)
        page = B.drop_canonical(page)   # F05: noindex and a canonical send Google two signals; drafts get noindex only
    return page


DIR_TOOLS = ('cards', 'sets', 'price-guide', 'worth', 'sealed', 'lists')


def articles_index(arts, cards_by_key):
    e, SITE = B.e, B.SITE
    url = f'{SITE}/articles/'
    # One name everywhere (nav says "Guides"), SEO keyword audit Dec 6 2026.
    h1 = 'Naruto CCG Collector Guides'
    title = 'Naruto CCG Collector Guides: Identify, Value & Collect | Jonin'
    desc = ('Guides to collecting and identifying original Bandai Naruto CCG cards: rarity symbols, foil types, '
            '1st Edition stamps, promos, grading and record sales.')
    live = [a for a in arts if not a['draft']]
    by_cat = {k: sorted((a for a in live if a['category'] == k), key=lambda a: (a['essential'] or 99, a['title']))
              for k in TAXONOMY}
    cats = [k for k in TAXONOMY if by_cat[k]]
    ess = sorted((a for a in live if a['essential']), key=lambda a: a['essential'])
    n_seen = [0]

    def lazy():
        n_seen[0] += 1
        return n_seen[0] > 4    # the first few thumbnails are above the fold

    start = ''
    if ess:
        items = ''.join(
            f'<li><a href="/articles/{a["slug"]}/"><span class="eart">{art_bg(cover_of(a, cards_by_key))}'
            f'{thumb(cover_of(a, cards_by_key), "eth", lazy())}<span class="enum">{i + 1}</span></span>'
            f'<b>{e(a.get("short") or a["title"])}</b>'
            f'<span class="etz">{e(a.get("teaser") or a.get("description", ""))}</span>'
            f'<span class="emin">{a["minutes"]} min read</span></a></li>' for i, a in enumerate(ess))
        start = ('<section class="ahub-start" aria-labelledby="start-h"><h2 id="start-h">Essential collector guides</h2>'
                 '<p class="mt">New to the original Naruto CCG? Start here, in this order. Together they cover how to read any card.</p>'
                 f'<ol class="essentials">{items}</ol></section>\n')
    # one bar above the full guide list: topic chips + the filter box (David, Dec 6: chips moved down from under the essentials)
    chips = (('<button type="button" class="chip on" data-cat="" aria-pressed="true">All</button>'
              + ''.join(f'<button type="button" class="chip" data-cat="{k}" aria-pressed="false">{e(TAXONOMY[k][0])} <small>{len(by_cat[k])}</small></button>'
                        for k in cats)) if len(cats) > 1 else '')
    search = ('<div class="afilter" role="search"><label for="afilter" class="vh">Search the guides</label>'
              '<input id="afilter" type="search" placeholder="Search: diamond foil, PSA, Gallant Sage" autocomplete="off">'
              '</div>') if len(live) >= ARTICLE_SEARCH_MIN else ''
    bar = (f'<section class="ahub-all" aria-labelledby="all-h"><div class="ahub-allh"><h2 id="all-h">All guides <small>{len(live)}</small></h2>{search}</div>'
           + (f'<nav class="ahub-topics" aria-label="Browse by topic">{chips}</nav>' if chips else '')
           + ('<p class="mt" id="afilter-n" aria-live="polite"></p>' if search else '') + '</section>\n') if (chips or search) else ''
    # one grid, no topic sections (David, Dec 6). PLACEHOLDER order: topic order, then essentials first, then title
    grid = (f'<ul class="hgrid" id="guides">{"".join(hub_tile(a, cards_by_key, lazy()) for k in cats for a in by_cat[k])}</ul>\n'
            if cats else '<p class="empty">First guide coming soon.</p>')
    tools = ''.join(f'<li><a href="{TOOLS[t][0]}"><b>{e(TOOLS[t][1])} →</b><span>{e(TOOLS[t][2])}</span></a></li>' for t in DIR_TOOLS)
    newest = max((a.get('updated') or a.get('date', '') for a in live), default='')
    body = (f'<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › Guides</nav>\n'
            f'<header class="ahub-head"><div class="ahub-intro"><h1>{h1}</h1>\n'
            f'<p class="lede">Everything you need to identify, research, value and collect the original Bandai Naruto CCG '
            f'(2006–2013). Collector guides, printing variations, release history and card research, each one linked '
            f'to the real cards in the Jonin database.</p>\n'
            + (f'<p class="mt">{len(live)} guide{"s" if len(live) != 1 else ""} · last updated <time datetime="{e(newest)}">{e(nice_date(newest))}</time></p>\n' if live else '')
            + f'</div>{hub_fan(live, ess, cards_by_key)}</header>\n<div class="apage ahub">{start}{bar}{grid}'
            f'<section class="atools" aria-labelledby="dtools-h"><h2 id="dtools-h">Research in the database</h2><ul>{tools}</ul></section>\n'
            f'<section class="acontrib" aria-labelledby="contrib-h"><h2 id="contrib-h">Help build the archive</h2>'
            "<p>Much of what's known about this game lives in collectors' binders. If you can document a printing, a stamp, "
            "a packaging variant or a release date we're missing, or you spot a mistake, send it, with a photo if you can. "
            'Every note is checked before anything changes.</p>'
            f'<p class="btns"><button type="button" class="ghostbtn" data-fb>Send a correction or discovery</button></p>'
            f'<p class="mt">Looking for what\'s new rather than how-to? <a href="/news/">Naruto card game news</a>.</p></section>\n'
            f'</div>\n<script src="/articles.js?v={B.file_version("articles.js")}" defer></script>\n')
    ld = B.ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'CollectionPage', 'name': h1, 'headline': h1, 'description': desc, 'url': url, 'inLanguage': 'en',
         'publisher': {'@type': 'Organization', 'name': 'Jonin', 'url': SITE},
         'mainEntity': {'@type': 'ItemList', 'numberOfItems': len(live), 'itemListElement': [
             {'@type': 'ListItem', 'position': i + 1, 'url': f'{SITE}/articles/{a["slug"]}/', 'name': a['title']}
             for i, a in enumerate(a for k in cats for a in by_cat[k])]}},
        B.crumbs(('Naruto CCG cards', SITE + '/'), ('Articles', url))]})
    page = B.HEAD.format(title=e(title), desc=e(desc), url=url, img=e(SITE + '/og.png'), tw='summary_large_image', ld=ld) + body + B.FOOT
    page = page.replace('</head>', f'<link rel="stylesheet" href="/articles.css?v={B.file_version("articles.css")}">\n</head>', 1)
    return page.replace('<meta name="twitter:card"', og_extra(1200, 630, 'Jonin: the Naruto CCG card database') + '\n<meta name="twitter:card"', 1)


def search_index(arts):
    """/articles/search.json: published articles for the homepage search hint (public/guide-search.js). Keys are the
    article's tags and short name only, so a card search like "kakashi" doesn't pull up guides."""
    out = [{'u': f'/articles/{a["slug"]}/', 't': a.get('short') or a['title'], 'k': [x.lower() for x in [a.get('short', '')] + a['tags'] if x]}
           for a in sorted((a for a in arts if not a['draft']), key=lambda a: (a['essential'] or 99, a['title']))]
    return json.dumps(out, ensure_ascii=False, separators=(',', ':')) + '\n'


def build_articles(arts, cards_by_key, sets_by_id):
    changed = 0
    base = os.path.join(B.ROOT, 'articles')
    for a in arts:
        changed += B.write(os.path.join(base, a['slug'], 'index.html'), article_page(a, arts, cards_by_key, sets_by_id))
    changed += B.write(os.path.join(base, 'index.html'), articles_index(arts, cards_by_key))
    changed += B.write(os.path.join(base, 'search.json'), search_index(arts))
    keep = {a['slug'] for a in arts}
    for name in sorted(os.listdir(base)):
        if os.path.isdir(os.path.join(base, name)) and name not in keep:
            shutil.rmtree(os.path.join(base, name))
    return changed
