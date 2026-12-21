"""/sealed/ (the sealed catalog: product types, collection progress, search / filters, market, contributions),
/sealed/<type>/ (product-type pages, CATEGORY) and /sealed/<slug>/ (one product: price by edition, last five sold,
what's listed now). Redesigned 2026-12-01; client side in public/sealed-catalog.js and public/sealed-contrib.js. Data: pipeline/sealed.json from sealed_export.py. Free for everyone (David, 2026-11-27).
PLACEHOLDER copy throughout for David to edit."""
import html
import json
import os
import re
import shutil

import titles as T

B = None   # build_pages module, set by setup()
DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sealed.json')
# customid per spot and product (plan v2 step 2, 2026-11-30): same format as build_pages.epn().
KIND = {'booster_box': 'Booster box', 'booster_pack': 'Booster pack', 'blister_pack': 'Blister pack',
        'blister_3pack': '3-pack blister', 'blister_box': 'Blister box', 'theme': 'Theme deck',
        'starter': 'Starter deck', 'tin': 'Tin', 'tournament_pack': 'Tournament pack'}
KIND_PLURAL = {'booster_box': 'Booster boxes', 'booster_pack': 'Booster packs', 'blister_pack': 'Blister packs',
               'blister_3pack': '3-pack blisters', 'blister_box': 'Blister boxes', 'theme': 'Theme decks',
               'starter': 'Starter decks', 'tin': 'Tins', 'tournament_pack': 'Tournament packs'}
KIND_ORDER = ['booster_box', 'booster_pack', 'blister_box', 'blister_3pack', 'blister_pack', 'theme', 'starter', 'tin', 'tournament_pack']
# Product types that share one page and one filter (David, 2026-12-01): Bandai called the same preconstructed decks
# "starter" on some boxes and "theme" on others, so they're listed together. Each product keeps its box wording.
GROUP_OF = {'starter': 'theme'}
GROUP_PLURAL = {'theme': 'Theme & starter decks'}
GROUP_ONE = {'theme': 'theme or starter deck'}


LISTED_TILES = 4   # PLACEHOLDER (Dec 7): priciest live products shown as tiles on /sealed/


def grp(kind):
    return GROUP_OF.get(kind, kind)


GROUP_ORDER = [k for k in KIND_ORDER if k not in GROUP_OF]


def gplural(k):
    return GROUP_PLURAL.get(k) or KIND_PLURAL[k]


ICON = {'booster_box': '📦', 'booster_pack': '🎴', 'blister_box': '📦', 'blister_3pack': '🎴', 'blister_pack': '🎴', 'theme': '🃏', 'starter': '🃏', 'tin': '🥫', 'tournament_pack': '🏆'}


_BY_SET = None


def set_link(set_id):
    """'Sealed from this set' button for set pages ('' if the set has no sealed products)."""
    global _BY_SET
    if _BY_SET is None:
        _BY_SET = {}
        for p in load():
            _BY_SET.setdefault(p['set'], 0)
            _BY_SET[p['set']] += 1
    return f'<a class="ghostbtn" href="/sealed/#set-{html.escape(set_id.lower(), quote=True)}">Sealed from this set</a>' if _BY_SET.get(set_id) else ''


# What's inside, shown on set pages when a product has no contents filled in yet.
# Taken from retailer listings (ToyWiz, Noble Knight: 24 packs per box, 10 cards per pack). PLACEHOLDER for David to confirm.
KIND_ABOUT = {
    'booster_box': '24 booster packs of 10 cards.',
    'booster_pack': '10 random cards from the set.',
    'theme': 'A ready-to-play preconstructed deck.',
    'starter': 'Ready-to-play starter decks, with cards marked by red dots that are only found in starters.',
    'tin': 'A collector tin with exclusive cards.',
    'tournament_pack': 'Booster packs made for draft and sealed events.',
}


def for_set(set_id):
    """Sealed products for one set, boxes first."""
    ps = [p for p in load() if p['set'] == set_id]
    return sorted(ps, key=lambda p: KIND_ORDER.index(p['kind']) if p['kind'] in KIND_ORDER else 99)


def set_block(set_id, set_name):
    """'Sealed products' section for a set page: art, what's inside, price, listed now. '' if none."""
    ps = for_set(set_id)
    if not ps:
        return ''
    items = ''
    for p in ps:
        sp = span(p)
        about = p.get('contents') or KIND_ABOUT.get(p['kind'], '')
        price = f'<b class="sbpx">{e(span_text(sp))}</b>' if sp else '<span class="sbpx none">No sales yet</span>'
        live = f'<span class="sblive">{p["live_n"]} listed now</span>' if p.get('live_n') else ''
        rel = f'<span>Released {e(p["released"])}</span>' if p.get('released') else ''
        msrp = f'<span>MSRP {e(B.money(p["msrp"]))}</span>' if p.get('msrp') else ''
        items += (f'<a class="sbitem" href="/sealed/{e(p["slug"])}/" data-jt="set-sealed" data-jt-to="{e(p["slug"])}">'
                  f'<span class="sbart">{pic(p, "simg")}</span>'
                  f'<span class="sbtxt"><span class="sbkind">{ICON.get(p["kind"], "📦")} {e(KIND.get(p["kind"], "Sealed"))}</span>'
                  f'<b class="sbname">{e(short(p))}</b><span class="sbabout">{e(about)}</span>'
                  f'<span class="sbmeta">{rel}{msrp}</span><span class="sbprice">{price}{live}</span>'
                  f'<span class="sbgo">Prices, sales and listings →</span></span></a>')
    return (f'<section class="setsec" id="sealed"><div class="sechd"><h2>Sealed products</h2>'
            f'<a class="seclink" href="/sealed/#set-{e(set_id.lower())}">All sealed from {e(set_name)} →</a></div>'
            f'<div class="sblist">{items}</div></section>')


def setup(mod):
    global B
    B = mod


def e(x):
    return B.e(x)


def load():
    return json.load(open(DATA, encoding='utf-8'))['products'] if os.path.isfile(DATA) else []


def short(p):
    """'Booster box', 'Theme deck: Tidal Wave' (the name without the set in front)."""
    n = p['name']
    if p.get('art') and p['kind'] in ('booster_pack', 'blister_pack'):
        return f"{KIND[p['kind']]}: {p['art']} art"
    if p['kind'] in ('theme', 'starter') and ':' in n:
        return KIND[p['kind']] + ': ' + n.split(':', 1)[1].strip()
    if p['kind'] in ('booster_box', 'booster_pack', 'blister_box', 'blister_3pack', 'blister_pack'):
        return KIND[p['kind']]
    return n


def ebay(u, spot='sealed', key=''):
    return u + ('&' if '?' in u else '?') + B.epn(spot, key).lstrip('&') if u.startswith('https://') and 'ebay.com' in u else u


def span(p):
    """(low, high) across every edition, or None."""
    rs = p.get('ranges') or []
    return (min(r['low'] for r in rs), max(r['high'] for r in rs)) if rs else None


def span_text(lohi):
    lo, hi = lohi
    return B.money(lo) if round(lo) == round(hi) else f'{B.money(lo)}–{B.money(hi)}'


# David (Dec 2): you can never tell 1st Edition from Unlimited from the outside of sealed product; only opening it shows.
# Wording is a PLACEHOLDER for David.
EDITION_FACT = "Can't be told from the outside. 1st Edition or Unlimited only shows once it's opened."
EDITION_NOTE = ("Most sealed product doesn't show its edition on the outside. "
                "Editions here are what the seller's listing says.")
# David (Dec 5): booster product from sets 13-25 is 1st Edition only, sets 26-28 were only printed Unlimited,
# Tournament Pack 4 is 1st Edition only. Sets 1-12, theme/starter decks in 13-25, TP1-3 and tins keep the
# "can't tell" line (tin packs: David wants to confirm first). See docs/printings-reference.md.
BOOSTER_KINDS = {'booster_box', 'booster_pack', 'blister_pack'}


def edition_fact(p):
    """The Edition line for one sealed product, from the set's edition rules."""
    sid = str(p.get('set') or '')
    n = int(sid) if sid.isdigit() else None
    if n and 26 <= n <= 28:
        return 'Unlimited. This set was only printed in Unlimited.'
    if n and 13 <= n <= 25 and p.get('kind') in BOOSTER_KINDS:
        return "1st Edition. This set's booster packs were only printed in 1st Edition."
    if sid == 'TP4':
        return 'Tournament Pack 4 was only printed in 1st Edition.'
    return EDITION_FACT


def edition_note(p):
    fact = edition_fact(p)
    if fact == EDITION_FACT:
        return ("This product doesn't show its edition on the outside; 1st Edition or Unlimited is only known once it's opened. "
                "Editions here are what the seller's listing says.")
    return fact


def ed_word(ed):
    return ed or 'Edition not stated'


def pic(p, cls='', eager=False):
    if p.get('img'):
        src = re.sub(r's-l\d+\.', 's-l500.', p['img']) if 'ebayimg.com' in p['img'] else p['img']
        return (f'<img class="{cls}" src="{e(src)}" alt="{e(p["name"])} sealed, Naruto CCG (Bandai)" '
                f'loading="{"eager" if eager else "lazy"}" decoding="async">')
    return f'<span class="{cls} snoimg" aria-hidden="true"><b>{ICON.get(p["kind"], "📦")}</b><small>No photo yet</small></span>'


