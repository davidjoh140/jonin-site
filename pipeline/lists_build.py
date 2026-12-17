"""Card lists for jonin.cards, built by build_pages.py.

  /lists/                               hub: featured lists, live previews (record sales, last 30 days, favorites),
                                        every character's lists, and links to the other value pages
  /most-popular/                        most-voted cards overall + each character's popular list
  /character/<slug>/most-popular/       a character's most-voted cards
(/most-valuable/ and /character/<slug>/most-valuable/ are built in build_pages.py.)

Votes come from pipeline/votes.json (export_cards.py, from Supabase card_votes): only counts, never who voted.
A popular list goes live once VOTE_MIN_VOTERS people have voted for that character (David confirmed 5),
the same rule as the live Top 3 on character pages. Until then the page doesn't exist and isn't linked.
"""
import json, os, re, shutil

from settings import VOTE_MIN_VOTERS, POPULAR_TOP
import titles as T

VOTES_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'votes.json')
B = None


def setup(build_pages):
    global B
    B = build_pages


def load_votes():
    return json.load(open(VOTES_FILE, encoding='utf-8')) if os.path.exists(VOTES_FILE) else {}


def popular_ranked(v, cards_by_key, top=POPULAR_TOP):
    """[(card, votes)] most-voted first, for a character's (or the overall) tally, if it has enough voters."""
    if not v or v.get('voters', 0) < VOTE_MIN_VOTERS:
        return []
    return [(cards_by_key[k], n) for k, n in v.get('cards', []) if k in cards_by_key and n > 0][:top]


def art(c, eager=False):
    e = B.e
    return (f'<img loading="{"eager" if eager else "lazy"}" src="{e(c.get("th") or c["img"])}" alt="{e(c["name"])} {e(c["n"])} Naruto CCG card" width="750" height="1050">'
            if re.match(r'^https://', c.get('img') or '') else f'<span class="noimg sm"><b>{e(c["n"])}</b></span>')


def pop_page(ch, ranked, voters, sets_by_id, pop_chars):
    e, SITE = B.e, B.SITE
    url = f'{SITE}/character/{ch["slug"]}/most-popular/'
    n = len(ranked)
    title = T.branded(f"Most popular {ch['name']} cards in the Naruto CCG (top {n})")
    lead = ranked[0][0]
    desc = (f"The {n} most popular {ch['name']} cards in the original Bandai Naruto CCG, voted by {voters} collectors. "
            f"#1: {lead['name']} {lead['n']} ({sets_by_id[lead['s']]['name']}).")
    rows = ''.join(
        f'<li class="mvrow"><span class="mvn">{i + 1}</span><a class="mvart" href="/card/{B.slug(c)}/">{art(c, i == 0)}</a>'
        f'<div class="mvinfo"><h2><a href="/card/{B.slug(c)}/">{e(c["name"])} <span class="h2n">{e(c["n"])}</span></a></h2>'
        f'<p class="mt"><span class="stag">{B.sym_img(sets_by_id[c["s"]])}{e(sets_by_id[c["s"]]["name"])}</span> · {e(c["n"])} · {e(c["r"])}</p>'
        f'<dl><dt>Votes</dt><dd><b class="band">{v}</b></dd></dl></div></li>' for i, (c, v) in enumerate(ranked))
    others = ''.join(f'<a class="chip" href="/character/{o["slug"]}/most-popular/"><img src="/chars/{o["slug"]}.webp" alt="" width="24" height="24" loading="lazy">{e(o["label"])}</a>'
                     for o in pop_chars if o is not ch)
    body = (f'<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/characters/">Characters</a> › <a href="/character/{ch["slug"]}/">{e(ch["name"])}</a> › <a href="/most-popular/">Most popular</a></nav>\n'
            f'<section class="sethead charhead"><h1><img class="face" src="/chars/{ch["slug"]}.webp" alt="" width="56" height="56">Most popular {e(ch["name"])} cards</h1>\n'
            f'<p class="lede">The {e(ch["name"])} cards collectors like most, ranked by votes on Jonin. {voters} people have voted so far. Every signed-in collector gets 3 votes per character.</p>\n'
            f'<p class="btns"><a class="primary" href="/character/{ch["slug"]}/#vote-top">⭐ Cast your votes</a>'
            + (f'<a class="ghostbtn" href="/character/{ch["slug"]}/most-valuable/">💰 Most valuable {e(ch["label"])} cards</a>' if ch.get('mv') else '')
            + f'</p></section>\n<ol class="mvlist">{rows}</ol>\n'
            + B.listing_strip('list-strip', ch['slug'] + '-most-popular', [c for c, _ in ranked], order='rank', q='naruto ccg ' + ch['name'],
                              heading='Cards on this list for sale now', sub='Cheapest copy of each, in list order')
            + (f'<section class="others"><h2>Most popular cards of other characters</h2><div class="chips">{others}</div></section>\n' if others else '')
            + '<p class="btns" style="margin-top:22px"><a class="ghostbtn" href="/lists/">All Naruto CCG lists</a></p>\n')
    img = next((c['img'] for c, _ in ranked if re.match(r'^https://', c.get('img') or '')), SITE + '/og.png')
    ld = B.ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'ItemList', 'name': title, 'description': desc, 'url': url, 'numberOfItems': n,
         'itemListOrder': 'https://schema.org/ItemListOrderDescending',
         'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': f"{c['name']} {c['n']}",
                              'url': f'{SITE}/card/{B.slug(c)}/'} for i, (c, _) in enumerate(ranked)]},
        B.crumbs(('Naruto CCG cards', SITE + '/'), ('Characters', SITE + '/characters/'),
                 (ch['name'], f'{SITE}/character/{ch["slug"]}/'), ('Most popular', url))]})
    return B.HEAD.format(title=e(title), desc=e(desc), url=url, img=e(img), tw='summary_large_image', ld=ld) + body + B.FOOT


