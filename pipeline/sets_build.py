"""The Sets section (Dec 2026 redesign): /sets/ directory, shared set facts, set art, and the collection checklist.

One place for the numbers every Sets page shows, so the directory, set pages and the collection progress code agree:

- Unique cards: the cards Jonin lists for a set (cards.json rows with that set id). The base set is one copy of each,
  any printing or edition (the rule David confirmed for set completion, also used by My collection).
- Printings ("master set"): every printing x edition of every card, from combos(). Same count as build_pages.set_prints,
  which it replaces as the definition. A card with no printings listed counts as one 'Normal' printing (the editor saves
  'Normal' for those), a card with no edition as one edition-less printing, and Black & Gold foils are 1st Edition only.
- Collection modes (1st Edition, Unlimited, Foil, Master, Sealed) are subsets of those printings; a mode only shows for a
  set that has printings in it.

public/set-checklist.json carries the same printings for the browser (set-coll.js), so the totals on the page and the
totals the progress code counts against come from this one function.
"""
import datetime, json, os, re

B = None   # build_pages module, set by setup()
SP = None  # sealed_pages module
HERE = os.path.dirname(os.path.abspath(__file__))
ART_MANIFEST = os.path.join(HERE, 'set_art.json')   # written by set_art.py: slug -> {src, w, h, v}

# Printings that are foils (foil collecting mode). 'Starter (no foil)' / 'Promo' / 'Alt Art /20' are not
# listed as foils in the card data, so they're left out rather than guessed. Every Super Rare is foil (David, Dec 2).
FOIL_PRINTINGS = ['Diamond foil', 'Wavy foil', 'Prism foil', 'Spiral foil', 'Flat foil', 'Super Rare',
                  'Black & Gold foil', 'Black & Gold']
# Old names still saved in some collections. 'Full foil' is the earlier name of 'Flat foil' (home.js shows both as Flat).
PRINTING_ALIAS = {'Full foil': 'Flat foil'}
EDITIONS = ['', '1st Edition', 'Unlimited']
KIND_KEY = {'Main': 'main', 'Tournament pack': 'tp', 'Tin': 'tin', 'Promo': 'promo'}
KIND_ONE = {'main': 'Main set', 'tp': 'Tournament pack', 'tin': 'Collector tin', 'promo': 'Promo cards'}
MODES = [('base', 'Base set', 'One copy of every card, any printing or edition'),
         ('first', '1st Edition', 'Every 1st Edition printing'),
         ('unl', 'Unlimited', 'Every Unlimited printing'),
         ('foil', 'Foils', 'Every foil printing, both editions'),
         ('master', 'Master set', 'Every printing and edition of every card'),
         ('sealed', 'Sealed', 'Every sealed product Jonin lists for the set')]
FOIL_ICON = {'Diamond': 'diamond', 'Wavy': 'wavy', 'Prism': 'prism', 'Spiral': 'spiral', 'Flat foil': 'flat'}


def setup(mod, sealed_mod):
    global B, SP
    B, SP = mod, sealed_mod


def e(x):
    return B.e(x)


# ---------- printings ----------

def combos(c):
    """[(printing, edition)] for one card: its master-set printings."""
    eds = [x for x in (c.get('ed') or []) if x]
    ps = c.get('v') or ['Normal']
    one_ed = set(getattr(B, 'ONLY_1ST', ()) if B else ())
    out = []
    for ed in (eds or ['']):
        for p in ps:
            if p in one_ed and ed == 'Unlimited' and '1st Edition' in eds:
                continue
            out.append((p, ed))
    return out


def mode_of(p, ed):
    """Collecting modes a printing counts toward (besides master)."""
    m = []
    if ed == '1st Edition':
        m.append('first')
    elif ed == 'Unlimited':
        m.append('unl')
    if p in FOIL_PRINTINGS:
        m.append('foil')
    return m


def set_stats(s, cards, sealed=()):
    """Totals for one set: unique cards, printings, and each mode that applies."""
    cs = [x for c in cards for x in combos(c)]
    t = {'base': len(cards), 'master': len(cs),
         'first': sum(1 for p, ed in cs if ed == '1st Edition'),
         'unl': sum(1 for p, ed in cs if ed == 'Unlimited'),
         'foil': sum(1 for p, ed in cs if p in FOIL_PRINTINGS),
         'sealed': len(sealed)}
    show = [k for k, _l, _d in MODES if t[k] and not (k == 'master' and t['master'] == t['base'])]
    return t, show


def foils_of(s):
    out = []
    for f in s.get('foils') or []:
        word = re.sub(r'\s*\(.*\)$', '', f)
        out.append((word, FOIL_ICON.get(word, 'flat' if 'Gold' not in word else 'gold')))
    return out


def editions_of(s):
    return [x[0] for x in (('1st Edition', s.get('first')), ('Unlimited', s.get('unl'))) if x[1] and x[1] not in ('No', '—')]


