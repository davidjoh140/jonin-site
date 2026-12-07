"""SEO build checks for jonin.cards (plan v2, F01). Runs after build_pages.py; a failure stops the sync job before it
commits, so a broken build never reaches the live site.

Checks every page under public/ and the sitemaps:
  - cards.json: card and set IDs are unique, so no two cards share a URL
  - every page has a <title> and a meta description; indexable pages have unique titles
  - indexable pages have exactly one canonical, on https://jonin.cards, ending in /, pointing at the page itself
  - noindex pages carry no canonical and are not in a sitemap
  - every sitemap URL has a page file, is indexable and is listed once; every indexable built page is in a sitemap
  - internal links (href="/...") point at a page, a file or a _redirects rule
  - _redirects: no rule redirects to itself or into a loop, and no rule hides a page that exists
  - card images have real alt text (not empty, not just a number)
  - JSON-LD parses, and carries no Offer, price or AggregateOffer (plan: no made-up offers or prices)
  - warnings (SEO plan 1.4, 2026-12-01), grouped with a count and examples: indexable pages without exactly one <h1>,
    a heading before the <h1>, titles over TITLE_MAX characters, meta descriptions over DESC_MAX characters
  - keyword owners (pipeline/seo_targets.json, Dec 6 2026): no indexable page but the owner (or an allowed page) uses an
    owned phrase in its <title> or <h1> (error); the owner's title has the phrase and enough pages link to it (warnings)

usage: python pipeline/seo_check.py            exit 1 on any error
       python pipeline/seo_check.py --warn     print problems, always exit 0
"""
import glob, json, os, re, sys
from html import unescape
from urllib.parse import urlsplit, unquote

ROOT = os.environ.get('SEO_ROOT') or os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public'))
SITE = 'https://jonin.cards'
# Pages that are app shells for signed-in members (noindex on purpose) or tools: not expected in a sitemap.
NOT_IN_SITEMAP = ('/admin/', '/alerts/', '/discord/', '/u/', '/join/', '/welcome/', '/email/', '/battle/', '/leaderboard/')
# Folders of static files, not pages.
ASSET_DIRS = ('/img/', '/scans/', '/symbols/', '/icons/', '/chars/', '/char-art/', '/theme-faces/')

# Soft limits for the grouped warnings: Google cuts titles at about 60-70 characters and descriptions at about 155-160.
TITLE_MAX = 70
DESC_MAX = 170

errors, warnings = [], []
soft = {}   # warning kind -> list of paths, printed as one grouped line each


def soft_warn(kind, path):
    soft.setdefault(kind, []).append(path)


def check_headings(path, html):
    """One <h1> per page, and nothing above it. Scripts are skipped: their HTML strings aren't on the page until run."""
    body = re.sub(r'<script\b.*?</script>|<!--.*?-->', ' ', html, flags=re.S)
    levels = [int(x) for x in re.findall(r'<h([1-6])\b', body)]
    n1 = levels.count(1)
    if n1 != 1:
        soft_warn(f'pages with {n1} <h1> tags (need exactly 1)' if n1 else 'pages with no <h1>', path)
    elif levels[0] != 1:
        soft_warn('pages with a heading before the <h1>', path)


# The real owner map only applies to the real site; tests point SEO_TARGETS at their own map.
TARGETS = os.environ.get('SEO_TARGETS') or ('' if os.environ.get('SEO_ROOT') else
                                            os.path.join(os.path.dirname(os.path.abspath(__file__)), 'seo_targets.json'))


def h1_text(html):
    m = re.search(r'<h1\b[^>]*>(.*?)</h1>', re.sub(r'<script\b.*?</script>', ' ', html, flags=re.S), re.S)
    return unescape(re.sub(r'<[^>]+>', ' ', m.group(1))).strip() if m else ''


def check_targets(pages, inbound):
    """Keyword owner map: one page per search, so pages stop competing with each other."""
    if not TARGETS or not os.path.isfile(TARGETS):
        return
    for tg in json.load(open(TARGETS, encoding='utf-8'))['targets']:
        rx = re.compile(tg['phrase'], re.I)
        owner, allow = tg['owner'], [re.compile(a) for a in tg.get('allow', [])]
        own = pages.get(SITE + owner)
        if not own or own['noindex']:
            err(f'seo_targets: owner {owner} of "{tg["search"]}" has no indexable page')
            continue
        if not rx.search(own['title']):
            warn(f'seo_targets: owner {owner} title doesn\'t contain its phrase /{tg["phrase"]}/: {own["title"]}')
        n = len(inbound.get(owner, ()))
        if n < tg.get('min_links', 0):
            warn(f'seo_targets: only {n} pages link to {owner} ("{tg["search"]}", want {tg["min_links"]}+)')
        clash = []
        for u, info in pages.items():
            path = urlsplit(u).path
            if path == owner or info['noindex'] or path.endswith('.html') or any(a.search(path) for a in allow):
                continue
            where = [k for k in ('title', 'h1') if rx.search(info.get(k) or '')]
            if where:
                clash.append(f'{path} ({"+".join(where)})')
        if clash:
            err(f'seo_targets: {len(clash)} pages compete with {owner} for "{tg["search"]}": '
                f'{", ".join(clash[:5])}{"…" if len(clash) > 5 else ""}')