def tile(p):
    s = span(p)
    price = f'<span class="tn tpx">{e(span_text(s))}</span>' if s else '<span class="tn">No sales yet</span>'
    live = f'<span class="tn">{p["live_n"]} listed now</span>' if p.get('live_n') else ''
    return (f'<a class="tile stile" href="/sealed/{e(p["slug"])}/" data-kind="{e(p["kind"])}">{pic(p, "simg")}'
            f'<span class="tt">{e(short(p))}</span><span class="tn">{e(p["set_name"])}</span>{price}{live}</a>')


def set_number(sid):
    """Label shown before the set name on /sealed/: Set 1, Tournament Pack 1, Tin 1."""
    m = re.fullmatch(r'(TP|T)?(\d+)', sid)
    if not m:
        return sid
    return {'TP': 'Tournament Pack', 'T': 'Tin', None: 'Set'}[m.group(1)] + ' ' + m.group(2)


# Product-type landing pages (2026-12-01). Only types with enough products to stand on their own get a page; the rest
# are a filter on /sealed/ (?type=tin). PLACEHOLDER threshold and intro copy for David.
CATEGORY_MIN = 8
CATEGORY = {
    'booster_box': ('booster-boxes', 'Naruto CCG Booster Boxes',
                    'Sealed booster boxes from the main sets of the original Bandai Naruto CCG, in release order. '
                    'A booster box is the display box of packs that stores received from Bandai.'),
    'booster_pack': ('booster-packs', 'Naruto CCG Booster Packs',
                     'Loose sealed booster packs from the original Bandai Naruto CCG. Most sets were printed with more than one '
                     'pack art, and each documented art is listed on its own so you can collect and price them separately.'),
    'blister_pack': ('blister-packs', 'Naruto CCG Blister Packs',
                     'Single booster packs sold in a retail blister (a plastic shell on a card backing). Like loose packs, '
                     'each documented pack art is its own entry.'),
    'theme': ('decks', 'Naruto CCG Theme & Starter Decks',
              'Ready-to-play preconstructed decks released alongside the main sets. Bandai called them starter decks on '
              'some boxes and theme decks on others. Where Jonin has the deck list, the product page shows every card inside.'),
    'tin': ('tins', 'Naruto CCG Collector Tins', 'Collector tins with packs and exclusive cards.'),
    'tournament_pack': ('tournament-packs', 'Naruto CCG Tournament Packs', 'Packs given out at official tournaments.'),
    'blister_box': ('blister-boxes', 'Naruto CCG Blister Boxes', 'Display boxes of blister packs, as shipped to stores.'),
}
SOLD_SORT_MIN = 10      # verified-sale sorts only once this many products have a sale (PLACEHOLDER)
SOLD_FILTER_MIN = 3     # "Has verified sales" filter only once this many products have a sale
SALE_TITLE_MIN = 20     # the index title says "price guide" only once this many products have a verified sale


def category_pages(ps):
    """{kind: (slug, h1, intro)} for types with a page of their own."""
    n = {}
    for p in ps:
        n[grp(p['kind'])] = n.get(grp(p['kind']), 0) + 1
    return {k: v for k, v in CATEGORY.items() if n.get(k, 0) >= CATEGORY_MIN}


_FAMS = None


def load_families():
    """Hidden set-level entries whose variants are on the site (sealed_export.families). Read once per build."""
    global _FAMS
    if _FAMS is None:
        _FAMS = json.load(open(DATA, encoding='utf-8')).get('families', []) if os.path.isfile(DATA) else []
    return _FAMS


def variant_label(p):
    """What sets one entry apart inside its family: 'Gold Naruto art', 'Sasuke', 'A-1'."""
    if p.get('art'):
        return p['art'] + (' art' if p['kind'] in ('booster_pack', 'blister_pack', 'blister_3pack') else '')
    if ':' in p['name']:
        return p['name'].split(':', 1)[1].strip()
    fam = (p.get('family') or '').rstrip('s')
    if fam and p['name'].lower().startswith(fam.lower()):
        rest = p['name'][len(fam):].strip(' :')
        if rest:
            return rest
    return short(p)


def last_sale(p):
    s = p.get('stats')
    return s['last'] if s else None


def market_line(p):
    """Secondary line on a tile: verified sale first, then live listings. Never an asking price as a value."""
    bits = []
    ls = last_sale(p)
    if ls:
        bits.append(f'<span class="sxv" title="Last verified sale">Sold {B.money(ls[0])}</span>')
    if p.get('live_n'):
        bits.append(f'<span class="sxl">{p["live_n"]} listed now</span>')
    if not ls:
        bits.append('<span class="sxnone">Market value not yet established</span>')
    return f'<p class="sxm">{"".join(bits)}</p>'


def sx_pic(p, eager=False):
    if p.get('img'):
        src = re.sub(r's-l\d+\.', 's-l500.', p['img']) if 'ebayimg.com' in p['img'] else p['img']
        alt = f'{p["name"]} sealed, Naruto CCG (Bandai)'
        note = ('<i class="sxlst" title="Photo from a listing matched to this product; no photo has been picked yet">Listing photo</i>'
                if p.get('photo') == 'listing' else '')
        pri = ' fetchpriority="high"' if eager else ''
        return (f'<img src="{e(src)}" alt="{e(alt)}" width="300" height="300" loading="{"eager" if eager else "lazy"}"{pri} decoding="async">'
                f'{note}')
    return '<span class="sxno"><b aria-hidden="true">📷</b><small>Photo needed</small></span>'


def search_text(p, s):
    words = [p['name'], p.get('set_name', ''), KIND.get(p['kind'], ''), KIND_PLURAL.get(p['kind'], ''), p.get('art', ''),
             p.get('family', ''), set_number(p['set']), p.get('year', ''), p.get('contents', '')]
    if s:
        words += [s.get('code', ''), ('series ' + s['id']) if s.get('kind') == 'Main' else '']
    return ' '.join(w for w in words if w).lower()


def sx_tile(p, sets_by_id, i, in_family=False, eager=False):
    s = sets_by_id.get(p['set'])
    ls = last_sale(p)
    data = {'id': p['id'], 'kind': grp(p['kind']), 'set': p['set'], 'year': p.get('year', ''), 'i': str(i),
            'live': str(p.get('live_n') or 0), 'photo': '1' if p.get('img') and p.get('photo') != 'listing' else '0',
            'sold': f'{ls[0]:.2f}' if ls else '', 'soldat': ls[1] if ls else '', 'q': search_text(p, s),
            'name': ((p.get('family') or '') + ' ' + p['name']).strip().lower()}
    attrs = ' '.join(f'data-{k}="{e(v)}"' for k, v in data.items())
    title = variant_label(p) if in_family else short(p)
    setline = p['set_name'] + (' · ' + p['year'] if p.get('year') else '')
    return (f'<article class="sxt" {attrs}><a class="sxa" href="/sealed/{e(p["slug"])}/" data-label="{e(p["name"])}">'
            f'<span class="sxim">{sx_pic(p, eager)}</span>'
            f'<span class="sxk">{e(KIND.get(p["kind"], "Sealed"))}</span><b class="sxn">{e(title)}</b><span class="sxs">{e(setline)}</span></a>'
            f'{market_line(p)}<div class="sxact" data-p="{e(p["id"])}"></div></article>')


def fam_line(f):
    """Any-version market line for a family: sales and listings whose title doesn't say which art or deck."""
    if not f:
        return ''
    bits = []
    st = f.get('stats')
    if st:
        bits.append(f'last verified sale {B.money(st["last"][0])} ({e(B.sale_date(st["last"][1]))})')
    if f.get('live_n'):
        bits.append(f'{f["live_n"]} listed')
    if not bits:
        return ''
    return ('<span class="sxfm" title="Sales and listings whose title doesn\'t say which version">'
            f'Version not stated: {", ".join(bits)}</span>')


def units(items, fams, sets_by_id, counter, eager_n=0):
    """Tiles for a list of products, with the art / deck variants of one family kept together (2+ on the site).
    Presentation only: every variant keeps its own tile, page, sales and collection entry."""
    out, seen, by_parent = [], set(), {}
    for p in items:
        if p.get('parent'):
            by_parent.setdefault(p['parent'], []).append(p)
    for p in items:
        if p['id'] in seen:
            continue
        kids = by_parent.get(p.get('parent') or '', [])
        if p.get('parent') and len(kids) >= 2:
            fam = fams.get(p['parent'])
            name = fam['name'] if fam else (p.get('family') or short(p))
            word = 'arts' if p['kind'] in ('booster_pack', 'blister_pack', 'blister_3pack') else 'versions'
            tiles = ''
            for k in kids:
                seen.add(k['id'])
                counter[0] += 1
                tiles += sx_tile(k, sets_by_id, counter[0], True, counter[0] <= eager_n)
            out.append(f'<div class="sxfam" data-fam="{e(p["parent"])}" data-n="{len(kids)}" role="group" aria-label="{e(name)}, {len(kids)} {word}">'
                       f'<div class="sxfh"><b>{e(name)}</b><span class="sxfc">{len(kids)} {word}</span>{fam_line(fam)}</div>'
                       f'<div class="sxfk">{tiles}</div></div>')
        else:
            seen.add(p['id'])
            counter[0] += 1
            out.append(sx_tile(p, sets_by_id, counter[0], False, counter[0] <= eager_n))
    return ''.join(out)