def editions_line(s):
    """The one-line Editions fact: the set's own note when it has one (sets 13-28), else the editions joined."""
    return s.get('ednote') or ' · '.join(editions_of(s))


def checklist_json(sets, by_set, version):
    """public/set-checklist.json: every set's cards and their printings as small numbers, for set-coll.js.
    p = printing names, e = editions, f = foil printing indexes, alias = old printing names,
    sets[id] = {k: kind, c: [[number, code, code, ...]], sp: [sealed product ids]}, code = printing * 3 + edition."""
    ps = []
    pidx = {}
    out = {}
    for s in sets:
        rows = []
        for c in by_set[s['id']]:
            codes = []
            for p, ed in combos(c):
                if p not in pidx:
                    pidx[p] = len(ps)
                    ps.append(p)
                codes.append(pidx[p] * 3 + EDITIONS.index(ed))
            rows.append([c['n']] + codes)
        out[s['id']] = {'k': KIND_KEY.get(s.get('kind'), 'other'), 'c': rows,
                        'sp': [p['id'] for p in SP.for_set(s['id'])]}
    return {'v': version, 'p': ps, 'e': EDITIONS, 'f': [pidx[p] for p in FOIL_PRINTINGS if p in pidx],
            'alias': PRINTING_ALIAS, 'sets': out}


# ---------- set art ----------

def _local(u):
    """Path under public/ for a jonin.cards URL, or None."""
    m = re.match(r'^https://jonin\.cards(/[^?#]+)', u or '')
    return os.path.join(HERE, '..', 'public', m.group(1).lstrip('/')) if m else None


def art_source(s, cards, products):
    """The picture that stands for a set: its booster box (or tin / tournament pack) photo, else a booster pack,
    else its most valuable card's scan, else its first scanned card. (url, what) or (None, None). Only real photos and
    scans already on Jonin: nothing is drawn or guessed."""
    def img(p):
        u = p.get('img') or ''
        return re.sub(r's-l\d+\.', 's-l500.', u) if 'ebayimg.com' in u else u
    tops = [p for p in products if not p.get('parent') and img(p)]
    for kind in ('booster_box', 'tournament_pack', 'tin'):
        for p in tops:
            if p['kind'] == kind:
                return img(p), {'booster_box': 'booster box', 'tournament_pack': 'tournament pack', 'tin': 'collector tin'}[kind]
    for p in products:
        if p['kind'] == 'booster_pack' and img(p):
            return img(p), 'booster pack'
    scanned = [c for c in cards if re.match(r'^https://', c.get('img') or '')]
    ranked = sorted([c for c in scanned if c.get('top')], key=lambda c: c['top'][0])
    pick = (ranked or scanned or [None])[0]
    if pick:
        return pick['img'], 'card:' + pick['n']
    return None, None


_MANIFEST = None


def manifest():
    global _MANIFEST
    if _MANIFEST is None:
        _MANIFEST = json.load(open(ART_MANIFEST, encoding='utf-8')) if os.path.exists(ART_MANIFEST) else {}
    return _MANIFEST


def set_art(s, cards):
    """{'src', 'w', 'h', 'alt', 'what', 'full'} for a set's picture, or None. Uses the small copy from set_art.py
    (public/img/sets/<slug>.webp) when it was made from the current source, else the source itself."""
    src, what = art_source(s, cards, SP.for_set(s['id']))
    if not src:
        return None
    if what.startswith('card:'):
        c = next(c for c in cards if c['n'] == what[5:])
        alt = f'{c["name"]} {c["n"]}, a card from {s["name"]}'
        what = 'card'
    else:
        alt = f'{s["name"]} {what}, Naruto CCG (Bandai)'
    m = manifest().get(B.set_slug(s))
    small = os.path.join(HERE, '..', 'public', 'img', 'sets', B.set_slug(s) + '.webp')
    if m and m.get('src') == src and os.path.exists(small):
        return {'src': f'/img/sets/{B.set_slug(s)}.webp?v={m["v"]}', 'w': m['w'], 'h': m['h'], 'alt': alt, 'what': what, 'full': src}
    if what == 'card':
        c = next((c for c in cards if c.get('img') == src), None)
        return {'src': (c or {}).get('th') or src, 'w': 750, 'h': 1050, 'alt': alt, 'what': what, 'full': src}
    return {'src': src, 'w': 0, 'h': 0, 'alt': alt, 'what': what, 'full': src}


def art_img(a, cls, eager=False, sizes='(max-width: 640px) 46vw, 260px'):
    if not a:
        return f'<span class="{cls} noart" aria-hidden="true"></span>'
    wh = f' width="{a["w"]}" height="{a["h"]}"' if a['w'] else ''
    pri = ' fetchpriority="high"' if eager else ''
    return (f'<img class="{cls} a-{e(a["what"])}" src="{e(a["src"])}" alt="{e(a["alt"])}"{wh} '
            f'loading="{"eager" if eager else "lazy"}" decoding="async"{pri}>')


# ---------- /sets/ ----------