def err(msg):
    errors.append(msg)


def warn(msg):
    warnings.append(msg)


def url_of(path):
    rel = os.path.relpath(path, ROOT).replace(os.sep, '/')
    if rel == 'index.html':
        return SITE + '/'
    if rel.endswith('/index.html'):
        return SITE + '/' + rel[:-len('index.html')]
    return SITE + '/' + rel


def load_redirects():
    rules = []
    p = os.path.join(ROOT, '_redirects')
    for line in open(p, encoding='utf-8') if os.path.exists(p) else []:
        line = line.split('#', 1)[0].strip()
        if not line:
            continue
        parts = line.split()
        if len(parts) >= 2:
            rules.append((parts[0], parts[1], parts[2] if len(parts) > 2 else '301'))
    return rules


def rule_matches(src, path):
    if src.endswith('*'):
        return path.startswith(src[:-1])
    return path == src


def page_exists(path):
    """A site path ('/card/1-n-001/') served by a real file."""
    p = unquote(path.split('#', 1)[0].split('?', 1)[0])
    if not p.startswith('/'):
        return True
    f = os.path.join(ROOT, p.lstrip('/'))
    if p.endswith('/'):
        return os.path.isfile(os.path.join(f, 'index.html'))
    return os.path.isfile(f) or os.path.isfile(os.path.join(f, 'index.html'))


def check_cards():
    d = json.load(open(os.path.join(ROOT, 'cards.json'), encoding='utf-8'))
    seen = {}
    for s in d['sets']:
        k = s['id'].lower()
        if k in seen:
            err(f'cards.json: set id {s["id"]} is used twice')
        seen[k] = 1
    seen = {}
    for c in d['cards']:
        k = (c['s'] + '-' + c['n']).lower()
        if k in seen:
            err(f'cards.json: card URL /card/{k}/ is used by two cards')
        seen[k] = 1
        if not re.match(r'^[a-z0-9-]+$', k):
            err(f'cards.json: card {c["s"]}:{c["n"]} makes an unsafe URL /card/{k}/')
    return d


def check_ld(url, html):
    for m in re.finditer(r'<script type="application/ld\+json">(.*?)</script>', html, re.S):
        raw = m.group(1).replace('<\\/', '</')
        try:
            obj = json.loads(raw)
        except ValueError as x:
            err(f'{url}: structured data does not parse ({x})')
            continue
        txt = json.dumps(obj)
        if re.search(r'"@type":\s*"(Offer|AggregateOffer)"|"(price|lowPrice|highPrice|offers)":', txt):
            err(f'{url}: structured data has an offer or price (not allowed until price wording is settled)')