def mini(c, i, sets_by_id, extra):
    e = B.e
    return (f'<a class="mvmini" href="/card/{B.slug(c)}/"><span class="mvn">{i + 1}</span>{art(c)}'
            f'<b>{e(c["name"])}</b><span class="mt">{e(c["n"])} · {e(sets_by_id[c["s"]]["name"])}</span><span class="band">{extra}</span></a>')


def pop_index(overall, all_voters, pop_chars, pop_ranked, chars, sets_by_id):
    e, SITE = B.e, B.SITE
    url = f'{SITE}/most-popular/'
    title = 'Best Naruto Cards: Most Popular Naruto CCG Cards, Voted | Jonin'
    desc = ('The best and coolest cards in the original Bandai Naruto CCG, voted by collectors on Jonin. '
            'An overall top list plus the most popular cards for each character.')
    vt = lambda n: f'{n} vote{"s" if n != 1 else ""}'
    over = ('<section class="mvlistcard">' + B.sec_head('Most popular across the whole game', f'{all_voters} collectors voted')
            + f'<div class="mvminis">{"".join(mini(c, i, sets_by_id, vt(v)) for i, (c, v) in enumerate(overall[:6]))}</div></section>') if overall else ''
    blocks = ''.join(
        '<section class="mvlistcard">'
        + B.sec_head(f'<a href="/character/{ch["slug"]}/most-popular/"><img class="face" src="/chars/{ch["slug"]}.webp" alt="" width="44" height="44">'
                     f'Most popular {e(ch["name"])} cards</a>', f'Top {len(pop_ranked[ch["slug"]])}')
        + f'<div class="mvminis">{"".join(mini(c, i, sets_by_id, vt(v)) for i, (c, v) in enumerate(pop_ranked[ch["slug"]][:3]))}</div>'
        f'<p class="btns"><a class="primary" href="/character/{ch["slug"]}/most-popular/">See the full list →</a></p></section>' for ch in pop_chars)
    vote_chips = ''.join(f'<a class="chip" href="/character/{c["slug"]}/#vote-top"><img src="/chars/{c["slug"]}.webp" alt="" width="24" height="24" loading="lazy">{e(c["label"])}</a>' for c in chars)
    empty = '' if (over or blocks) else (f'<p class="lede">Voting is open. A character\'s list shows here once {VOTE_MIN_VOTERS} collectors have voted for their cards.</p>')
    body = (f'<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/lists/">Rankings</a> › Most popular</nav>\n'
            f'<section class="sethead"><h1>Best Naruto cards: the most popular, voted by collectors</h1>\n'
            f'<p class="lede">The best cards in the whole original Bandai Naruto card game (2006–2013), as voted by collectors: one list across every character, then a list for each character. Every signed-in collector gets 3 votes per character, and the lists update as votes come in.</p></section>\n'
            f'{empty}{over}{blocks}\n'
            + B.listing_strip('list-strip', 'most-popular', [c for c, _ in overall], order='rank',
                              heading='Cards on this list for sale now', sub='Cheapest copy of each, in list order')
            + f'<section class="others" id="vote">{B.sec_head("Vote for your favorites", "Pick a character")}<div class="chips">{vote_chips}</div></section>\n')
    ld = B.ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'ItemList', 'name': title, 'description': desc, 'url': url, 'numberOfItems': len(pop_chars),
         'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': f"Most popular {ch['name']} cards",
                              'url': f'{SITE}/character/{ch["slug"]}/most-popular/'} for i, ch in enumerate(pop_chars)]},
        B.crumbs(('Naruto CCG cards', SITE + '/'), ('Rankings', SITE + '/lists/'), ('Most popular', url))]})
    page = B.HEAD.format(title=e(title), desc=e(desc), url=url, img=e(SITE + '/og.png'), tw='summary_large_image', ld=ld) + body + B.FOOT
    if not (over or blocks):   # nothing to rank yet: keep it out of search until the first list is live
        page = page.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex">', 1)
    return page