def release_order(sets):
    """Main sets and tournament packs in release order (by year, then catalog order), then the collector tins and
    promos, which don't follow the set numbering (their dates are partly unconfirmed)."""
    idx = {s['id']: i for i, s in enumerate(sets)}
    return sorted(sets, key=lambda s: (group_of(s) or '9999', idx[s['id']]))


def group_of(s):
    """Library group: the release year for main sets and tournament packs, '' for tins and promos."""
    return '' if s.get('kind') in ('Tin', 'Promo') else (B.set_year(s) or '')


def fmt(n):
    return f'{n:,}'


def tile(s, cards, st, order, eager=False):
    t, show = st
    k = KIND_KEY.get(s.get('kind'), 'other')
    a = set_art(s, cards)
    y = B.set_year(s)
    foils = foils_of(s)
    eds = editions_of(s)
    words = ' '.join([s['name'], s.get('code') or '', B.set_label(s), s['id'], y, s.get('rel') or '', KIND_ONE.get(k, '')]
                     + [f for f, _ in foils]).lower()
    sym = (f'<img class="stl-sym" src="{e(s["symbol"])}?v={B.SYMV}" alt="" width="40" height="40" loading="lazy">'
           if s.get('symbol') else '')
    num = B.set_label(s) if k == 'main' else KIND_ONE[k] if k != 'promo' else 'Promos'
    code = s.get('code') or ''
    if code and code != s['id'] and code not in num:
        num += ' · ' + code
    rel = s.get('rel') or (y and f'{y}') or 'Date not confirmed'
    if t['base']:
        counts = f'<b>{fmt(t["base"])}</b> cards'
        if t['master'] != t['base']:
            counts += f' · <b>{fmt(t["master"])}</b> printings'
    else:
        counts = '<span class="stl-gap">Card list not documented yet</span>'
    fl = ''.join(f'<span class="fx f-{i}" title="{e(f)}"></span>' for f, i in foils)
    extra = ' · '.join(x for x in [editions_line(s), (f'{t["sealed"]} sealed' if t['sealed'] else '')] if x)
    data = {'id': s['id'], 'k': k, 'y': y or '', 'g': group_of(s), 'o': order, 'q': words, 'u': t['base'], 'p': t['master'],
            'sealed': t['sealed'], 'foil': ' '.join(i for _f, i in foils), 'ed': ' '.join('1st' if x.startswith('1st') else 'unl' for x in eds),
            'name': s['name'].lower()}
    da = ' '.join(f'data-{k_}="{e(str(v))}"' for k_, v in data.items())
    return (f'<li class="stl k-{k}" {da}><a class="stl-a" href="/set/{B.set_slug(s)}/">'
            f'<span class="stl-art">{art_img(a, "stl-img", eager)}{sym}</span>'
            f'<span class="stl-tx"><span class="stl-num">{e(num)}</span><span class="stl-name">{e(s["name"])}</span>'
            f'<span class="stl-rel">{e(rel)}</span><span class="stl-ct">{counts}</span>'
            f'<span class="stl-x">{fl}<span>{e(extra)}</span></span></span></a>'
            f'<div class="stl-me" hidden></div></li>')


def top_sets(sets, by_set, n=4):
    """Most valuable sets (Dec 7 2026 page structure, David picked it): every set ranked by its single best recorded
    sale (the card's rank in the all-time sales list), so #1 is the set holding the record. Shows that card's exact top
    sale where the export reveals it (record and each set's top 5 are public), else its free price band."""
    best = []
    for s in sets:
        cs = [c for c in by_set[s['id']] if c.get('top')]
        if cs:
            best.append((min(cs, key=lambda c: c['top'][0]), s))
    best.sort(key=lambda x: x[0]['top'][0])
    return best[:n]


def top_set_tile(c, s, rank, cards):
    t = c['top']
    val = B.money(t[4]) if len(t) > 4 and t[4] else (B.BANDS[t[1]] if len(t) > 1 and 0 <= t[1] < len(B.BANDS) else '')
    grade = (t[2] or '').split(' · ')[-1] if t[2] else ''
    y = B.set_year(s)
    return (f'<li><a class="tst{" r1" if rank == 1 else ""}" href="/set/{B.set_slug(s)}/">'
            f'<span class="tst-art">{art_img(set_art(s, cards), "tst-img", sizes="(max-width: 640px) 46vw, 270px")}<span class="tst-rank">#{rank}</span></span>'
            f'<span class="tst-l">Top sale</span><b class="tst-p">{e(val)}</b><span class="tst-n">{e(s["name"])}</span>'
            f'<span class="tst-m">{e(y) + " · " if y else ""}{e(c["name"])} {e(c["n"])}{" · " + e(grade) if grade else ""}</span></a></li>')


