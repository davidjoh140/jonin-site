"""/top-100/: the 100 most expensive Naruto CCG cards (David, Dec 2 2026), built by build_pages.py.

Two lists on one page, graded and raw. One spot per card on each list, counted by that card's highest approved sale of
that kind: eBay, other marketplaces, and private sales once they're entered (same sale rules as every other list).
The rows come from cards.json "t100" (export_cards.attach_top100).
David, Dec 7 2026: no "for sale now" eBay line on the tiles any more (removed from top100.js too). Ranks 1-3 sit in a
bigger podium row with only #1 accented; every picture sits in the same frame and scans on the graded list carry a
small "Card scan" tag. The how-it-works copy moved to a reference block at the bottom.
"""
import re

from settings import TOP100_N

B = None
SLUG = 'top-100'
KINDS = (('g', 'graded', 'Graded', 'slabs from PSA, BGS, CGC and other graders'),
         ('r', 'raw', 'Raw', 'ungraded cards'))


def setup(build_pages):
    global B
    B = build_pages


def ranked(cards, kind):
    return sorted([c for c in cards if (c.get('t100') or {}).get(kind)], key=lambda c: c['t100'][kind][0])


def photo(c, kind):
    """The sold slab's photo on the graded list, when we still have it and it passed the slab check (same rule as the
    most-valuable lists), else ''."""
    ph = c['t100'][kind][6] if kind == 'g' else ''
    if ph and re.match(r'^https://', ph) and B.slab_tiles().get(ph.rsplit('/', 1)[-1], {}).get('status') not in ('noslab', 'check'):
        return ph
    return ''


def foil_scan(c, kind):
    """The scan of the printing that sold (the foil), from export_cards.printing_scan; '' on older cards.json."""
    t = c['t100'][kind]
    u = t[7] if len(t) > 7 else ''
    return u if re.match(r'^https://', u or '') else ''


def art(c, kind, eager):
    """Graded: the slab that sold, else the foil scan, else the card scan. Raw: the foil scan, else the card scan
    (David, Dec 6 2026)."""
    e, load = B.e, 'eager' if eager else 'lazy'
    ver = c['t100'][kind][2]
    ph = photo(c, kind)
    if ph:
        return (f'<img class="slab" loading="{load}" src="{e(ph)}" alt="{e(c["name"])} {e(c["n"])} {e(ver)} '
                f'Naruto card, the copy that sold" width="600" height="1000">')
    src = foil_scan(c, kind) or c.get('img') or c.get('th') or ''
    if re.match(r'^https://', src):
        return (f'<img loading="{load}" src="{e(src)}" alt="{e(c["name"])} {e(c["n"])} {e(ver.rsplit(" · ", 1)[0])} '
                f'Naruto CCG card" width="750" height="1050">'
                + ('<span class="t1scan">Card scan</span>' if kind == 'g' else ''))
    return f'<span class="noimg"><b>{e(c["n"])}</b></span>'


EDITION_SHORT = {'1st Edition': '1st Ed.', 'Unlimited': 'Unlimited'}


def chips(ver, kind):
    """One chip row in the same order on every tile: grade, finish, edition (PLACEHOLDER order, David to confirm).
    ver is export_cards.version_label: '1st Edition · Diamond foil · PSA 10' (blank parts left out)."""
    e = B.e
    parts = [p for p in (ver or '').split(' · ') if p]
    grade = parts.pop() if parts and (parts[-1] == 'Raw' or re.match(r'^[A-Z]{2,4} ', parts[-1])) else ''
    ed = next((p for p in parts if p in EDITION_SHORT), '')
    fin = next((p for p in parts if p not in EDITION_SHORT), '')
    out = ''
    if kind == 'g' and grade:
        out += f'<span class="t1c t1g">{e(grade)}</span>'
    if fin:
        sw = f'<span class="fx f-{B.FOIL_KEY[fin]}" aria-hidden="true"></span>' if fin in B.FOIL_KEY else ''
        out += f'<span class="t1c">{sw}{e(B.print_label(fin))}</span>'
    if ed:
        out += f'<span class="t1c">{e(EDITION_SHORT[ed])}</span>'
    return f'<span class="t1chips">{out}</span>' if out else ''


SOURCES = {'ebay': 'eBay', 'alt': 'Alt', 'fanatics': 'Fanatics', 'goldin': 'Goldin', 'pwcc': 'PWCC', 'heritage': 'Heritage'}