def kind_sort(p):
    return KIND_ORDER.index(p['kind']) if p['kind'] in KIND_ORDER else 99


def group_by_set(ps):
    groups, order = {}, []
    for p in ps:
        if p['set'] not in groups:
            groups[p['set']] = []
            order.append(p['set'])
        groups[p['set']].append(p)
    return groups, order


def set_head(sid, sets_by_id, fallback):
    s = sets_by_id.get(sid)
    num = f'<span class="snum">{e(set_number(sid))}</span>'
    rel = f'<span class="sxrel">{e(s["rel"])}</span>' if s and s.get('rel') else ''
    if s:
        return f'<h3><a href="/set/{e(B.set_slug(s))}/">{num}{B.sym_img(s)}<b class="sname">{e(s["name"])}</b></a>{rel}</h3>'
    return f'<h3>{num}<b class="sname">{e(fallback)}</b></h3>'


def catalog_html(ps, fams, sets_by_id, eager_n=6):
    """Every product, grouped by set in release order: the crawlable default that the filters rearrange."""
    groups, order = group_by_set(ps)
    counter, out = [0], ''
    for sid in order:
        items = sorted(groups[sid], key=kind_sort)
        n = len(items)
        out += (f'<section class="sxgrp" id="set-{e(sid.lower())}" data-set="{e(sid)}">{set_head(sid, sets_by_id, items[0]["set_name"])}'
                f'<p class="sxgn">{n} product{"s" if n != 1 else ""}</p>'
                f'<div class="sxgrid">{units(items, fams, sets_by_id, counter, eager_n)}</div></section>')
    return out


def set_short(sid):
    return set_number(sid).replace('Tournament Pack ', 'TP').replace('Set ', '').replace('Tin ', 'Tin ')


def archive_nav(ps, sets_by_id):
    """'Explore the Sealed Product Archive': every release with sealed products, by year (jump links into the catalog)."""
    groups, order = group_by_set(ps)
    years = {}
    for sid in order:
        years.setdefault(groups[sid][0].get('year') or '', []).append(sid)
    years = dict(sorted(years.items(), key=lambda kv: kv[0] or '9999'))   # release dates not confirmed yet go last
    rows = ''
    for y, sids in years.items():
        chips = ''.join(f'<a class="sxj" href="#set-{e(sid.lower())}" data-jump="{e(sid)}"><b>{e(set_short(sid))}</b>'
                        f'<span>{e((sets_by_id.get(sid) or {}).get("name") or groups[sid][0]["set_name"])}</span></a>' for sid in sids)
        rows += f'<li><span class="sxy"{"" if y else " title=\"Release date not confirmed yet\""}>{e(y or "Undated")}</span><div class="sxjs">{chips}</div></li>'
    return (f'<details class="sxarch"><summary><h3>Explore the Sealed Product Archive</h3>'
            f'<span class="mt">Every release with documented sealed product, by year</span></summary><ol>{rows}</ol></details>')


def toolbar(ps, sets_by_id, kinds, scope=''):
    """Search, filters, sort, group and view. Options are only offered when they can match something."""
    groups, order = group_by_set(ps)
    years = sorted({p.get('year') for p in ps if p.get('year')})
    sold_n = sum(1 for p in ps if last_sale(p))
    live_n = sum(1 for p in ps if p.get('live_n'))
    nophoto = sum(1 for p in ps if not p.get('img') or p.get('photo') == 'listing')

    def opt(v, t):
        return f'<option value="{e(v)}">{e(t)}</option>'

    type_sel = ('' if scope or len(kinds) < 2 else
                '<label class="sxf" hidden><span>Product type</span><select name="type"><option value="">All types</option>'
                + ''.join(opt(k, gplural(k)) for k in kinds) + '</select></label>')
    set_sel = ('<label class="sxf"><span>Set or series</span><select name="set"><option value="">All sets</option>'
               + ''.join(opt(sid, f'{set_number(sid)}: {(sets_by_id.get(sid) or {}).get("name") or groups[sid][0]["set_name"]}') for sid in order)
               + '</select></label>')
    year_sel = ('<label class="sxf"><span>Release year</span><select name="year"><option value="">Any year</option>'
                + ''.join(opt(y, y) for y in years) + '</select></label>') if len(years) > 1 else ''
    photo_sel = ('<label class="sxf"><span>Photos</span><select name="photo"><option value="">Any</option>'
                 '<option value="has">Has a product photo</option><option value="needs">Needs a photo</option></select></label>') if nophoto else ''
    mine_sel = ('<label class="sxf sxonly-in" hidden><span>My collection</span><select name="mine"><option value="">Everything</option>'
                '<option value="have">Owned</option><option value="missing">Missing from my collection</option>'
                '<option value="want">Wishlist</option></select></label>')
    checks = ''
    if live_n:
        checks += f'<label class="sxc"><input type="checkbox" name="live" value="1"> Listed for sale now <small>({live_n})</small></label>'
    if sold_n >= SOLD_FILTER_MIN:
        checks += f'<label class="sxc"><input type="checkbox" name="sold" value="1"> Has verified sales <small>({sold_n})</small></label>'
    sorts = [('', 'Oldest first'), ('new', 'Newest first'), ('az', 'Name A–Z'), ('za', 'Name Z–A')]
    if live_n:
        sorts.append(('live', 'Most listings now'))
    if sold_n >= SOLD_SORT_MIN:
        sorts += [('hi', 'Highest verified sale'), ('lo', 'Lowest verified sale'), ('recent', 'Recently sold')]
    sort_sel = ('<label class="sxf"><span>Sort</span><select name="sort">' + ''.join(opt(v, t) for v, t in sorts)
                + '<option value="owned" disabled hidden>Owned first</option></select></label>')
    grp = [('', 'By set or series')] + ([] if scope else [('type', 'By product type')]) + [('none', 'All products, ungrouped')]
    group_sel = '<label class="sxf"><span>Group</span><select name="group">' + ''.join(opt(v, t) for v, t in grp) + '</select></label>'
    return (f'<form class="sxbar" role="search" aria-label="Search and filter sealed products" data-scope="{e(scope)}">'
            '<div class="sxtop"><label class="sxq"><span class="vh">Search sealed products</span><input type="search" name="q" '
            'placeholder="Search name, set, series, art, character…" autocomplete="off" enterkeyhint="search"></label>'
            '<button type="button" class="sxmore" aria-expanded="false" aria-controls="sxfilters">More filters<b class="sxfn" hidden></b></button>'
            '<div class="sxview" role="group" aria-label="View"><button type="button" data-view="grid" aria-pressed="true">'
            '<span aria-hidden="true">▦</span><span class="vh">Grid view</span></button>'
            '<button type="button" data-view="list" aria-pressed="false"><span aria-hidden="true">☰</span><span class="vh">List view</span></button></div></div>'
            f'<div class="sxfilters" id="sxfilters">{type_sel}{set_sel}{year_sel}{photo_sel}{mine_sel}{sort_sel}{group_sel}'
            f'<div class="sxchecks">{checks}</div></div></form>'
            '<div class="sxstatus"><p class="sxcount" aria-live="polite" role="status"></p><div class="sxchips"></div></div>')


def picker_json(ps):
    """Product list for the contribution form (id, name), embedded once."""
    return ('<script type="application/json" id="sxprod">'
            + json.dumps([[p['id'], p['name']] for p in ps], ensure_ascii=False).replace('</', '<\\/') + '</script>')


def market_sales(ps, fams):
    """Every verified sealed sale, newest first: (date, price, edition, url, source, name, href, note, product)."""
    by_id = {p['id']: p for p in ps}
    sales = []
    for p in ps:
        for price, ed, d, u, src in p.get('recent') or []:
            sales.append((d, price, ed, u, src, p['name'], f'/sealed/{p["slug"]}/', '', p))
    for f in fams.values():
        kid = next((by_id[k] for k in f.get('kids', []) if k in by_id), None)
        for price, ed, d, u, src in f.get('recent') or []:
            sales.append((d, price, ed, u, src, f['name'], f'/sealed/{kid["slug"]}/' if kid else '', 'version not stated', kid))
    uniq, seen = [], set()
    for x in sorted(sales, key=lambda x: x[0], reverse=True):
        k = (x[0], x[1], x[3])
        if k not in seen:            # a sale shows once even if it rolls up to a listed parent
            seen.add(k)
            uniq.append(x)
    return uniq


def record_panel(uniq):
    """Hook (Dec 7 2026 page structure): the highest verified sealed sale as the page's one big fact."""
    if not uniq:
        return ''
    x = max(uniq, key=lambda x: x[1])
    p = x[8] or {}
    img = (f'<img src="{e(p["img"])}" alt="{e(x[5])}" width="480" height="360" decoding="async" fetchpriority="high">'
           if p.get('img') else '')
    tag = 'a' if x[6] else 'div'
    href = f' href="{e(x[6])}"' if x[6] else ''
    return (f'<{tag} class="sxrec"{href}>{img}<span class="sxrec-b"><span class="sxrec-t">'
            f'<span class="sxey acc">Highest verified sale</span><b class="sxrec-n">{e(x[5])}</b>'
            f'<span class="sxrec-m">Sold {e(B.sale_date(x[0]))} · {e(x[4] or "eBay")}</span></span>'
            f'<span class="sxrec-p">{B.money(x[1])}</span></span></{tag}>')