def index_page(sets, by_set, chars=()):
    SITE = B.SITE
    url = f'{SITE}/sets/'
    stats = {s['id']: set_stats(s, by_set[s['id']], SP.for_set(s['id'])) for s in sets}
    mains = [s for s in sets if s.get('kind') == 'Main']
    special = [s for s in sets if s.get('kind') != 'Main']
    n_cards = sum(stats[s['id']][0]['base'] for s in sets)
    n_prints = sum(stats[s['id']][0]['master'] for s in sets)
    years = sorted({B.set_year(s) for s in sets if B.set_year(s)})
    span = f'{years[0]}–{years[-1]}' if years else ''
    title = f'Naruto CCG Sets & Complete Card Checklists ({span}) | Jonin'
    desc = (f'All {len(mains)} original Bandai Naruto CCG sets plus tournament packs, tins and promos: complete checklists of '
            f'{fmt(n_cards)} cards, sealed products and your set progress.')
    ordered = release_order(sets)

    # Library: one list, year headings between the sets (the timeline), every set a plain link.
    lib, cur = '', None
    groups = {}
    for s in ordered:
        groups.setdefault(group_of(s), []).append(s)
    for i, s in enumerate(ordered):
        y = group_of(s)
        if y != cur:
            cur = y
            g = groups[y]
            nm = sum(1 for x in g if x.get('kind') == 'Main')
            bits = []
            if nm:
                bits.append(f'{nm} main set{"s" if nm != 1 else ""}')
            for kk, word in (('Tournament pack', 'tournament pack'), ('Tin', 'tin')):
                c = sum(1 for x in g if x.get('kind') == kk)
                if c:
                    bits.append(f'{c} {word}{"s" if c != 1 else ""}')
            yl = f'<a class="yh-l" href="/year/{y}/">Top cards from {y} →</a>' if y else ''
            if not y:
                bits = [f'{sum(1 for x in g if x.get("kind") == "Tin")} collector tins', 'promo cards from every year']
            lib += (f'<li class="yh" id="y{y or "other"}" data-g="{y}"><h3>{y or "Collector tins and promos"}</h3>'
                    f'<span class="yh-n">{" · ".join(bits)}</span>{yl}</li>')
        lib += tile(s, by_set[s['id']], stats[s['id']], i, eager=i < 4)

    # Timeline strip: one stop per year, jumping to its heading in the library.
    tl = ''
    for y in years:
        g = groups.get(y, [])
        ms = [x for x in g if x.get('kind') == 'Main']
        sub = f'{len(ms)} set{"s" if len(ms) != 1 else ""}' if ms else f'{len(g)} release{"s" if len(g) != 1 else ""}'
        rng = f'Set {ms[0]["id"]}–{ms[-1]["id"]}' if len(ms) > 1 else (f'Set {ms[0]["id"]}' if ms else '')
        tl += (f'<li><a href="#y{y}" data-jy="{y}"><b>{y}</b><span>{sub}</span>'
               f'<small>{e(rng)}</small></a></li>')
    if '' in groups:
        tl += f'<li><a href="#yother" data-jy=""><b>Tins</b><span>{len(groups[""])} releases</span><small>Tins and promos</small></a></li>'

    year_opts = ''.join(f'<option value="{y}">{y}</option>' for y in years)
    foil_kinds = []
    for s in sets:
        for f, i in foils_of(s):
            if (f, i) not in foil_kinds:
                foil_kinds.append((f, i))
    foil_opts = ''.join(f'<option value="{e(i)}">{e(f)}</option>' for f, i in foil_kinds)
    kinds = [(KIND_KEY[k], lab, sum(1 for s in sets if s.get('kind') == k))
             for k, lab in (('Main', 'Main sets'), ('Tournament pack', 'Tournament packs'), ('Tin', 'Collector tins'), ('Promo', 'Promos'))]
    seg = (f'<button type="button" class="seg on" data-type="" aria-pressed="true">All <small>{len(sets)}</small></button>'
           + ''.join(f'<button type="button" class="seg" data-type="{k}" aria-pressed="false">{lab} <small>{n}</small></button>'
                     for k, lab, n in kinds if n))
    n_sealed_sets = sum(1 for s in sets if stats[s['id']][0]['sealed'])

    # Special releases.
    def kind_card(kind, label, about, href, cta):
        ss = [s for s in sets if s.get('kind') == kind]
        if not ss:
            return ''
        a = next((set_art(s, by_set[s['id']]) for s in ss if set_art(s, by_set[s['id']])), None)
        nc = sum(stats[s['id']][0]['base'] for s in ss)
        empty = [s for s in ss if not stats[s['id']][0]['base']]
        links = ''.join(f'<li><a href="/set/{B.set_slug(s)}/">{e(s["name"])}</a>'
                        f'<small>{fmt(stats[s["id"]][0]["base"]) + " cards" if stats[s["id"]][0]["base"] else "card list not documented"}</small></li>'
                        for s in ss) if len(ss) > 1 else ''
        gap = (f'<p class="sr-gap">{len(empty)} of these don’t have a documented card list on Jonin yet.</p>' if empty else '')
        cnt = f'{len(ss)} release{"s" if len(ss) != 1 else ""} · {fmt(nc)} cards' if len(ss) > 1 else f'{fmt(nc)} cards'
        return (f'<article class="sr"><div class="sr-art">{art_img(a, "sr-img")}</div><div class="sr-tx">'
                f'<h3>{e(label)}</h3><p class="sr-n">{cnt}</p><p class="sr-about">{about}</p>{gap}'
                f'{f"<ul class=sr-list>{links}</ul>" if links else ""}'
                f'<a class="sr-go" href="{href}"{" data-type=" + chr(34) + KIND_KEY[kind] + chr(34) if href.startswith("#") else ""}>{cta}</a></div></article>')
    promo = next((s for s in sets if s.get('kind') == 'Promo'), None)
    specials = (kind_card('Tournament pack', 'Tournament packs',
                          'Booster sets made for draft and sealed events, released alongside the main sets from 2010.',
                          '#explore', 'Show tournament packs in the library')
                + kind_card('Tin', 'Collector tins',
                            'Tins with their own exclusive cards. Their sealed tins are tracked in the Sealed section.',
                            '#explore', 'Show collector tins in the library')
                + (kind_card('Promo', 'Promo cards',
                             'Event, magazine and store promos from every year of the game, all in one checklist.',
                             f'/set/{B.set_slug(promo)}/', 'Open the promo checklist →') if promo else ''))

    g = B.AB.guide_link
    guides = [x for x in (
        g('how-to-start-collecting-naruto-ccg', "Beginner's guide to collecting"),
        g('naruto-ccg-set-list', 'Naruto CCG release history'),
        g('naruto-ccg-1st-edition-vs-unlimited', '1st Edition vs Unlimited'),
        g('naruto-ccg-foil-types', 'Foil types by set'),
        g('naruto-ccg-rarity-symbols', 'Rarity dots and set symbols'),
        g('naruto-ccg-alt-art-20', 'The Alt Art /20 cards'),
        g('naruto-ccg-promo-cards', 'Where each promo came from'),
        g('naruto-ccg-tins', 'Collector tins and what came inside'),
        g('biggest-naruto-ccg-sales', 'The stories behind the record sales')) if x]
    res = ('<section class="shres" aria-labelledby="res-h"><h2 id="res-h">Collector resources</h2><div class="resg">'
           + (f'<div><h3>Guides</h3><ul>{"".join(f"<li>{x}</li>" for x in guides)}<li><a href="/articles/">All collector guides</a></li></ul></div>' if guides else '')
           + '<div><h3>Across Jonin</h3><ul><li><a href="/sealed/">Sealed booster boxes, packs and tins</a></li>'
             '<li><a href="/characters/">Cards by character</a></li><li><a href="/lists/">Most valuable and most popular lists</a></li>'
             '<li><a href="/price-guide/">Naruto CCG price guide</a></li><li><a href="/#mine">My collection</a></li></ul></div>'
           + '<div><h3>Cards vs printings</h3><p>Unique cards count one of each card. Printings count every foil and edition: the master set.</p>'
             '<div class="shjoin" data-guest><b>Track your sets</b><p>See how close you are to completing every set, right on each set tile. Free with an account.</p>'
             '<a class="shbtn" href="/#signup" data-jt="signup-click" data-jt-from="sets-hub">Make a free account</a></div></div>'
           + f'<div><h3>By year</h3><ul class="yl">{"".join(f"<li><a href=/year/{y}/>{y} sets and top cards</a></li>" for y in years)}</ul></div>'
           + '</div></section>')

    # Dec 7 2026 page structure (David picked the before/after mockup): 1 hook (title, one line, the stats as one quiet
    # line, the first three box arts), 2 the answer (Most valuable sets), 3 browse (year strip as the one navigation,
    # search + release type, the rest behind More filters), 4 reference (guides, cards vs printings, sign-up) at the bottom.
    lede = ('Every release of the original Bandai Naruto card game, with complete checklists so you can work toward '
            'finishing each set.')
    meta = (f'{len(mains)} main sets · {fmt(n_cards)} unique cards · {fmt(n_prints)} printings · '
            f'{len(special)} tins, tournament packs and promos')
    first3 = [x for x in release_order(mains)][:3]
    hero_art = ''.join(f'<a href="/set/{B.set_slug(x)}/" class="sha-{i}">{art_img(set_art(x, by_set[x["id"]]), "sha-img", eager=True, sizes="(max-width: 640px) 30vw, 170px")}</a>'
                       for i, x in enumerate(first3))
    y0 = B.set_year(first3[0]) if first3 else ''
    tops = top_sets(sets, by_set)
    top_html = (('<section class="tsets" aria-labelledby="ts-h"><div class="exhd"><h2 id="ts-h">Most valuable sets</h2>'
                 '<a class="exlink" href="/top-100/">Top 100 cards</a></div>'
                 f'<ol class="tsg">{"".join(top_set_tile(c, x, i + 1, by_set[x["id"]]) for i, (c, x) in enumerate(tops))}</ol>'
                 '<p class="mt0 tsnote">Ranked by each set’s highest verified sale.</p></section>\n') if tops else '')
    body = (
        f'<link rel="stylesheet" href="/sets.css?v={B.file_version("sets.css")}">\n'
        '<script>try{for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(/^sb-.*-auth-token$/.test(k)||'
        '(k==="jonin_guest_v1"&&/"items":\\[\\[/.test(localStorage.getItem(k)))){document.documentElement.classList.add("has-coll");break}}}catch(_){}</script>\n'
        f'<div class="shub"><nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › Sets</nav>\n'
        f'<header class="shd"><div class="shd-t"><p class="shey">Every set · {span}</p><h1>Every Naruto CCG Set</h1>'
        f'<p class="lede">{lede}</p><p class="shmeta">{meta}</p></div>'
        f'<figure class="sha">{hero_art}<figcaption>Where it started: the {y0} sets</figcaption></figure></header>\n'
        f'{top_html}'
        '<section class="mysets" id="mysets" aria-labelledby="mysets-h" aria-live="polite"><div class="ms-load">Loading your set collections…</div></section>\n'
        f'<section class="explore" id="explore" aria-labelledby="ex-h"><div class="exhd"><h2 id="ex-h">Browse all sets</h2></div>\n'
        '<div class="lsticky">'
        f'<nav class="tl" aria-label="Jump to a release year"><ol>{tl}</ol></nav>\n'
        '<div class="lbar" id="lbar" role="search">'
        '<label class="lq"><span class="vh">Search sets</span><input type="search" id="lq" placeholder="Search by name, number, code or year" autocomplete="off"></label>'
        f'<div class="segs" role="group" aria-label="Release type">{seg}</div>'
        '<button type="button" class="lfbtn" id="lfbtn" aria-expanded="false" aria-controls="lsel">More filters</button>'
        '<div class="lsel" id="lsel">'
        f'<label hidden><span class="vh">Release year</span><select id="ly"><option value="">Any year</option>{year_opts}</select></label>'
        f'<label><span class="vh">Foil treatment</span><select id="lf"><option value="">Any foil</option>{foil_opts}</select></label>'
        '<label><span class="vh">Edition</span><select id="le"><option value="">Any edition</option><option value="1st">Has 1st Edition</option><option value="unl">Has Unlimited</option></select></label>'
        '<label class="lck"><input type="checkbox" id="ls"> Has sealed products</label>'
        '<label class="mine-only" hidden><span class="vh">Your collection</span><select id="lc"><option value="">Any progress</option>'
        '<option value="started">Started</option><option value="incomplete">Started, not complete</option>'
        '<option value="complete">Completed</option><option value="none">Not started</option></select></label>'
        '<label><span class="vh">Sort</span><select id="lo"><option value="rel">Release order</option><option value="new">Newest first</option>'
        '<option value="az">Name A–Z</option><option value="za">Name Z–A</option><option value="u">Most cards</option>'
        '<option value="p">Most printings</option>'
        '<option value="pct" class="mine-opt" disabled hidden>Highest completion</option><option value="miss" class="mine-opt" disabled hidden>Fewest missing</option>'
        '<option value="own" class="mine-opt" disabled hidden>Most collected</option></select></label>'
        '</div><div class="lview" role="group" aria-label="View"><button type="button" data-view="grid" aria-pressed="true" title="Grid">Grid</button>'
        '<button type="button" data-view="list" aria-pressed="false" title="Compact list">List</button></div></div></div>\n'
        f'<p class="lstat"><span id="lcount" aria-live="polite">{len(sets)} releases</span><span id="lchips"></span>'
        '<button type="button" class="linkbtn" id="lreset" hidden>Reset filters</button></p>\n'
        f'<ol class="lib" id="lib">{lib}</ol>\n'
        '<p class="lnone" id="lnone" hidden>No sets match those filters. <button type="button" class="linkbtn" data-reset>Reset filters</button></p>'
        '</section>\n'
        f'<section class="specials" id="special" aria-labelledby="sp-h"><div class="exhd"><h2 id="sp-h">Explore Special Releases</h2>'
        f'<p class="mt0">Tournament packs, collector tins and promos have their own checklists. {n_sealed_sets} releases also have sealed products on Jonin.</p></div>'
        f'<div class="srg">{specials}</div></section>\n'
        f'{res}</div>\n'
        f'<script src="/set-coll.js?v={B.file_version("set-coll.js")}" defer></script>\n'
        f'<script src="/sets.js?v={B.file_version("sets.js")}" defer></script>\n')
    ld = B.ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'CollectionPage', 'name': 'Every Naruto CCG Set', 'headline': title, 'description': desc, 'url': url,
         'about': {'@type': 'Thing', 'name': 'Naruto Collectible Card Game (Bandai)'},
         'mainEntity': {'@type': 'ItemList', 'name': 'Naruto CCG sets in release order', 'itemListOrder': 'https://schema.org/ItemListOrderAscending',
                        'numberOfItems': len(ordered),
                        'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': x['name'], 'url': f'{SITE}/set/{B.set_slug(x)}/'}
                                            for i, x in enumerate(ordered)]}},
        B.crumbs(('Naruto CCG cards', SITE + '/'), ('Sets', url))]})
    og = next((set_art(s, by_set[s['id']])['full'] for s in mains if set_art(s, by_set[s['id']]) and
               set_art(s, by_set[s['id']])['full'].startswith('https://jonin.cards/')), SITE + '/og.png')
    return B.HEAD.format(title=e(title), desc=e(desc), url=url, img=e(og), tw='summary_large_image', ld=ld) + body + B.FOOT