def source_tag(url, src, key=''):
    """Short, same-format sale source: 'eBay ↗' (affiliate-tagged link), 'Alt ↗', or plain 'Private sale'."""
    e = B.e
    ebay = 'ebay.com' in (url or '')
    name = 'eBay' if ebay else SOURCES.get((src or '').lower(), '' if (src or '') in ('', 'Private', 'Other') else src)
    if not url:
        return f'<span class="t1src">{e(name or "Private sale")}</span>'
    href = url + (('&' if '?' in url else '?') + B.epn('top100-sold', key).lstrip('&') if ebay else '')
    return (f'<a class="t1src" href="{e(href)}" target="_blank" rel="{"sponsored " if ebay else ""}noopener" '
            f'title="See the sale">{e(name or "See sale")} ↗</a>')


def row(c, kind, i, sets_by_id):
    e = B.e
    rank, price, ver, sold, url, src = c['t100'][kind][:6]
    s = sets_by_id[c['s']]
    when = B.sale_month(sold)
    top = ' t1top t1first' if rank == 1 else (' t1top' if rank <= 3 else '')
    return (f'<li class="t1tile{top}"><a class="t1art" href="/card/{B.slug(c)}/">'
            f'<span class="t1rank" aria-label="Rank {rank}">#{rank}</span>{art(c, kind, i < 6)}</a>'
            f'<div class="t1body"><a class="t1name" href="/card/{B.slug(c)}/">{e(c["name"])}</a>'
            f'<span class="t1set">{e(c["n"])} · {e(s["name"])}</span>'
            + chips(ver, kind)
            + f'<span class="t1price">{B.money(price)}</span>'
            f'<span class="t1when">{e(when) or "Date unknown"} · {source_tag(url, src, B.slug(c))}</span></div></li>')