RECENT_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lists_recent_sales.json')
CHAR_CLAMP = 12   # characters shown before "View all" on /lists/ (all are in the HTML; lists.js folds the rest)


def load_recent():
    """Biggest sales of the last LISTS_RECENT_DAYS days (export_cards.recent_big_sales), or {} before the first export."""
    try:
        return json.load(open(RECENT_FILE, encoding='utf-8'))
    except (OSError, ValueError):
        return {}


def thumb(c, alt, eager=False):
    """Card scan for the hub: the small thumbnail when there is one, fixed 5:7 box so nothing shifts as it loads."""
    e = B.e
    src = c.get('th') or c.get('img') or ''
    if not re.match(r'^https://', src):
        return f'<span class="noimg sm" aria-hidden="true"><b>{e(c["n"])}</b></span>'
    return (f'<img src="{e(src)}" alt="{e(alt)}" width="750" height="1050" decoding="async"'
            f'{" fetchpriority=high" if eager else " loading=lazy"}>')


def ver_html(v):
    """'1st Edition · Super Rare · PSA 10' -> version text with the grade as a pill; raw copies get no pill."""
    e = B.e
    parts = [x for x in (v or '').split(' · ') if x]
    grade = parts.pop() if parts and re.match(r'^(PSA|BGS|CGC|SGC|Beckett|TAG|ACE)\b', parts[-1]) else ''
    if parts and parts[-1] == 'Raw':
        parts.pop()
    return e(' · '.join(parts)) + (f' <i class="lhg">{e(grade)}</i>' if grade else '')


def top_price(c):
    """Exact top sale where it's public (cards on a most-valuable list), else the free band."""
    t = c['top']
    if len(t) > 4 and t[4]:
        return B.money(t[4]), True
    return (B.BANDS[t[1]] if 0 <= t[1] < len(B.BANDS) else ''), False


def sale_row(i, c, sets_by_id, price, exact, ver, when, src=''):
    e = B.e
    s = sets_by_id[c['s']]
    where = f' · {e(src)}' if src and src not in ('eBay', 'Private', 'Other') else ''
    return (f'<li class="lhr"><span class="lhn">{i + 1}</span>{thumb(c, B.card_alt(c, s))}'
            f'<div class="lhri"><a class="lhrn" href="/card/{B.slug(c)}/">{e(c["name"])}</a>'
            f'<span class="lhrm">{e(c["n"])} · {e(s["name"])}</span><span class="lhv">{ver_html(ver)}</span></div>'
            f'<div class="lhpx"><b class="{"lhp" if exact else "lhp lhb"}">{e(price)}</b><span>{e(B.sale_date(when))}{where}</span></div></li>')