# ---------- set pages ----------

def neighbors_block(s, sets, by_set):
    """Previous / next release (same kind: Set 4 <-> Set 5, Tournament Pack 1 <-> 2), with their pictures."""
    prev, nxt = B.set_neighbors(s, sets)

    def one(x, rel, word):
        if not x:
            return f'<span class="snb-none">{"This is the first release of its kind" if rel == "prev" else "This is the last release of its kind"}</span>'
        a = set_art(x, by_set[x['id']])
        return (f'<a class="snb-a {rel}" href="/set/{B.set_slug(x)}/" rel="{rel}">{art_img(a, "snb-img")}'
                f'<span><small>{word.format(e(B.set_label(x)))}</small><b>{e(x["name"])}</b>'
                f'<small>{e(x.get("rel") or B.set_year(x) or "")}</small></span></a>')
    return (f'<nav class="snb" aria-label="Previous and next release">{one(prev, "prev", "‹ Previous · {}")}'
            f'<a class="snb-all" href="/sets/">All sets</a>{one(nxt, "next", "Next · {} ›")}</nav>\n')


def value_block(s, cards):
    """What the set's cards sell for, from the free typical-copy ranges (approved sold listings). Partial by design:
    cards with no verified sales are left out and the coverage is said out loud."""
    priced = [c for c in cards if c.get('pr')]
    if len(priced) < 3:
        return ''
    lo = sum(c['pr'][0] for c in priced)
    hi = sum(c['pr'][1] for c in priced)
    n = len(cards)
    pct = len(priced) / n * 100
    full = len(priced) == n
    graded = sum(1 for c in cards if c.get('gh') and not c.get('pr'))
    # Raw only (David, Dec 6 2026): slab prices never stand in for a raw price, so slab-only cards aren't added up.
    gnote = f' {graded} more {"card has" if graded == 1 else "cards have"} only graded sales, so {"it is" if graded == 1 else "they are"} not counted.' if graded else ''
    ones = sum(1 for c in priced if B.one_sale(c))
    if ones:   # Week 1 trust stops (Dec 1): say how much of the snapshot is a single sale
        gnote += f' {ones} of the {len(priced)} rest on only 1 recorded sale.'
    return (f'<section class="setsec" id="value"><div class="sechd"><h2>Set value snapshot</h2>'
            f'<a class="seclink" href="#cards" data-sortjump="px">Sort the cards by raw value →</a></div>'
            f'<div class="sval"><div><b>{B.money(lo)}–{B.money(hi)}</b><span>Typical raw copies of the {len(priced)} cards with verified raw sales, added up</span></div>'
            f'<div><b>{len(priced)} of {n}</b><span>cards have price data ({pct:.0f}%)</span>'
            f'<span class="sval-bar"><i style="width:{min(100, pct):.1f}%"></i></span></div></div>'
            f'<p class="mt0 sval-note">{"Every card in the set has price data." if full else f"The other {n - len(priced)} cards have no verified sales yet, so they are not counted: this is a partial value, not the price of a complete set."}'
            f'{gnote} Ranges come from sold listings checked by Jonin, not asking prices. Exact prices by edition, foil and grade are in '
            f'<a href="/club/">Jonin Club</a>. <a href="/price-guide/">How Jonin prices cards</a>.</p>'
            f'<div class="spx-val" id="myvalue" hidden></div></section>')