def market_block(ps, fams):
    """'The answer' (Dec 7 2026, David: keep them separate, recent sales first): every verified sale newest first, the
    highest one in the accent colour, then the priciest products listed for sale now (asking prices, labelled)."""
    uniq = market_sales(ps, fams)
    n_sales, n_items = len(uniq), len({x[5] for x in uniq})
    top_price = max((x[1] for x in uniq), default=None)

    def row(x):
        name = f'<a href="{e(x[6])}">{e(x[5])}</a>' if x[6] else e(x[5])
        bits = ' · '.join(b for b in (x[7], x[2] and f'{x[2]}', x[4] or 'eBay') if b)
        return (f'<li class="sxsr{" r1" if x[1] == top_price else ""}"><span class="sxsr-d">{e(B.sale_date(x[0]))}</span>'
                f'<span class="sxsr-n">{name}<small>{e(bits)}</small></span><b class="sxsr-p">{B.money(x[1])}</b></li>')
    sold = (f'<section class="sxsold" aria-labelledby="sxsold-h"><div class="sxsh"><h2 id="sxsold-h">Recent verified sales</h2>'
            f'<span class="mt">Completed sales only · {n_sales} across {n_items} product{"s" if n_items != 1 else ""}</span></div>'
            f'<ol class="sxsrl">{"".join(row(x) for x in uniq[:8])}</ol>'
            f'<p class="mt sxsmall">A sale counts only once a completed listing is checked; opened, resealed and multi-item lots are left out. {e(EDITION_NOTE)}</p></section>') if uniq else ''
    live = [p for p in ps if p.get('live_n')]
    live_total = sum(p['live_n'] for p in live) + sum(f.get('live_n') or 0 for f in fams.values())
    ask = lambda p: min((l.get('p') or 0) for l in p['live']) if p.get('live') else 0
    top_live = sorted([p for p in live if p.get('live')], key=lambda p: -ask(p))[:LISTED_TILES]

    def ltile(p):
        n = p['live_n']
        return (f'<li><a class="sxlt" href="/sealed/{e(p["slug"])}/">{sx_pic(p)}<span class="sxey">Listed from</span>'
                f'<b class="sxlt-p">{B.money(ask(p))}</b><span class="sxlt-n">{e(p["name"])}</span>'
                f'<span class="sxlt-m">{n} listing{"s" if n != 1 else ""}</span></a></li>')
    listed = (f'<section class="sxlisted" aria-labelledby="sxlisted-h"><div class="sxsh"><h2 id="sxlisted-h">Listed for sale now</h2>'
              f'<a class="sxall" href="/sealed/?live=1#catalog">All {len(live)} listed products</a></div>{B.AD_P}'
              f'<ol class="sxltg">{"".join(ltile(p) for p in top_live)}</ol>'
              f'<p class="mt sxsmall">{live_total} live eBay listings, matched to each product about every hour. Asking prices are not '
              'sale prices, so they never count toward a value.</p></section>') if top_live else ''
    if not (sold or listed):
        return ''
    return f'<div class="sxmarket" id="market">{sold}{listed}</div>'


def mine_block():
    """Filled in by sealed-catalog.js for signed-in members only (read with their own session; never in the cached HTML)."""
    return ('<section class="sxmine" id="smine" hidden aria-labelledby="smine-h"><div class="sxsh"><h2 id="smine-h">Your Sealed Collection</h2></div>'
            '<div class="sxmbody"></div></section>')


def help_block(ps):
    need = [p for p in ps if not p.get('img') or p.get('photo') == 'listing']
    lst = ''
    if need:
        lst = (f'<details class="sxneed"><summary>{len(need)} products still need a product photo</summary><ul>'
               + ''.join(f'<li><a href="/sealed/{e(p["slug"])}/">{e(p["name"])}</a></li>' for p in need) + '</ul></details>')
    return ('<section class="sxhelp" id="contribute" aria-labelledby="sxhelp-h"><h2 id="sxhelp-h">Help Preserve Naruto CCG History</h2>'
            '<p class="lede">Own a sealed product that we\'re missing a photograph of? Help build the most complete archive of original Naruto CCG sealed products.</p>'
            '<p class="mt">Send front and back photos, an undocumented pack art, edition details, a correction, a release we\'re missing, '
            'or proof of a sale. Every contribution is checked by hand before anything changes on the site.</p>'
            '<p class="btns"><button type="button" class="sxbtn" data-scontrib>Contribute to the archive</button>'
            '<a class="ghostbtn" href="/sealed/?photo=needs#catalog" data-needphoto>Show products that need a photo</a></p>'
            f'{lst}</section>')


def resources_block(cats, current=''):
    links = [f'<a href="/sealed/{e(cats[k][0])}/">{e(gplural(k))}</a>' for k in GROUP_ORDER if k in cats and k != current]
    if current:
        links.insert(0, '<a href="/sealed/">All sealed products</a>')
    links += ['<a href="/sets/">Every Naruto CCG set</a>', '<a href="/price-guide/">Card price guide</a>',
              '<a href="/articles/">Collector articles</a>',
              '<a href="/sell/" data-jt="sell-click" data-jt-from="sealed-index">Sell your sealed product</a>']
    return f'<section class="others sxreslinks"><h2>Collector resources</h2><p class="sxlinks">{"".join(links)}</p></section>'


def category_nav(ps, cats, active=''):
    """'Browse by Product Type': one tile per type, with a hand-picked photo of a product of that type."""
    tiles = ''
    for k in GROUP_ORDER:
        items = [p for p in ps if grp(p['kind']) == k]
        if not items:
            continue
        rep = next((p for p in items if p.get('img') and p.get('photo') == 'picked'), None)
        # alt = the product shown: the page check needs a real alt on img.jonin.cards photos (sync #463 failed on alt="")
        img = (f'<img src="{e(rep["img"])}" alt="{e(rep["name"])}" width="96" height="96" decoding="async">' if rep
               else '<span class="sxno sm" aria-hidden="true"><b>📷</b></span>')
        href = f'/sealed/{cats[k][0]}/' if k in cats else f'/sealed/?type={k}#catalog'
        cur = ' aria-current="page"' if k == active else ''
        tiles += (f'<a class="sxcat" href="{e(href)}" data-kind="{e(k)}"{cur}><span class="sxci">{img}</span>'
                  f'<span class="sxct"><b>{e(gplural(k))}</b><span>{len(items)} product{"s" if len(items) != 1 else ""}</span></span></a>')
    return f'<nav class="sxcats" aria-labelledby="sxcats-h"><h2 id="sxcats-h" class="vh">Browse by product type</h2><div class="sxcatrow">{tiles}</div></nav>'


def head_stats(ps):
    sets = {p['set'] for p in ps}
    kinds = {grp(p['kind']) for p in ps}
    variants = sum(1 for p in ps if p.get('parent'))
    cells = [(f'{len(ps)}', 'sealed products'), (f'{len(kinds)}', 'product types'), (f'{len(sets)}', 'sets & series'),
             ('2006–2013', 'original release era')]
    if variants:
        cells.append((f'{variants}', 'art & deck variants'))
    return '<dl class="sxstats">' + ''.join(f'<div><dt>{t}</dt><dd>{v}</dd></div>' for v, t in cells) + '</dl>'


def head_meta(ps):
    """The index stats as one quiet line under the lede (Dec 7 2026 page structure)."""
    sets = {p['set'] for p in ps}
    kinds = {grp(p['kind']) for p in ps}
    variants = sum(1 for p in ps if p.get('parent'))
    bits = [f'{len(ps)} products', f'{len(kinds)} product types', f'{len(sets)} sets and series']
    if variants:
        bits.append(f'{variants} art and deck variants')
    return ' · '.join(bits)


def item_list_ld(ps, name):
    return {'@type': 'ItemList', 'name': name, 'numberOfItems': len(ps),
            'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'url': f'{B.SITE}/sealed/{p["slug"]}/', 'name': p['name']}
                                for i, p in enumerate(ps)]}


def catalog_scripts():
    return (f'<script src="/sealed-catalog.js?v={B.file_version("sealed-catalog.js")}" defer></script>\n'
            f'<script src="/sealed-contrib.js?v={B.file_version("sealed-contrib.js")}" defer></script>\n')