def page(cards, sets_by_id):
    """The page HTML, or '' when there's nothing to rank yet."""
    e, SITE = B.e, B.SITE
    lists = {k: ranked(cards, k) for k, *_ in KINDS}
    if not any(lists.values()):
        return ''
    url = f'{SITE}/{SLUG}/'
    # David, Dec 4 2026: /top-100/ owns "most expensive Naruto cards" (searchers type "Naruto cards", not "CCG").
    # /most-valuable/ is now the by-character page and the biggest-sales guide tells the stories, so they don't compete.
    # David, Dec 6 2026: it also owns the overall "most valuable Naruto cards" search (keyword owner map, seo_targets.json).
    g, r = lists['g'], lists['r']
    lead_g, lead_r = (g[0] if g else None), (r[0] if r else None)
    lead = max([x for x in (lead_g and (lead_g, 'g'), lead_r and (lead_r, 'r')) if x], key=lambda x: x[0]['t100'][x[1]][1], default=None)
    # David, Dec 31 2026: the record price is in the title (kept up to date by the build). No "| Jonin", so Google doesn't cut
    # the price off; "valuable" stays in the H1.
    title = (f"Most Expensive Naruto Cards Ever Sold: #1 Went for {B.money(lead[0]['t100'][lead[1]][1])}" if lead else
             f'Most Expensive Naruto Cards Ever Sold: Top {TOP100_N} | Jonin')
    answer = ''
    if lead:
        c0, k0 = lead
        t0 = c0['t100'][k0]
        when0 = B.sale_month(t0[3])
        answer = (f"The most expensive Naruto card ever sold is {c0['name']} {c0['n']} ({sets_by_id[c0['s']]['name']}"
                  + (f", {t0[2].replace(' · ', ', ')}" if t0[2] else '') + f"), for {B.money(t0[1])}"
                  + (f" in {when0}" if when0 else '') + '.')
    # Only the #1 graded card in the description so it fits in Google's ~160 characters.
    desc = (f"The {TOP100_N} most expensive and valuable Naruto cards ever sold, graded and raw, ranked by real sales. "
            + (f"#1: {lead_g['name']} {lead_g['n']}, {lead_g['t100']['g'][2].split(' · ')[-1]}, {B.money(lead_g['t100']['g'][1])}."
               if lead_g else ''))
    upd = max([c['t100'][k][3] for k in lists for c in lists[k]], default='')
    # Graded / Raw tabs (David, Dec 6 2026). Plain anchor links without JS; top100.js turns them into tabs.
    jump = ('<div class="t1tabs" role="tablist">'
            + ''.join(f'<a class="t1tab" role="tab" href="#{slug_}" data-tab="{slug_}" aria-selected="{"true" if i == 0 else "false"}">'
                      f'{label} top {len(lists[k])}</a>' for i, (k, slug_, label, _) in enumerate(KINDS) if lists[k])
            + '</div>')
    secs = ''
    for k, slug_, label, what in KINDS:
        if not lists[k]:
            continue
        n = len(lists[k])
        secs += (f'<section class="t1sec" id="{slug_}" role="tabpanel">'
                 + B.sec_head(f'The {n} most expensive {label.lower()} Naruto CCG cards', f'{what} · highest recorded sale')
                 + f'<ol class="t1grid t1pod">{"".join(row(c, k, i, sets_by_id) for i, c in enumerate(lists[k][:3]))}</ol>'
                 + (f'<ol class="t1grid" start="4">{"".join(row(c, k, i + 3, sets_by_id) for i, c in enumerate(lists[k][3:]))}</ol>'
                    if len(lists[k]) > 3 else '')
                 + '</section>\n')
    body = ('<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/lists/">Rankings</a> › Top 100</nav>\n'
            f'<section class="sethead"><h1>Most expensive and valuable Naruto cards ever sold: Top {TOP100_N}</h1>\n'
            + B.updated_html(upd) + '\n'
            + (f'<p class="lede"><b>{e(answer)}</b></p>\n' if answer else '')
            + '<p class="lede">These are the most valuable Naruto cards ever sold, across every character. '
            'The most expensive cards in the original Bandai Naruto CCG (2006–2013), ranked by the highest price each '
            'card has actually sold for. Two lists: graded slabs and raw cards.</p>\n'
            # /articles/rarest-naruto-cards/ owns "rarest"; Google was showing this page for it (audit Dec 21 2026).
            + B.guide_line('rarest-naruto-cards', 'Most expensive isn’t always rarest: see the rarest Naruto cards')
            + '</section>\n'
            + B.AD_P + '\n'
            + f'<link rel="stylesheet" href="/top100.css?v={B.file_version("top100.css")}">\n'
            + jump + '\n'
            + secs
            # Reference block at the bottom (4-part page order, David Dec 7 2026).
            + '<section class="t1ref"><div><h2>How the list works</h2>'
            f'<p>Each card gets one spot per list, counted by its best sale of that kind. {B.SALES_RULE}{B.HOW_SALES} '
            'Updates on its own as new sales come in.</p></div>'
            + f'<div>{B.not_kayou()}</div></section>\n'
            '<p class="mt" style="margin-top:22px"><a href="/most-valuable/">Most valuable cards by character</a> · '
            + ((x + ' · ') if (x := B.AB.guide_link('biggest-naruto-ccg-sales', 'The stories behind the record sales')) else '')
            + '<a href="/price-guide/">Naruto card price guide</a> · <a href="' + B.WORTH_GUIDE + '">What are my cards worth?</a> · '
            '<a href="/lists/">All card lists</a></p>\n'
            f'<script src="/top100.js?v={B.file_version("top100.js")}" defer></script>\n')
    img = next((photo(c, 'g') for c in g if photo(c, 'g')), '') or \
        next((c['img'] for k in lists for c in lists[k] if re.match(r'^https://', c.get('img') or '')), SITE + '/og.png')
    ld = B.ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'ItemList', 'name': f'The {len(lists[k])} most expensive {label.lower()} Naruto cards ever sold', 'url': f'{url}#{slug_}',
         'numberOfItems': len(lists[k]), 'itemListOrder': 'https://schema.org/ItemListOrderDescending',
         'itemListElement': [{'@type': 'ListItem', 'position': c['t100'][k][0], 'name': f"{c['name']} {c['n']}",
                              'url': f'{SITE}/card/{B.slug(c)}/'} for c in lists[k]]}
        for k, slug_, label, _ in KINDS if lists[k]]
        + [B.crumbs(('Naruto CCG cards', SITE + '/'), ('Rankings', SITE + '/lists/'), ('Top 100', url))]})
    return B.HEAD.format(title=e(title), desc=e(desc), url=url, img=e(img), tw='summary_large_image', ld=ld) + body + B.FOOT
