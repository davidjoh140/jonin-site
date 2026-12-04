"""/top-100/: the 100 most expensive Naruto CCG cards (David, Dec 2 2026), built by build_pages.py.

Two lists on one page, graded and raw. One spot per card on each list, counted by that card's highest approved sale of
that kind: eBay, other marketplaces, and private sales once they're entered (same sale rules as every other list).
The rows come from cards.json "t100" (export_cards.attach_top100). Each row also shows the cheapest copy of that card
for sale right now, graded copies on the graded list and raw copies on the raw list (top100.js, affiliate-tagged).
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
    most-valuable lists), else the card scan."""
    ph = c['t100'][kind][6] if kind == 'g' else ''
    if ph and re.match(r'^https://', ph) and B.slab_tiles().get(ph.rsplit('/', 1)[-1], {}).get('status') not in ('noslab', 'check'):
        return ph
    return ''


def art(c, kind, eager):
    e, load = B.e, 'eager' if eager else 'lazy'
    ph = photo(c, kind)
    if ph:
        return (f'<img class="slab" loading="{load}" src="{e(ph)}" alt="{e(c["name"])} {e(c["n"])} {e(c["t100"][kind][2])} '
                f'Naruto card, the copy that sold" width="600" height="1000">')
    src = c.get('th') or c.get('img') or ''
    if re.match(r'^https://', src):
        return f'<img loading="{load}" src="{e(src)}" alt="{e(c["name"])} {e(c["n"])} Naruto CCG card" width="750" height="1050">'
    return f'<span class="noimg sm"><b>{e(c["n"])}</b></span>'


def row(c, kind, i, sets_by_id):
    e = B.e
    rank, price, ver, sold, url, src, _ph = c['t100'][kind]
    s = sets_by_id[c['s']]
    link = B.AB.sale_link(url, src).removeprefix(' · ')
    when = B.sale_month(sold)
    return (f'<li class="mvtrow t1row"><span class="mvn">{rank}</span><a class="mvtart" href="/card/{B.slug(c)}/">{art(c, kind, i < 3)}</a>'
            f'<div class="mvtinfo"><a class="mvtname" href="/card/{B.slug(c)}/">{e(c["name"])} <span class="h2n">{e(c["n"])}</span></a>'
            f'<span class="mt">{e(s["name"])} · {e(ver) or "—"}</span>'
            f'<span class="t1buy" data-card="{e(B.card_key(c))}" data-kind="{kind}"></span></div>'
            f'<div class="mvtprice"><b>{B.money(price)}</b><span class="mt">{e(when) or "—"}{" · " + link if link else ""}</span></div></li>')


def page(cards, sets_by_id):
    """The page HTML, or '' when there's nothing to rank yet."""
    e, SITE = B.e, B.SITE
    lists = {k: ranked(cards, k) for k, *_ in KINDS}
    if not any(lists.values()):
        return ''
    url = f'{SITE}/{SLUG}/'
    # David, Dec 4 2026: /top-100/ owns "most expensive Naruto cards" (searchers type "Naruto cards", not "CCG").
    # /most-valuable/ is now the by-character page and the biggest-sales guide tells the stories, so they don't compete.
    title = f'Most Expensive Naruto Cards Ever Sold – Top {TOP100_N} | Jonin'
    g, r = lists['g'], lists['r']
    lead_g, lead_r = (g[0] if g else None), (r[0] if r else None)
    lead = max([x for x in (lead_g and (lead_g, 'g'), lead_r and (lead_r, 'r')) if x], key=lambda x: x[0]['t100'][x[1]][1], default=None)
    answer = ''
    if lead:
        c0, k0 = lead
        t0 = c0['t100'][k0]
        when0 = B.sale_month(t0[3])
        answer = (f"The most expensive Naruto card ever sold is {c0['name']} {c0['n']} ({sets_by_id[c0['s']]['name']}"
                  + (f", {t0[2].replace(' · ', ', ')}" if t0[2] else '') + f"), for {B.money(t0[1])}"
                  + (f" in {when0}" if when0 else '') + '.')
    bits = []
    if lead_g:
        bits.append(f"graded: {lead_g['name']} {lead_g['n']} ({lead_g['t100']['g'][2]}) at {B.money(lead_g['t100']['g'][1])}")
    if lead_r:
        bits.append(f"raw: {lead_r['name']} {lead_r['n']} at {B.money(lead_r['t100']['r'][1])}")
    desc = (f"The {TOP100_N} most expensive Naruto cards ever sold (original Bandai Naruto CCG), graded and raw, ranked by real sales. "
            f"#1 {'; #1 '.join(bits)}.")
    upd = max([c['t100'][k][3] for k in lists for c in lists[k]], default='')
    jump = ''.join(f'<a class="{"primary" if i == 0 else "ghostbtn"}" href="#{slug_}">{label} top {len(lists[k])}</a>'
                   for i, (k, slug_, label, _) in enumerate(KINDS) if lists[k])
    secs = ''
    for k, slug_, label, what in KINDS:
        if not lists[k]:
            continue
        n = len(lists[k])
        secs += (f'<section class="mvtop" id="{slug_}">'
                 + B.sec_head(f'The {n} most expensive {label.lower()} Naruto CCG cards', f'{what} · highest recorded sale')
                 + f'<ol class="mvtlist">{"".join(row(c, k, i, sets_by_id) for i, c in enumerate(lists[k]))}</ol></section>\n')
    body = ('<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/lists/">Rankings</a> › Top 100</nav>\n'
            f'<section class="sethead"><h1>Most expensive Naruto cards ever sold: Top {TOP100_N}</h1>\n'
            + (f'<p class="lede"><b>{e(answer)}</b></p>\n' if answer else '')
            + '<p class="lede">The most expensive cards in the original Bandai Naruto CCG (2006–2013), ranked by the highest price each '
            'card has actually sold for. Two lists: graded slabs and raw cards. Each card gets one spot per list, counted by its '
            'best sale of that kind. Every row shows the cheapest copy for sale right now.</p>\n'
            f'<p class="mt">{B.SALES_RULE}{B.HOW_SALES} Updates on its own as new sales come in'
            + (f', latest sale counted {e(B.sale_day(upd))}' if upd else '') + '.</p>\n'
            f'<p class="btns">{jump}</p></section>\n'
            + secs
            + '<p class="lsnote">Listings are live from eBay. Some links are affiliate links: Jonin may earn a small commission at no cost to you.</p>\n'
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