def fan(cards, sets_by_id):
    """Three overlapping card scans for a featured-list card (art first: the cards are the attraction)."""
    cs = [c for c in cards if re.match(r'^https://', c.get('th') or c.get('img') or '')][:3]
    if len(cs) < 3:
        return ''
    order = [cs[1], cs[0], cs[2]]   # #1 in the middle, on top
    return '<div class="lhfan" aria-hidden="true">' + ''.join(
        f'<img src="{B.e(c.get("th") or c["img"])}" alt="{B.e(B.card_alt(c, sets_by_id[c["s"]]))}" width="750" height="1050" decoding="async">' for c in order) + '</div>'


def lists_index(chars, cards, sets_by_id, mv_chars, pop_chars, overall, all_voters, popular_live):
    e, SITE = B.e, B.SITE
    from settings import LISTS_PREVIEW_N, LISTS_RECENT_DAYS
    url = f'{SITE}/lists/'
    title = 'Naruto CCG Card Rankings & Collector Lists | Jonin'
    desc = ('Explore Naruto CCG card rankings, the most expensive cards ever sold, collector favorites, rare cards and price '
            'guides for the original Bandai Naruto card game.')
    by_key = {c['s'] + ':' + c['n']: c for c in cards}
    sold = sorted([c for c in cards if c.get('top') and c['s'] in sets_by_id], key=lambda c: c['top'][0])
    records = sold[:LISTS_PREVIEW_N]
    rec = load_recent()
    recent = [(by_key[k], p, v, d, src) for k, p, v, d, _u, src in rec.get('sales', []) if k in by_key][:LISTS_PREVIEW_N]
    favs = overall[:LISTS_PREVIEW_N]
    # Dec 17 2026: same grouping as the price guide's Raw value view, so the #band-N links land on matching counts
    bands = [sum(1 for c in cards if c.get('pb') is not None and B.guide_raw_band(c) == b) for b in range(len(B.BANDS))]
    latest = max((c['top'][3] for c in sold if c['top'][3]), default='')
    mv_set, pop_set = {c['slug'] for c in mv_chars}, {c['slug'] for c in pop_chars}
    n_sold = len(sold)
    n_sale_cards = rec.get('sale_cards') or n_sold   # same count as the homepage (cards_tracked); the ranked count before the first export

    # ---- header
    rec_px = top_price(records[0]) if records else ('', False)
    stats = ''.join(f'<li>{x}</li>' for x in (
        f'<b>{n_sale_cards:,}</b> cards with a recorded sale' if n_sale_cards else '',
        f'<b>{e(rec_px[0])}</b> record sale' if rec_px[1] else '',
        f'<b>{all_voters}</b> collectors voting' if popular_live and all_voters else '',
        f'Latest sale {e(B.sale_date(latest))}' if latest else '') if x)
    head = ('<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › Rankings</nav>\n'
            '<section class="lhhead"><h1>Naruto CCG Card Rankings</h1>\n'
            '<p class="lede">Discover the most valuable, most popular, and most sought-after cards in Naruto CCG history.</p>\n'
            + (f'<ul class="lhstats">{stats}</ul>' if stats else '') + '</section>\n')

    # ---- featured lists: art picked from the real rankings
    # Price guide art: the top card of each of the three highest bands, past the record cards, so it spans what cards are worth
    past = [c for c in sold[LISTS_PREVIEW_N:] if re.match(r'^https://', c.get('th') or c.get('img') or '')]
    guide_art = [x for x in (next((c for c in past if c.get('pb') == b), None) for b in range(len(B.BANDS) - 1, 0, -1)) if x]
    feats = [
        ('/price-guide/', 'Naruto CCG Price Guide', 'Explore recorded sales and discover what your cards are worth.', 'Explore Prices',
         fan(guide_art, sets_by_id), f'{sum(bands):,} cards priced from real sales' if sum(bands) else ''),
        ('/top-100/', 'Most Expensive Naruto Cards', 'The 100 biggest recorded sales in Naruto CCG history, graded and raw.', 'View Top 100',
         fan(records, sets_by_id), f'Record: {rec_px[0]}' if rec_px[1] else f'{len(mv_chars)} character lists'),
        ('/most-popular/', 'Most Popular Naruto Cards', "Explore the community's favorite cards, ranked by collector votes.", 'Explore Favorites',
         fan([c for c, _ in overall], sets_by_id), f'{all_voters} collectors have voted' if popular_live and all_voters else 'Voting is open'),
    ]
    feat = ('<section class="lhfeat" aria-labelledby="lh-feat"><h2 id="lh-feat" class="vh">Featured rankings</h2>'
            + ''.join(f'<a class="lhf{"" if art else " lhf0"}" href="{href}">{art}<div class="lhfb"><h3>{e(h)}</h3><p class="lhfp">{e(p)}</p>'
                      f'{f"<span class=lhfm>{e(meta)}</span>" if meta else ""}<span class="lhgo">{e(cta)} <span aria-hidden="true">→</span></span></div></a>'
                      for href, h, p, cta, art, meta in feats)
            + '</section>\n')

    # ---- sales previews
    sales = ''
    if records:
        rec_rows = ''.join(sale_row(i, c, sets_by_id, *top_price(c), c['top'][2], c['top'][3]) for i, c in enumerate(records))
        cols = (f'<div class="lhcol"><h3>All-time record sales</h3><ol class="lhrows">{rec_rows}</ol>'
                f'<p class="lhmore"><a href="/top-100/">Top 100 most expensive cards, graded and raw →</a> · <a href="/most-valuable/">Most valuable by character →</a></p></div>')
        if recent:
            span = f'{B.sale_date(rec["from"])} – {B.sale_date(rec["to"])}'
            rows = ''.join(sale_row(i, c, sets_by_id, B.money(p), True, v, d, src) for i, (c, p, v, d, src) in enumerate(recent))
            cols += (f'<div class="lhcol"><h3>Biggest sales, last {LISTS_RECENT_DAYS} days <span>{e(span)}</span></h3><ol class="lhrows">{rows}</ol>'
                     f'<p class="lhmore"><a href="/price-guide/">Every card with a recorded sale, in the price guide →</a></p></div>')
        art = B.AB.guide_link('biggest-naruto-ccg-sales', 'The biggest Naruto CCG sales, and the stories behind them →')
        sales = (f'<section class="lhsec" aria-labelledby="lh-sales"><div class="lhsh"><h2 id="lh-sales">Highest recorded sales</h2>'
                 f'<a href="/top-100/">Top 100 →</a></div>'
                 f'<div class="lhcols">{cols}</div>'
                 f'<p class="lhnote">{B.SALES_RULE} Each card takes one spot, at its highest approved sale (any edition, foil or grade).'
                 f'{" " + art if art else ""}</p></section>\n')

    # ---- community favorites
    fav = ''
    if favs:
        vt = lambda n: f'{n} vote{"s" if n != 1 else ""}'
        items = ''.join(
            f'<li><a class="lhfc" href="/card/{B.slug(c)}/"><span class="lhn">{i + 1}</span>{thumb(c, B.card_alt(c, sets_by_id[c["s"]]))}'
            f'<b>{e(c["name"])}</b><span class="lhrm">{e(c["n"])} · {e(sets_by_id[c["s"]]["name"])}</span><span class="lhvt">{vt(v)}</span></a></li>'
            for i, (c, v) in enumerate(favs))
        fav = (f'<section class="lhsec" aria-labelledby="lh-fav"><div class="lhsh"><h2 id="lh-fav">Community favorites</h2>'
               f'<a href="/most-popular/">Full community top 10 →</a></div>'
               f'<p class="lhsub">The cards collectors love most across the whole game, ranked by votes on Jonin.</p>'
               f'<ol class="lhfavs">{items}</ol>'
               f'<div class="lhcta"><p><b>Have a favorite?</b> Every signed-in collector gets 3 votes per character, and the rankings update as votes come in.</p>'
               f'<a class="primary" href="/most-popular/#vote">Vote for your favorites</a></div></section>\n')

    # ---- browse by character: every character list link is a plain HTML link; the toggle only changes which one the card opens
    shown = [ch for ch in chars if ch['slug'] in mv_set or ch['slug'] in pop_set]
    cells = []
    for ch in shown:
        sl = ch['slug']
        mv_u = f'/character/{sl}/most-valuable/' if sl in mv_set else ''
        pop_u = f'/character/{sl}/most-popular/' if sl in pop_set else ''
        main = mv_u or f'/character/{sl}/'
        links = ((f'<a class="mv" href="{mv_u}">Most valuable<span class="vh"> {e(ch["name"])} cards</span></a>' if mv_u else '')
                 + (f'<a class="pop" href="{pop_u}">Most popular<span class="vh"> {e(ch["name"])} cards</span></a>' if pop_u else ''))
        cells.append(
            f'<li class="lhc{"" if mv_u else " nomv"}{"" if pop_u else " nopop"}">'
            f'<img src="/char-art/{sl}.webp" alt="{e(ch["name"])} art from a Naruto CCG card" width="480" height="360" loading="lazy" decoding="async">'
            f'<a class="lhcm" href="{main}" data-mv="{mv_u or f"/character/{sl}/"}" data-pop="{pop_u or f"/character/{sl}/"}">{e(ch["name"])}</a>'
            f'<span class="lhcl">{links}</span></li>')
    char = ''
    if cells:
        more = len(cells) - CHAR_CLAMP
        char = (f'<section class="lhsec" id="characters" aria-labelledby="lh-char"><div class="lhsh"><h2 id="lh-char">Browse by Character</h2>'
                f'<div class="lhtog" role="group" aria-label="Open each character\'s" hidden>'
                f'<button type="button" data-mode="mv" aria-pressed="true">Most valuable</button>'
                f'<button type="button" data-mode="pop" aria-pressed="false">Most popular</button></div></div>'
                f'<p class="lhsub">The top cards for each character, by highest recorded sale or by collector votes.</p>'
                f'<ul class="lhchars" data-mode="mv" data-clamp="{CHAR_CLAMP}">{"".join(cells)}</ul>'
                + (f'<p class="lhall" hidden><button type="button" aria-expanded="false">View all {len(cells)} characters</button></p>' if more > 0 else '')
                + '</section>\n')

    # ---- explore more: only destinations that exist and are backed by data
    band_li = ''.join(f'<li><a href="/price-guide/#band-{b}">Naruto cards {"worth " if b else ""}{e(B.BANDS[b])}</a><span>{bands[b]:,} cards</span></li>'
                      for b in range(len(B.BANDS) - 1, -1, -1) if bands[b])
    years = {}
    for s in sets_by_id.values():
        y = B.set_year(s)
        if y:
            years.setdefault(y, 0)
    year_li = ''.join(f'<li><a href="/year/{y}/">{y} Naruto cards</a></li>' for y in sorted(years))
    guides = [x for x in (
        B.AB.guide_link('biggest-naruto-ccg-sales', 'The stories behind the record sales'),
        B.AB.guide_link('naruto-ccg-alt-art-20', 'Alt Art /20: the 20 numbered alternate-art cards'),
        f'<a href="/{B.VP.GUIDE_SLUG}/">What are my Naruto cards worth?</a>',
        '<a href="/sealed/">Sealed booster box, pack and tin prices</a>',
        B.AB.guide_link('naruto-ccg-1st-edition-vs-unlimited', '1st Edition vs Unlimited: how to tell'),
    ) if x]
    explore = ('<section class="lhsec" aria-labelledby="lh-more"><div class="lhsh"><h2 id="lh-more">Explore More Rankings</h2></div><div class="lhex">'
               + (f'<div><p class="lhexh">Cards by value</p><ul class="lhlinks">{band_li}</ul></div>' if band_li else '')
               + (f'<div><p class="lhexh">Most valuable cards by year</p><ul class="lhlinks lhyears">{year_li}</ul></div>' if year_li else '')
               + f'<div><p class="lhexh">Records and value guides</p><ul class="lhlinks">{"".join(f"<li>{g}</li>" for g in guides)}</ul></div>'
               + '</div></section>\n')

    # ---- how the lists work + quieter links
    about = ('<section class="lhsec lhabout" aria-labelledby="lh-how"><h2 id="lh-how">How Jonin ranks Naruto CCG cards</h2><div class="lhhow">'
             '<p><b>Most valuable</b> lists rank each card by the highest price it has sold for, from eBay and other marketplaces. '
             + B.SALES_RULE + ' '
             'Each card takes one spot, counted by its best-selling version, so a card and its foil can’t both appear.</p>'
             f'<p><b>Most popular</b> lists rank cards by collector votes. Every signed-in collector gets 3 votes per character, and a character’s list goes live once {VOTE_MIN_VOTERS} collectors have voted.</p>'
             '<p><b>The price guide</b> groups every card with a recorded sale by value. Exact prices by edition, foil and grade, with every sold listing, are free with a <a href="/club/">Jonin account</a>.</p>'
             '</div><p class="lhquiet"><a href="/characters/">Every character</a> · <a href="/sets/">Every set</a> · <a href="/">Search all cards</a></p></section>\n')

    body = head + feat + sales + fav + char + explore + about
    if cells:
        body += f'<script src="/lists.js?v={B.file_version("lists.js")}" defer></script>\n'
    ld = B.ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'CollectionPage', 'name': title, 'description': desc, 'url': url,
         'mainEntity': {'@type': 'ItemList', 'itemListElement': [
             {'@type': 'ListItem', 'position': i + 1, 'name': h, 'url': SITE + href} for i, (href, h, *_x) in enumerate(feats)]}},
        B.crumbs(('Naruto CCG cards', SITE + '/'), ('Rankings', url))]})
    og = next((c['img'] for c in records if re.match(r'^https://', c.get('img') or '')), SITE + '/og.png')
    page = B.HEAD.format(title=e(title), desc=e(desc), url=url, img=e(og), tw='summary_large_image', ld=ld) + body + B.FOOT
    return page.replace('<link rel="stylesheet" href="/themes.css', f'<link rel="stylesheet" href="/lists.css?v={B.file_version("lists.css")}"><link rel="stylesheet" href="/themes.css', 1)