def favorites(s, cards, votes, cards_by_key, top=5, min_votes=2):
    keys = {c['s'] + ':' + c['n'] for c in cards}
    v = (votes or {}).get('_all') or {}
    ranked = [(cards_by_key[k], n) for k, n in v.get('cards', []) if k in keys and n >= min_votes]
    return ranked[:top]


STAR = ('<svg class="hlstar" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.6 5.6 6.1.6-4.6 4.1 1.3 6L12 16.3 '
        '6.6 19.3l1.3-6L3.3 9.2l6.1-.6z"/></svg>')


def _hl_tile(c, s, body, rank=None):
    """One tile in a set page's highlight rows (Dec 7 2026, David picked layout A + the colour pass): the card, a rank
    tag, then `body`. #1 gets the only accent: framed card, accent tag and price (class r1)."""
    src = c.get('th') or c.get('img') or ''
    img = (f'<img loading="lazy" decoding="async" src="{e(src)}" alt="{e(B.card_alt(c, s))}" width="750" height="1050">'
           if src.startswith('https://') else f'<span class="noimg sm"><b>{e(c["n"])}</b></span>')
    tag = f'<span class="hlrank">#{rank}</span>' if rank else ''
    return (f'<a class="hlt{" r1" if rank == 1 else ""}" href="/card/{B.slug(c)}/"><span class="hlart">{img}{tag}</span>'
            f'{body}</a>')