def main():
    warn_only = '--warn' in sys.argv
    check_cards()
    rules = load_redirects()
    pages = {}   # url -> info
    titles, descs = {}, {}
    inbound = {}   # path -> set of pages linking to it (for seo_targets min_links)
    for f in sorted(glob.glob(os.path.join(ROOT, '**', '*.html'), recursive=True)):
        url = url_of(f)
        path = urlsplit(url).path
        if any(path.startswith(a) for a in ASSET_DIRS):
            continue
        html = open(f, encoding='utf-8').read()
        robots = re.search(r'<meta name="robots" content="([^"]*)"', html)
        noindex = bool(robots and 'noindex' in robots.group(1)) or path.endswith('.html')
        t = re.search(r'<title>(.*?)</title>', html, re.S)
        title = unescape(t.group(1).strip()) if t else ''
        canon = re.findall(r'<link rel="canonical" href="([^"]*)"', html)
        info = {'noindex': noindex, 'title': title, 'canon': canon, 'file': f, 'h1': h1_text(html)}
        pages[url] = info
        if path.endswith('.html'):          # 404.html and similar
            if canon:
                err(f'{path}: error page has a canonical (remove it)')
            continue
        if not title:
            err(f'{path}: no <title>')
        if not re.search(r'<meta name="description" content="[^"]+"', html):
            (warn if noindex else err)(f'{path}: no meta description')
        if noindex:
            if canon:
                err(f'{path}: noindex page has a canonical (pick one signal)')
        else:
            if len(canon) != 1:
                err(f'{path}: {len(canon)} canonical tags (needs exactly 1)')
            elif canon[0] != url:
                err(f'{path}: canonical points to {canon[0]}')
            titles.setdefault(title, []).append(path)
            dm = re.search(r'<meta name="description" content="([^"]*)"', html)
            if dm:
                descs.setdefault(dm.group(1), []).append(path)
                if len(unescape(dm.group(1))) > DESC_MAX:
                    soft_warn(f'meta descriptions over {DESC_MAX} characters', path)
            if len(title) > TITLE_MAX:
                soft_warn(f'titles over {TITLE_MAX} characters', path)
            check_headings(path, html)
        check_ld(path, html)
        # Card images need a real description.
        for im in re.finditer(r'<img\b[^>]*>', html):
            tag = im.group(0)
            src = re.search(r'\bsrc="([^"]*)"', tag)
            src = src.group(1) if src else ''
            if not re.search(r'img\.jonin\.cards/|/scans/|supabase\.co/storage|i\.ebayimg\.com/', src):
                continue          # icons, faces, symbols: decorative, alt="" is right
            if 'aria-hidden="true"' in tag:
                continue          # decorative card art (e.g. the /articles/ fan), hidden from screen readers
            a = re.search(r'\balt="([^"]*)"', tag)
            if not a:
                err(f'{path}: card image with no alt: {src[:80]}')
            elif not re.search(r'[A-Za-z]{3}', unescape(a.group(1))):
                err(f'{path}: card image with empty or number-only alt: {src[:80]}')
        # Internal links resolve.
        for h in set(re.findall(r'\bhref="(/[^"#?]*)', html)):
            hp = unescape(h)
            if hp != path:
                inbound.setdefault(hp, set()).add(path)
            if hp.startswith('//') or page_exists(hp):
                continue
            if any(rule_matches(s, hp) for s, _t, _c in rules):
                continue
            err(f'{path}: link to missing page {hp}')
    check_targets(pages, inbound)
    for title, ps in titles.items():
        if len(ps) > 1:
            err(f'duplicate title on {len(ps)} pages ({", ".join(ps[:3])}{"…" if len(ps) > 3 else ""}): {title[:90]}')
    for d, ps in descs.items():
        if len(ps) > 1:
            warn(f'same meta description on {len(ps)} pages ({", ".join(ps[:3])}{"…" if len(ps) > 3 else ""})')
    # Redirect rules.
    for s, t, code in rules:
        if t.startswith('/') and not s.endswith('*') and code.startswith('3'):
            if s.rstrip('/') == t.rstrip('/') and s != t and code.startswith('3'):
                pass   # /x -> /x/ is a trailing-slash fix, fine
            elif s == t:
                err(f'_redirects: {s} redirects to itself')
            nxt = [r for r in rules if r[0] == t and r[2].startswith('3')]
            if nxt:
                err(f'_redirects: {s} -> {t} -> {nxt[0][1]} is a chain (point it straight at the end)')
            if not t.endswith('*') and ':splat' not in t and not page_exists(t):
                err(f'_redirects: {s} goes to {t}, which has no page')
        if code.startswith('3') and not s.endswith('*') and s.endswith('/') and page_exists(s):
            err(f'_redirects: {s} redirects away, but a page is still built there')
    # Sitemaps.
    smap_urls = []
    idx = os.path.join(ROOT, 'sitemap.xml')
    xml = open(idx, encoding='utf-8').read() if os.path.exists(idx) else ''
    files = []
    if '<sitemapindex' in xml:
        for loc in re.findall(r'<loc>([^<]+)</loc>', xml):
            p = os.path.join(ROOT, urlsplit(unescape(loc)).path.lstrip('/'))
            if not os.path.isfile(p):
                err(f'sitemap index lists {loc}, which is missing')
            else:
                files.append(p)
    elif xml:
        files.append(idx)
    else:
        err('no sitemap.xml')
    for p in files:
        part = open(p, encoding='utf-8').read()
        locs = re.findall(r'<url><loc>([^<]+)</loc>', part)
        if len(locs) > 50000:
            err(f'{os.path.basename(p)}: {len(locs)} URLs (Google allows 50,000)')
        smap_urls += [unescape(u) for u in locs]
    seen = set()
    for u in smap_urls:
        if u in seen:
            err(f'sitemap: {u} listed twice')
        seen.add(u)
        info = pages.get(u)
        if not info:
            err(f'sitemap: {u} has no page file')
        elif info['noindex']:
            err(f'sitemap: {u} is noindex')
    for u, info in pages.items():
        path = urlsplit(u).path
        if info['noindex'] or path.endswith('.html') or any(path.startswith(x) for x in NOT_IN_SITEMAP):
            continue
        if u not in seen:
            warn(f'not in any sitemap: {path}')
    for kind, ps in sorted(soft.items()):
        warn(f'{len(ps)} {kind} ({", ".join(ps[:3])}{"…" if len(ps) > 3 else ""})')
    for m in warnings:
        print('warning:', m)
    for m in errors:
        print('ERROR:', m)
    print(f'SEO check: {len(pages)} pages, {len(smap_urls)} sitemap URLs, {len(errors)} errors, {len(warnings)} warnings')
    return 1 if errors and not warn_only else 0


if __name__ == '__main__':
    sys.exit(main())