def build(chars, cards_by_key, sets_by_id, mv_chars):
    """Writes the popular pages and both hubs. Returns (files changed, urls for the sitemap)."""
    votes = load_votes()
    pop_ranked = {}
    for ch in chars:
        r = popular_ranked(votes.get(ch['slug']), cards_by_key)
        ch['pop'] = bool(r)
        if r:
            pop_ranked[ch['slug']] = r
    pop_chars = [ch for ch in chars if ch.get('pop')]
    overall = popular_ranked(votes.get('_all'), cards_by_key, 10)
    changed, urls = 0, [B.SITE + '/lists/']
    for ch in chars:
        d = os.path.join(B.ROOT, 'character', ch['slug'], 'most-popular')
        if ch.get('pop'):
            changed += B.write(os.path.join(d, 'index.html'),
                               pop_page(ch, pop_ranked[ch['slug']], votes[ch['slug']]['voters'], sets_by_id, pop_chars))
            urls.append(f'{B.SITE}/character/{ch["slug"]}/most-popular/')
        elif os.path.isdir(d):
            shutil.rmtree(d)
    live = bool(overall or pop_chars)
    changed += B.write(os.path.join(B.ROOT, 'most-popular', 'index.html'),
                       pop_index(overall, votes.get('_all', {}).get('voters', 0), pop_chars, pop_ranked, chars, sets_by_id))
    if live:
        urls.insert(1, B.SITE + '/most-popular/')
    changed += B.write(os.path.join(B.ROOT, 'lists', 'index.html'),
                       lists_index(chars, list(cards_by_key.values()), sets_by_id, mv_chars, pop_chars, overall,
                                   votes.get('_all', {}).get('voters', 0), live))
    return changed, urls