def index_page(ps, sets_by_id):
    url = f'{B.SITE}/sealed/'
    fams = {f['id']: f for f in load_families()}
    cats = category_pages(ps)
    priced = [p for p in ps if p.get('ranges')]
    if len(priced) >= SALE_TITLE_MIN:
        title = 'Naruto CCG Sealed Products, Booster Boxes & Price Guide | Jonin'
    else:   # not enough verified sales to call it a price guide yet
        title = 'Naruto CCG Sealed Products: Booster Boxes, Packs, Decks & Tins | Jonin'
    # content pass (Dec 1): no "historical market data from 2006–2013"; Jonin's sealed sales are recent ones only
    desc = (f'All {len(ps)} original Bandai Naruto CCG sealed products (2006–2013): booster boxes, packs, decks, tins '
            f'and packaging variants, with live listings{" and recorded sales" if priced else ""}.')
    kinds = [k for k in GROUP_ORDER if any(grp(p['kind']) == k for p in ps)]
    body = (
        '<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › Sealed</nav>\n'
        '<div class="sxpage" data-sx="index">\n'
        # Dec 7 2026 page structure (David picked the mockup): 1 hook (title, one line, stats as one quiet line, the
        # highest verified sale), 2 the answer (recent sales, then listed now), 3 browse (type tiles are the navigation,
        # search + set, the rest behind More filters), 4 reference (contribute, resources, sign-up) at the bottom.
        f'<div class="sxhead"><div class="sxhead-t"><p class="sxey">Sealed products · 2006–2013</p><h1>Naruto CCG Sealed Products</h1>'
        '<p class="lede">Every booster box, pack, deck and tin from the original Bandai game, with real sold prices where they exist.</p>'
        f'<p class="sxmeta">{head_meta(ps)}</p></div>{record_panel(market_sales(ps, fams))}</div>\n'
        f'{market_block(ps, fams)}\n{mine_block()}\n{checklist_link()}\n'
        '<section class="sxcatalog" id="catalog" aria-labelledby="sxcat-h"><div class="sxsh"><h2 id="sxcat-h">Browse all sealed products</h2></div>\n'
        f'{category_nav(ps, cats)}\n'
        f'{toolbar(ps, sets_by_id, kinds)}\n{archive_nav(ps, sets_by_id)}\n'
        f'<div class="sxresults" id="sxres">{catalog_html(ps, fams, sets_by_id)}</div>\n'
        '<div class="sxempty" hidden><p><b>No sealed products match these filters.</b> Try fewer filters, or search for a set name.</p>'
        '<button type="button" class="ghostbtn" data-reset>Reset all filters</button></div>\n</section>\n'
        f'{help_block(ps)}\n'
        '<div class="sxjoin sxguest" hidden><b>Track your sealed collection</b><p>Mark what you own and want, and see how complete your sealed '
        'collection is. Free with an account.</p><a class="sxjbtn" href="/#signup" data-jt="signup-click" data-jt-from="sealed-index">Make a free account</a> '
        '<a href="/#signin" data-jt="signup-click" data-jt-from="sealed-index">Sign in</a></div>\n'
        f'{resources_block(cats)}\n</div>\n{picker_json(ps)}\n')
    img = next((p['img'] for p in ps if p['kind'] == 'booster_box' and p.get('photo') == 'picked'), B.SITE + '/og.png')
    ld = B.ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'CollectionPage', 'name': 'Naruto CCG Sealed Products', 'description': desc, 'url': url,
         'mainEntity': item_list_ld(ps, 'Naruto CCG sealed products')},
        B.crumbs(('Naruto CCG cards', B.SITE + '/'), ('Sealed', url))]})
    return (B.HEAD.format(title=e(title), desc=e(desc), url=url, img=e(img), tw='summary_large_image', ld=ld)
            + body + catalog_scripts() + B.FOOT)


def category_page(kind, ps_all, sets_by_id, cats):
    slug, h1, intro = cats[kind]
    ps = [p for p in ps_all if grp(p['kind']) == kind]
    url = f'{B.SITE}/sealed/{slug}/'
    fams = {f['id']: f for f in load_families() if grp(f['kind']) == kind}
    sets = {p['set'] for p in ps}
    years = sorted({p['year'] for p in ps if p.get('year')})
    photos = sum(1 for p in ps if p.get('img') and p.get('photo') == 'picked')
    live = sum(p.get('live_n') or 0 for p in ps)
    variants = sum(1 for p in ps if p.get('parent'))
    span_y = f'{years[0]}–{years[-1]}' if len(years) > 1 else (years[0] if years else '')
    plural = gplural(kind).lower()
    one = GROUP_ONE.get(kind) or KIND[kind].lower()
    title = f'{h1}: Every Sealed Release{" (" + span_y + ")" if span_y else ""} | Jonin'
    desc = (f'All {len(ps)} documented sealed {plural} from the original Bandai Naruto CCG'
            + (f' ({span_y})' if span_y else '') + ', in release order: photos, pack arts, what\'s listed now and verified sales.')
    facts = [(str(len(ps)), f'{plural} documented'), (str(len(sets)), 'sets covered')]
    if span_y:
        facts.append((span_y, 'released'))
    if variants:
        facts.append((str(variants), 'art or deck variants'))
    facts.append((f'{photos} of {len(ps)}', 'with a product photo'))
    if live:
        facts.append((str(live), 'listed for sale now'))
    stats = '<dl class="sxstats">' + ''.join(f'<div><dt>{e(t)}</dt><dd>{e(v)}</dd></div>' for v, t in facts) + '</dl>'
    body = (
        f'<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/sealed/">Sealed</a> › {e(gplural(kind))}</nav>\n'
        f'<div class="sxpage" data-sx="category" data-kind="{e(kind)}">\n'
        f'<div class="sxhead"><div><h1>{e(h1)}</h1><p class="lede">{e(intro)}</p></div>{stats}</div>\n'
        f'{category_nav(ps_all, cats, active=kind)}\n{mine_block()}\n{checklist_link(kind) if kind in dict(CK_KINDS) else ""}\n'
        f'<section class="sxcatalog" id="catalog" aria-labelledby="sxcat-h"><div class="sxsh"><h2 id="sxcat-h">Every sealed {e(one)}, in release order</h2>'
        f'<p class="mt sxguest" hidden><a href="/#signin" data-jt="signup-click" data-jt-from="sealed-{e(slug)}">Sign in</a> to mark what you own and want.</p></div>\n'
        f'{toolbar(ps, sets_by_id, [kind], scope=kind)}\n'
        f'<div class="sxresults" id="sxres">{catalog_html(ps, fams, sets_by_id)}</div>\n'
        '<div class="sxempty" hidden><p><b>Nothing matches these filters.</b></p><button type="button" class="ghostbtn" data-reset>Reset all filters</button></div>\n'
        '</section>\n'
        f'{market_block(ps, fams)}\n{help_block(ps)}\n{resources_block(cats, current=kind)}\n</div>\n{picker_json(ps)}\n')
    img = next((p['img'] for p in ps if p.get('photo') == 'picked'), B.SITE + '/og.png')
    ld = B.ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'CollectionPage', 'name': h1, 'description': desc, 'url': url, 'mainEntity': item_list_ld(ps, h1)},
        B.crumbs(('Naruto CCG cards', B.SITE + '/'), ('Sealed', B.SITE + '/sealed/'), (gplural(kind), url))]})
    return (B.HEAD.format(title=e(title), desc=e(desc), url=url, img=e(img), tw='summary_large_image', ld=ld)
            + body + catalog_scripts() + B.FOOT)


def live_block(p):
    q = 'https://www.ebay.com/sch/i.html?_nkw=' + B.quote('naruto ccg ' + p['name'] + ' sealed') + B.epn('sealed-search', p['slug'])
    ll = p.get('live') or []
    if not ll:
        return ('<section class="fs empty"><h2>For sale now</h2>' + B.AD_P + '<p class="none">Nothing listed right now. '
                f'<a href="{e(q)}" target="_blank" rel="sponsored noopener" data-jt="ebay-click" data-jt-kind="sealed-search">Search eBay →</a></p></section>')
    rows = ''
    for x in ll:
        small = re.sub(r's-l\d+\.', 's-l225.', x.get('img') or '')
        img = (f'<img src="{e(small)}" alt="{e(p["name"])} sealed, {e(ed_word(x.get("ed")) or "listed")} on eBay" loading="lazy" width="56" height="56">'
               if small else '<i></i>')
        kind = 'Auction' + (f' · {x["b"]} bid{"s" if x["b"] != 1 else ""}' if x.get('b') is not None else '') if x.get('k') == 'AUCTION' else 'Buy It Now' + (' · Offers OK' if x.get('bo') else '')
        rows += (f'<a class="fsr" href="{e(ebay(x["u"], 'sealed-forsale', p['slug']))}" target="_blank" rel="sponsored noopener" data-jt="ebay-click" data-jt-kind="sealed-for-sale">{img}'
                 f'<span class="fsm"><span class="fst">{e(x["t"])}</span><small>{e(ed_word(x.get("ed")))}<span class="fsk">{e(kind)}</span></small></span>'
                 f'<b>{B.money(x["p"])}</b></a>')
    n = p.get('live_n') or len(ll)
    return (f'<section class="fs"><h2>For sale now <span class="fsn">{n} on eBay · from <b>{B.money(p.get("live_from") or min(x["p"] for x in ll))}</b></span></h2>' + B.AD_P +
            f'<div class="fsl0">{rows}</div><p class="none">Most expensive first · updates about every hour. '
            f'<a href="{e(q)}" target="_blank" rel="sponsored noopener">See all on eBay →</a></p></section>')