def _top_body(c):
    """TOP SALE label, the price big, the name, then a grade chip (gold outline for a 10) and the month."""
    t = c.get('top') or []
    val = B.money(t[4]) if len(t) > 4 and t[4] else (B.BANDS[t[1]] if len(t) > 1 and 0 <= t[1] < len(B.BANDS) else '')
    grade = (t[2] or '').split(' · ')[-1] if len(t) > 2 and t[2] else ''
    when = ''
    try:
        when = datetime.date.fromisoformat(t[3][:10]).strftime('%b %Y')
    except Exception:
        pass
    chip = f'<span class="hlg{" g10" if grade.endswith(" 10") else ""}">{e(grade)}</span>' if grade else ''
    return ((f'<span class="hll">Top sale</span><span class="hlp">{e(val)}</span>' if val else '')
            + f'<span class="hln">{e(c["name"])}</span><span class="hlm">{chip}{e(when)}</span>')


def highlights_block(s, cards, votes, cards_by_key):
    """Most valuable row (top SET_PAGE_TOP by highest verified sale, exact price) and Collector favorites
    (SET_PAGE_FAV_MIN_VOTES+ votes; cards may also be in Most valuable, David Dec 7). Fewer than
    SET_PAGE_FAV_MIN_CARDS qualifying cards and the favorites row is left out."""
    from settings import SET_PAGE_TOP, SET_PAGE_FAV_MIN_VOTES, SET_PAGE_FAV_MIN_CARDS
    top = sorted([c for c in cards if c.get('top')], key=lambda c: c['top'][0])[:SET_PAGE_TOP]
    if not top:
        return ''
    fav = favorites(s, cards, votes, cards_by_key, top=SET_PAGE_TOP, min_votes=SET_PAGE_FAV_MIN_VOTES)
    out = ('<section class="setsec" id="highlights"><div class="sechd hlhd"><h2>Most valuable</h2>'
           '<span class="mt0">Based on verified sales</span></div>'
           f'<div class="hlrow">{"".join(_hl_tile(c, s, _top_body(c), i + 1) for i, c in enumerate(top))}</div>'
           '<p class="hlmore"><a href="#cards" data-sortjump="px">See the whole set by value →</a> · <a href="/top-100/">Most expensive Naruto cards: Top 100</a> · <a href="/most-valuable/">Most valuable by character</a></p>')
    if len(fav) >= SET_PAGE_FAV_MIN_CARDS:
        tiles = ''.join(_hl_tile(c, s, f'<span class="hlv">{STAR}{n}<small>votes</small></span><span class="hln">{e(c["name"])}</span>')
                        for c, n in fav)
        out += ('<div class="sechd hlhd hlsub"><h2>Collector favorites</h2><span class="mt0">Most voted by Jonin members</span></div>'
                f'<div class="hlrow">{tiles}</div>'
                '<p class="hlmore"><a href="/most-popular/">Most popular cards</a> · <a href="/battle/">Vote in the daily battle</a></p>')
    return out + '</section>'