def price_block(p):
    rs = p.get('ranges') or []
    if rs:
        rows = ''.join(f'<tr><td>{e(ed_word(r["ed"]))}<small>{r["n"]} sale{"s" if r["n"] != 1 else ""}'
                       f'{" · last " + e(B.sale_date(r["last"])) if r.get("last") else ""}</small></td><td>{e(span_text((r["low"], r["high"])))}</td></tr>'
                       for r in rs)
        top = f'<table>{rows}</table>'
    else:
        top = '<p class="none">No sales recorded yet. Prices show here once a sale is checked.</p>'
    recent = ''
    for price, ed, d, u, src in p.get('recent') or []:
        eb = u.startswith('https://') and 'ebay.com' in u
        tag = (f'a class="pvsr pvfr" href="{e(ebay(u, 'sealed-sold', p['slug']))}" target="_blank" rel="{"sponsored " if eb else ""}noopener"'
               if u.startswith('https://') else 'span class="pvsr pvfr"')
        recent += (f'<{tag}><span>{e(B.sale_date(d))}</span><span class="pvty">{e(ed_word(ed))}</span><b>{B.money(price)}</b>'
                   f'<span class="pvl">{"eBay ↗" if eb else ""}</span></{tag.split()[0]}>')
    recent = f'<div class="pxfree"><h3 class="pxfh">Recent sales</h3>{B.AD_P}<div class="pvsl">{recent}</div></div>' if recent else ''
    return (f'<section class="px" id="prices"><h2>Price range<span>sealed, by edition</span></h2>{top}{recent}'
            '<p class="mt pgl">Each range comes from sold listings in the last 6 months (or the 3 newest if there are none), checked by hand. Opened, resealed and multi-item lots are left out.</p>'
            f'<p class="mt pgl">{e(edition_note(p))}</p>'
            '<p class="mt pgl sellnote"><a href="/sell/" data-jt="sell-click" data-jt-from="sealed-page">Have this sealed? Sell to Jonin or a trusted buyer →</a></p></section>')


WHAT = {'booster_box': 'A sealed display box of booster packs from {set}.',
        'booster_pack': 'One sealed booster pack of random cards from {set}.',
        'blister_pack': 'One booster pack from {set}, sold in a retail blister (a plastic shell on a card backing).',
        'blister_3pack': 'Three booster packs from {set} in one retail blister.',
        'blister_box': 'A display box of {set} blister packs, as shipped to stores.',
        'theme': 'A ready-to-play theme deck built around cards from {set}.',
        'starter': 'A ready-to-play starter deck from {set}.',
        'tin': 'A collector tin with packs and exclusive promo cards.',
        'tournament_pack': 'A pack given out at official tournaments.'}   # PLACEHOLDER copy for David


def stats_block(p):
    """Headline sale numbers (approved sales only, every edition)."""
    s = p.get('stats')
    if not s:
        return ''
    cells = [('Sales recorded', str(s['n'])), ('Average sold', B.money(s['avg'])),
             ('Last sold', B.money(s['last'][0]) + (f'<small>{e(B.sale_date(s["last"][1]))}</small>' if s['last'][1] else '')),
             ('Highest', B.money(s['high'])), ('Lowest', B.money(s['low']))]
    return ('<section class="sstats" aria-label="Sale numbers">'
            + ''.join(f'<div><span>{k}</span><b>{v}</b></div>' for k, v in cells) + '</section>')


def chart_block(p):
    h = p.get('hist') or []
    if len(h) < 2:
        return ''
    return B.price_chart([[d, pr] for d, pr, _ in h], f'Price history of {p["name"]} (sealed)', 'every edition')


# Archived videos shown on a sealed product page (David, 2026-12-06). The file lives in public/video/ so the
# repo keeps the archive copy and the site plays it from there, even if the YouTube original goes away.
VIDEOS = {
    'p-target-3-pack-blister': {
        'src': '/video/target-chibi-pack-promo.mp4', 'poster': '/video/target-chibi-pack-promo.jpg',
        'title': 'Naruto Shippuden Chibi Pack Target Promotion',
        'credit': 'Bandai promotional video', 'yt': 'https://www.youtube.com/watch?v=emvu71J3fio',
        'about': "Bandai's ad for the Target-exclusive 3-pack blister with the chibi promo cards, and the special promotion that came with it.",
    },
}


def video_block(p):
    """Archived promo video for this product, if there is one."""
    v = VIDEOS.get(p['id'])
    if not v:
        return ''
    return (f'<section class="others svideo" id="video"><h2>Promo video<span>{e(v["credit"])}</span></h2>'
            f'<p class="mt">{e(v["about"])}</p>'
            f'<video controls preload="metadata" playsinline poster="{e(v["poster"])}" style="width:100%;max-width:720px;aspect-ratio:16/9;border-radius:10px;background:#000;display:block">'
            f'<source src="{e(v["src"])}" type="video/mp4"></video>'
            f'<p class="mt pgl">{e(v["title"])} · archived by Jonin · '
            f'<a href="{e(v["yt"])}" target="_blank" rel="noopener">Original on YouTube</a></p></section>')


def about_block(p, s, ps):
    """What the product is, where it fits, and links to its set and cards."""
    rows = []
    what = WHAT.get(p['kind'])
    if what:
        rows.append(('What it is', e(what.format(set=p.get('set_name') or 'this set'))))
    if p.get('art'):
        rows.append(('Pack art', e(p['art'])))
    if s and s.get('count'):
        rows.append(('Cards in the set', f'{s["count"]} in <a href="/set/{e(B.set_slug(s))}/">{e(s["name"])}</a>'))
    kin = [x for x in ps if x['set'] == p['set'] and x['kind'] == p['kind'] and x['id'] != p['id']]
    if kin and p['kind'] in ('booster_pack', 'blister_pack'):
        rows.append(('Other versions', ', '.join(f'<a href="/sealed/{e(x["slug"])}/">{e(short(x))}</a>' for x in kin[:6])))
    body = ''.join(f'<div><dt>{k}</dt><dd>{v}</dd></div>' for k, v in rows)
    links = (f'<p class="btns"><a class="ghostbtn" href="/set/{e(B.set_slug(s))}/">Every card in {e(s["name"])} →</a>'
             f'<a class="ghostbtn" href="/sealed/#set-{e(p["set"].lower())}">All {e(s["name"])} sealed →</a></p>') if s else ''
    return f'<section class="others sabout"><h2>About this product</h2><dl class="sfacts">{body}</dl>{links}</section>'


def section_title(sec):
    """'main' -> 'Main deck', 'sideboard red' -> 'Sideboard (red)'."""
    if sec == 'main':
        return 'Main deck'
    if sec.startswith('sideboard'):
        rest = sec[len('sideboard'):].strip()
        return 'Sideboard' + (f' ({rest})' if rest else '')
    return sec[:1].upper() + sec[1:]


def inside_block(p, ps):
    """What's inside a theme / starter deck: the card list from deck_cards (2026-11-30)."""
    d = p.get('inside')
    if not d or not d.get('secs'):
        return ''
    kids = [x for x in ps if x.get('parent') == p['id']]
    parts = []
    for sec, rows in d['secs']:
        items = []
        for cid, name, qty, num in rows:
            c = B.CARD_INDEX.get(cid) if cid else None
            label = (f'<a href="/card/{B.slug(c)}/">{e(c["name"])}</a> <small>{e(c["n"])}</small>' if c
                     else f'{e(name)}{" <small>" + e(num) + "</small>" if num else ""}')
            items.append(f'<li><b>{int(qty)}×</b> {label}</li>')
        n = sum(int(r[2]) for r in rows)
        parts.append(f'<div class="deckl"><h3>{e(section_title(sec))}<span>{n} card{"s" if n != 1 else ""}</span></h3><ul>{"".join(items)}</ul></div>')
    shared = (f'<p class="mt">Every version ({", ".join(e(short(x).split(": ", 1)[-1]) for x in kids)}) has this same main deck. '
              'Open a version for its sideboard.</p>') if d.get('shared') and kids else ''
    src = d.get('src') or []
    srcs = ', '.join((f'<a href="{e(x)}" target="_blank" rel="noopener">{e(x.split("//", 1)[-1].split("/", 1)[0])}</a>'
                      if x.startswith('http') else e(x)) for x in src)
    note = (f'<p class="mt pgl">Lists from {srcs}. Spot a mistake? <button class="linkbtn" type="button" data-fb>Tell us</button>.</p>'
            if srcs else '')
    return (f'<section class="others" id="inside"><h2>What\'s inside<span>card list</span></h2>{shared}'
            f'<div class="decklists">{"".join(parts)}</div>{note}</section>')


def fam_market(fam, word):
    """Sales and listings for the family that don't say which art / deck (set-level entry, hidden). '' if none."""
    if not fam or not (fam.get('recent') or fam.get('live_n')):
        return ''
    rows = ''
    for price, ed, d, u, src in fam.get('recent') or []:
        eb = u.startswith('https://') and 'ebay.com' in u
        rows += (f'<li><span>{e(B.sale_date(d))}</span><span>{e(ed_word(ed))}</span><b>{B.money(price)}</b>'
                 + (f'<a href="{e(ebay(u, "sealed-sold", fam["id"]))}" target="_blank" rel="sponsored noopener">eBay ↗</a>' if eb else '') + '</li>')
    sold = f'<h3>Verified sales</h3><ul class="sxfsales">{rows}</ul>' if rows else ''
    live = (f'<p class="mt">{fam["live_n"]} more listing{"s" if fam["live_n"] != 1 else ""} on eBay right now don\'t say which {word}.</p>'
            if fam.get('live_n') else '')
    return (f'<section class="others sxfammk"><h2>{e(fam["name"])}<span>any {word}</span></h2>'
            f'<p class="mt">Sales and listings whose title doesn\'t name the {word}. They count for the product family, '
            f'not for this {word}, so this page\'s own numbers stay exact.</p>{sold}{live}</section>')


def no_sale_desc(p, ps, yr=''):
    """Description for a sealed product with no recorded sales (content pass, Dec 1): built from the product's own
    facts (year or release date, how many arts or decks its family has, its deck list size, confirmed contents), so
    the 100+ no-sale pages stop sharing one sentence, and it no longer promises sold prices the page doesn't have.
    Optional facts are dropped from the end while it runs over 160 characters."""
    kind = KIND.get(p['kind'], 'product').lower()
    when = p.get('released') or yr
    head = f'Sealed {p["name"]}{" (" + when + ")" if when else ""}, original Bandai Naruto CCG.'
    extra = []
    sib = [x for x in ps if p.get('parent') and x.get('parent') == p['parent'] and x['kind'] == p['kind']]
    if len(sib) > 1 and p.get('set_name'):
        what = 'pack arts' if p['kind'] in ('booster_pack', 'blister_pack') else f'{kind}s'
        extra.append(f'One of {len(sib)} {what} for this set.')
    n = sum(int(c[2] or 0) for _, cs in (p.get('inside') or {}).get('secs', []) for c in cs)
    if n:
        extra.insert(0, f'Full {n}-card deck list.')
    elif p.get('confirmed') and p.get('contents'):
        extra.append(p['contents'][0].upper() + p['contents'][1:].rstrip('.') + '.')
    tail = 'No sales yet; see live listings.'
    while extra and len(' '.join([head] + extra + [tail])) > 160:
        extra.pop()
    return ' '.join([head] + extra + [tail])


def product_page(p, ps, sets_by_id):
    url = f'{B.SITE}/sealed/{p["slug"]}/'
    s = sets_by_id.get(p['set'])
    sp = span(p)
    yr = B.set_year(s) if s else ''
    # SEO plan 2.8: the title and description only promise a price when there are recorded sales.
    # Within ~70 characters (audit fixes, David Dec 1): "| Jonin" goes first, then the year, then "Price". PLACEHOLDER order.
    title = T.fit([(p["name"], None), (" Price" if sp else "", 3), (" – Sealed Naruto CCG", None), (" " + yr if yr else "", 2), (T.BRAND, 1)])
    desc = ((f'What a sealed {p["name"]} from the Bandai Naruto CCG is worth: {span_text(sp)} from real sold listings. '
             'Price by edition, recent sales and what is listed now.') if sp else
            no_sale_desc(p, ps, yr))
    facts = [('Product', KIND.get(p['kind'], p['kind']))]
    if s:
        facts.append(('Set', f'<a href="/set/{e(B.set_slug(s))}/">{e(s["name"])}</a>'))
    if p.get('released'):
        facts.append(('Released', e(p['released'])))
    if p.get('contents'):
        facts.append(('Contents', e(p['contents'])))
    if p.get('msrp') is not None:
        facts.append(('Original price', B.money(p['msrp'])))
    facts.append(('Edition', e(edition_fact(p))))
    facts_html = ''.join(f'<div><dt>{k}</dt><dd>{v}</dd></div>' for k, v in facts)
    note = '' if p.get('confirmed') else '<p class="mt snote">Product details are still being checked. Know what came in it? <button class="linkbtn" type="button" data-fb>Tell us</button>.</p>'
    val = (f'<a class="valline" href="#prices"><span>Sealed value</span><b>{e(span_text(sp))}</b><small>all editions · sales ↓</small></a>' if sp else '')
    kids = [x for x in ps if x.get('parent') == p['id']]
    up = next((x for x in ps if x['id'] == p.get('parent')), None)
    word = 'art' if p['kind'] in ('booster_pack', 'blister_pack') else 'deck'
    family = ''
    if kids:
        family = (f'<section class="others"><h2>{"Pack arts" if word == "art" else "Decks"}<span>each tracked on its own</span></h2>'
                  f'<p class="mt">The price above counts every sale of this {e(KIND.get(p["kind"], "item").lower())}, including listings that don\'t say which {word} it is. '
                  f'Each {word} also has its own page with only the sales that name it.</p>'
                  f'<div class="grid sgrid">{"".join(tile(x) for x in kids)}</div></section>')
    elif p.get('parent') and not up:
        # set-level entry is hidden (2026-12-01): still show the other arts / decks of the same family
        sib = [x for x in ps if x.get('parent') == p['parent'] and x['id'] != p['id']]
        fam = next((f for f in load_families() if f['id'] == p['parent']), None)
        fname = (fam or {}).get('name') or p.get('family') or ''
        if sib:
            family = (f'<section class="others"><h2>Other {word}s<span>{e(fname)}</span></h2>'
                      f'<p class="mt">Each {word} is tracked on its own: its own page, sales and collection entry.</p>'
                      f'<div class="grid sgrid">{"".join(tile(x) for x in sib)}</div></section>')
        family += fam_market(fam, word)
    elif up:
        sib = [x for x in ps if x.get('parent') == up['id'] and x['id'] != p['id']]
        family = (f'<section class="others"><h2>Other {word}s<span>{e(up["name"])}</span></h2>'
                  f'<p class="mt">This page only counts sales that name this {word}. <a href="/sealed/{e(up["slug"])}/">Every sale of the {e(KIND.get(up["kind"], "item").lower())}, any {word} →</a></p>'
                  + (f'<div class="grid sgrid">{"".join(tile(x) for x in sib)}</div>' if sib else '') + '</section>')
    fam_ids = {x['id'] for x in kids} | ({up['id']} | {x['id'] for x in ps if x.get('parent') == up['id']} if up else set())
    same = [x for x in ps if x['set'] == p['set'] and x['id'] != p['id'] and x['id'] not in fam_ids and not x.get('parent')]
    others = (f'<section class="others"><h2>More sealed from {e(p["set_name"])}</h2><div class="grid sgrid">{"".join(tile(x) for x in same)}</div></section>' if same else '')
    if p.get('photo') == 'listing':
        credit = '<p class="mt scred">Photo from a listing matched to this product. No product photo has been picked yet.</p>'
    elif p.get('credit') == 'Community photo':
        credit = '<p class="mt scred">Photo contributed by a Jonin collector</p>'
    else:
        credit = f'<p class="mt scred">{e(p["credit"])} from an eBay listing</p>' if p.get('credit') else ''
    need = not p.get('img') or p.get('photo') == 'listing'
    contrib = (f'<p class="scontrib"><button type="button" class="linkbtn" data-scontrib data-product="{e(p["id"])}" data-kind="photo">'
               f'{"Contribute a product photo" if need else "Add more packaging photos (front, back)"}</button> · '
               f'<button type="button" class="linkbtn" data-scontrib data-product="{e(p["id"])}" data-kind="correction">Suggest a correction</button></p>')
    cats = category_pages(ps)
    pg = grp(p['kind'])
    kcrumb = f'<a href="/sealed/{cats[pg][0]}/">{e(gplural(pg))}</a> › ' if pg in cats else ''
    body = f'''<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/sealed/">Sealed</a> › {kcrumb}{e(p["name"])}</nav>
<section class="cardpage sealpage"><div class="art">{pic(p, "sbig", eager=True)}{credit}{contrib}</div>
<div class="info"><h1>{e(p["name"])}</h1>
<p class="mt">Sealed {e(KIND.get(p["kind"], "product").lower())} · Bandai Naruto CCG{" · " + e(yr) if yr else ""}</p>
{val}<dl class="sfacts">{facts_html}</dl>{note}
<section class="scoll" id="scoll" data-product="{e(p["id"])}" data-name="{e(p["name"])}"><p class="sct">Your sealed collection</p><p class="mt">Sign in to mark this as one you have or want.</p></section>
<section class="scoll salert" id="salert" data-product="{e(p["id"])}" data-parent="{e(p.get("parent") or "")}" data-word="{word}"><p class="sct">🔔 Alerts</p><p class="mt">Get pinged the moment one is listed on eBay. Free with a <a href="/club/">Jonin account</a>.</p></section>
{live_block(p)}</div></section>
{stats_block(p)}
<section class="market one">{price_block(p)}</section>
{video_block(p)}
{chart_block(p)}
{inside_block(p, ps)}
{family}
{about_block(p, s, ps)}
{others}
{B.AB.sealed_guides(p)}<section class="others"><h2>All sealed</h2><p class="mt"><a href="/sealed/">Every Naruto CCG sealed product and its price →</a></p></section>
'''
    cr = [('Naruto CCG cards', B.SITE + '/'), ('Sealed', B.SITE + '/sealed/')]
    if pg in cats:
        cr.append((gplural(pg), f'{B.SITE}/sealed/{cats[pg][0]}/'))
    graph = [B.crumbs(*cr, (p['name'], url))]
    # F07 (plan v2): no offers or prices in search markup. The old Product + AggregateOffer was built from other people's
    # eBay listings, which Google reads as Jonin selling the item. Describe the item itself instead, on every page.
    item = {'@type': 'Thing', 'name': f'{p["name"]} (sealed)', 'description': desc, 'url': url}
    if s:
        item['isPartOf'] = {'@type': 'CreativeWork', 'name': f"Naruto CCG · {s['name']}", 'url': f'{B.SITE}/set/{B.set_slug(s)}/'}
    if p.get('img'):
        item['image'] = p['img']
    graph.append({'@type': 'WebPage', '@id': url, 'url': url, 'name': title, 'about': item})
    ld = B.ld_json({'@context': 'https://schema.org', '@graph': graph})
    body += f'<script src="/sealed-coll.js?v={B.file_version("sealed-coll.js")}" defer></script>\n'
    body += f'<script src="/sealed-alert.js?v={B.file_version("sealed-alert.js")}" defer></script>\n'
    body += f'<script src="/sealed-contrib.js?v={B.file_version("sealed-contrib.js")}" defer></script>\n'
    return B.HEAD.format(title=e(title), desc=e(desc), url=url, img=e(p.get('img') or B.SITE + '/og.png'),
                         tw='summary_large_image', ld=ld) + body + B.FOOT