def coll_panel(s, cards, st):
    t, show = st
    if not t['base']:
        return ''
    modes = ' '.join(k for k in show)
    tot = ' '.join(f'data-t-{k}="{t[k]}"' for k in show)
    rows = ''.join(f'<li data-m="{k}"><span class="cm-l">{lab}</span><span class="cm-n"><b>0</b> / {fmt(t[k])}</span>'
                   f'<span class="cm-bar"><i></i></span><span class="cm-p">0%</span><small>{d}</small></li>'
                   for k, lab, d in MODES if k in show)
    return (f'<section class="setcoll" id="progress" data-set="{e(s["id"])}" data-modes="{modes}" {tot} aria-labelledby="sc-h">'
            f'<div class="sc-hd"><h2 id="sc-h">Your collection progress</h2><span class="sc-who" id="sc-who"></span></div>'
            f'<ul class="cmodes" id="cmodes">{rows}</ul>'
            '<div class="sc-cta" id="sc-cta"><p>Track this set: mark the cards you have and Jonin counts your base set, '
            '1st Edition, foil and master set progress here. <a href="/#signup" data-jt="signup-click" data-jt-from="set-progress">Sign up free</a> '
            f'or <a href="/#set={e(s["id"])}">start marking cards</a> (saved on this device until you sign up). '
            f'Have most of it? <a href="/?addset={e(s["id"])}#mine" data-jt="bulk-set-click">Quick-add the whole set</a>.</p></div>'
            '<div class="sc-act" id="sc-act" hidden></div></section>\n')