# ---------- Pack checklist (/sealed/checklist/, David Dec 21 2026) ----------
# Every pack art as one spot you tap when you have it: Booster packs and Blister packs, each with its own progress.
CK_KINDS = [('booster_pack', 'Booster packs'), ('blister_pack', 'Blister packs')]
# Main sets whose booster pack isn't documented yet get one "Photo needed" spot, saved on the set-level product
# (<set>-booster-pack). It goes away by itself once one of the set's pack arts is public.
# Blisters: only sets a collector confirmed had one (Weapons of War, Ultimate Ninja Storm 3), since not every set did.
CK_BLISTER_GAPS = ('22', '28')
# TODO when a gap set's arts go public: move saved rows from the set-level product to the art, or ask the member.


def checklist_items(ps, sets_by_id):
    """[{id, kind, set, name, label, img, need}] in set order: the packs on the site plus the photo-needed spots."""
    out = []
    kinds = [k for k, _ in CK_KINDS]
    order = {sid: (s.get('sort') if s.get('sort') is not None else i) for i, (sid, s) in enumerate(sets_by_id.items())}
    for i, p in enumerate(ps):
        if p['kind'] in kinds:
            out.append((order.get(p['set'], 99), i, {'id': p['id'], 'kind': p['kind'], 'set': p['set'], 'name': p['set_name'] or short(p),
                                                    'label': variant_label(p), 'img': p.get('img') or '', 'need': not p.get('img')}))
    for k in kinds:
        have = {p['set'] for p in ps if p['kind'] == k}
        for sid, s in sets_by_id.items():
            if s.get('kind') != 'Main' or sid in have or (k == 'blister_pack' and sid not in CK_BLISTER_GAPS):
                continue
            out.append((order.get(sid, 99), 0, {'id': f'{sid}-{k.replace("_", "-")}', 'kind': k, 'set': sid, 'name': s['name'],
                                               'label': 'Any art', 'img': '', 'need': True}))
    out.sort(key=lambda x: (kinds.index(x[2]['kind']), x[0], x[1]))
    return [x[2] for x in out]


def ck_tile(it, eager=False):
    if it['img']:
        src = re.sub(r's-l\d+\.', 's-l500.', it['img']) if 'ebayimg.com' in it['img'] else it['img']
        pic_ = (f'<img src="{e(src)}" alt="{e(it["name"])} {e(it["label"])}, sealed Naruto CCG pack" width="150" height="200" '
                f'loading="{"eager" if eager else "lazy"}" decoding="async">')
    else:
        pic_ = '<span class="ck-ph">📷<br>Photo needed</span>'
    num = set_number(it['set'])
    return (f'<div class="ck-i" data-id="{e(it["id"])}" data-kind="{e(it["kind"])}"{"" if it["kind"] == "booster_pack" else " hidden"}>'
            f'<button type="button" class="ck-t" aria-pressed="false"><span class="ck-im">{pic_}<span class="ck-ok" aria-hidden="true">✓</span></span>'
            f'<span class="ck-n">{e(it["name"])}</span><span class="ck-s">{e(num + " · " if num != it["set"] else "")}{e(it["label"])}</span></button>'
            '<span class="ck-q"><button type="button" data-d="-1" aria-label="One less">−</button><b>×1</b>'
            '<button type="button" data-d="1" aria-label="One more">+</button></span></div>')


def checklist_link(kind=''):
    return ('<p class="btns"><a class="ghostbtn" href="/sealed/checklist/' + ('#blisters' if kind == 'blister_pack' else '')
            + '">✓ Open the pack checklist</a></p>')


def checklist_page(ps, sets_by_id):
    url = f'{B.SITE}/sealed/checklist/'
    items = checklist_items(ps, sets_by_id)
    n = {k: sum(1 for x in items if x['kind'] == k) for k, _ in CK_KINDS}
    title = 'Naruto CCG Booster Pack Checklist: Every Pack Art | Jonin'
    desc = (f'Checklist of every documented Naruto CCG pack art: {n["booster_pack"]} booster packs and {n["blister_pack"]} blister packs '
            'by set. Tap the ones you have and see which you still need.')
    tabs = ''.join(f'<button type="button" data-tab="{k}" aria-pressed="{"true" if i == 0 else "false"}">{lab} <span>0/{n[k]}</span></button>'
                   for i, (k, lab) in enumerate(CK_KINDS))
    body = (
        '<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/sealed/">Sealed</a> › Pack checklist</nav>\n'
        '<h1>Naruto CCG Pack Checklist</h1><p class="lede">Every pack art from the original Bandai game. Tap the ones you have.</p>\n'
        f'<section class="ck ck-packs" id="packck" aria-label="Pack checklist"><div class="ck-ctl"><span class="ck-seg">{tabs}</span>'
        '<span class="ck-seg"><button type="button" data-show="all" aria-pressed="true">All</button><button type="button" data-show="need" aria-pressed="false">Missing only</button></span></div>'
        f'<div class="ck-head" aria-live="polite"><span class="ck-pct">0%</span><span class="ck-cnt">0 of {n["booster_pack"]} booster packs</span></div>'
        '<div class="ck-bar" role="progressbar" aria-label="Packs collected" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>'
        '<p class="ck-note ck-guest" hidden>Saved on this device only. <a href="/#signup" data-jt="signup-click" data-jt-from="pack-checklist">Sign up free</a> to keep it, '
        'or <a href="/#signin" data-jt="signup-click" data-jt-from="pack-checklist">sign in</a>.</p>'
        '<p class="ck-note ck-err" role="alert" hidden>Couldn’t load your packs. Check your connection and reload the page.</p>'
        f'<div class="ck-grid">{"".join(ck_tile(x, i < 6) for i, x in enumerate(items))}</div>'
        '<p class="ck-empty" hidden>Nothing missing here. You have them all.</p></section>\n'
        '<p class="ck-note" style="margin-top:22px">Have a pack marked “Photo needed”, or one that isn’t listed? <a href="/sealed/#catalog">Send a photo from the sealed page</a>. '
        'Boxes, decks and tins are on the <a href="/sealed/">sealed page</a>.</p>\n')
    img = next((x['img'] for x in items if x['img']), B.SITE + '/og.png')
    ld = B.ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'CollectionPage', 'name': 'Naruto CCG Pack Checklist', 'description': desc, 'url': url},
        B.crumbs(('Naruto CCG cards', B.SITE + '/'), ('Sealed', B.SITE + '/sealed/'), ('Pack checklist', url))]})
    head = B.HEAD.format(title=e(title), desc=e(desc), url=url, img=e(img), tw='summary_large_image', ld=ld)
    head = head.replace('</head>', f'<link rel="stylesheet" href="/checklist.css?v={B.file_version("checklist.css")}">\n</head>', 1)
    return head + body + f'<script src="/pack-checklist.js?v={B.file_version("pack-checklist.js")}" defer></script>\n' + B.FOOT


def checklist_json(ps, sets_by_id):
    """Product ids per tab, for the pack progress line in My collection (home.js)."""
    items = checklist_items(ps, sets_by_id)
    return json.dumps({k: [x['id'] for x in items if x['kind'] == k] for k, _ in CK_KINDS}, separators=(',', ':')) + '\n'


def build(sets_by_id):
    """Writes the pages; returns (files changed, urls for the sitemap)."""
    ps = load()
    root = os.path.join(B.ROOT, 'sealed')
    if not ps:
        return 0, []
    changed, keep = 0, set()
    changed += B.write(os.path.join(root, 'index.html'), index_page(ps, sets_by_id))
    cats = category_pages(ps)
    slugs = {p['slug'] for p in ps}
    cat_urls = []
    for k, (slug, _, _) in cats.items():
        assert slug not in slugs, f'sealed category slug {slug} is also a product slug'
        keep.add(slug)
        changed += B.write(os.path.join(root, slug, 'index.html'), category_page(k, ps, sets_by_id, cats))
        cat_urls.append(f'{B.SITE}/sealed/{slug}/')
    assert 'checklist' not in slugs
    keep.add('checklist')
    changed += B.write(os.path.join(root, 'checklist', 'index.html'), checklist_page(ps, sets_by_id))
    changed += B.write(os.path.join(root, 'checklist', 'packs.json'), checklist_json(ps, sets_by_id))
    cat_urls.append(f'{B.SITE}/sealed/checklist/')
    for p in ps:
        keep.add(p['slug'])
        changed += B.write(os.path.join(root, p['slug'], 'index.html'), product_page(p, ps, sets_by_id))
    for name in sorted(os.listdir(root)):
        if os.path.isdir(os.path.join(root, name)) and name not in keep:
            shutil.rmtree(os.path.join(root, name))
    return changed, [f'{B.SITE}/sealed/'] + cat_urls + [f'{B.SITE}/sealed/{p["slug"]}/' for p in ps]
