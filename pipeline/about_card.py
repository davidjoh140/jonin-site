"""About this card (David, Dec 22 2026; mockup approved in chat, canvas page "About this card").

One thing to look at first, then a clear order:
  1. the card picture with its record sale in big gold type (only when a sale reached RECORD_MIN), or the headline big;
  2. the other printings, each with its photo, how to tell it apart and its own top sale;
  3. card text and details; 4. the sell line; 5. links, guides and the fact paragraph, small, at the bottom.
Replaces the details grid and the folded "Records & rankings" box. Every headline is a template filled from the card's own
facts, no AI. To write one by hand, add the card to pipeline/card_headlines.json. PLACEHOLDER wording for David.
build_pages.py calls section() for every card page."""
import json, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
RECORD_MIN = 100      # David, Dec 22: the big gold number shows from $100 up
B = None              # build_pages, set by setup()
_REC = _HEAD = _ART = None


def setup(bp):
    global B, _REC, _HEAD, _ART
    B, _REC, _HEAD, _ART = bp, None, None, None


def _load(path, key=None):
    try:
        d = json.load(open(path, encoding='utf-8'))
    except OSError:
        return {}
    return d.get(key) or {} if key else d


def records(c):
    global _REC
    if _REC is None:
        _REC = _load(os.path.join(HERE, 'card_records.json'))
    return _REC.get(B.card_key(c)) or {}


def headline_override(c):
    global _HEAD
    if _HEAD is None:
        _HEAD = _load(os.path.join(HERE, 'card_headlines.json'), 'cards')
    return _HEAD.get(B.card_key(c)) or {}


def photo(c, pr):
    """Photo of one printing: the card's own scan for the printing it shows, else public/printing-art.json, else ''."""
    global _ART
    if _ART is None:
        _ART = _load(os.path.join(B.ROOT, 'printing-art.json'), 'cards')
    own = c.get('img') if re.match(r'^https://', c.get('img') or '') else ''
    art = _ART.get(B.card_key(c)) or {}
    if pr in art:
        return art[pr]['i']
    return own if pr == base_printing(c) else ''


def base_printing(c):
    v = [x for x in (c.get('v') or []) if x]
    return 'Normal' if 'Normal' in v or not v else v[0]


HOW = {   # how to tell each printing apart; same words as /articles/naruto-ccg-foil-types/
    'Normal': 'The regular card, with no shine.',
    'Diamond foil': 'A grid of diamonds that sparkles as you tilt it.',
    'Wavy foil': 'Rainbow ripples running through the card.',
    'Prism foil': 'Sharp triangle facets. Only in The Chosen.',
    'Spiral foil': 'Small square sparkles. Only in The Chosen.',
    'Flat foil': 'The shiny version. Every pack had one foil card.',
    'Platinum': 'A tournament prize reprint with the name in silver.',
    'Black & Gold foil': 'A Black & Gold version, printed only in 1st Edition.',
    'Promo': 'A promo version of this card.',
}
WORDS = {2: 'two', 3: 'three', 4: 'four', 5: 'five'}


def cap(t):
    return t[:1].upper() + t[1:]


def printing_words(pr):
    return B.ver_label(pr)


def headline(c, s, rec_pr=''):
    """One plain line on why this card matters. Only facts we hold."""
    v = [x for x in (c.get('v') or []) if x]
    r, name = c.get('r') or '', re.sub(r'\s*\(tin\)\s*$', '', s['name'], flags=re.I)
    ways = f'comes {WORDS[len(v)]} ways' if len(v) in WORDS else ''
    firsts = B.FIRSTS.get(B.card_key(c)) or []
    y = B.set_year(s)
    if 'Alt Art /20' in v:
        return f'An alternate art from {name}, limited to 20 copies'
    if firsts:
        ch, k = firsts[0]
        what = {'card': 'first card', 'sr': 'first Super Rare', 'both': 'first card and first Super Rare'}[k]
        tail = f' The {printing_words(rec_pr).lower()} holds the record.' if rec_pr and rec_pr != 'Normal' and len(v) > 1 else ' It also comes in Black & Gold.' if any('Black & Gold' in x for x in v) and r == 'Super Rare' else f' It {ways}.' if ways else ''
        return f'{ch["label"]}’s {what}{"." if tail else ""}{tail}'
    if s.get('kind') == 'Tin':
        return f'From the {y + " " if y else ""}{name} tin'
    if s.get('kind') == 'Promo':
        m = B.PROMO_RE.match(c.get('note') or '')
        ev = m.group(1) if m else c['note'][:-6] if re.fullmatch(r'[\w .&’\'-]{2,40} promo', c.get('note') or '') else ''
        if ev:
            return f'The {ev} promo'
        m = re.match(r'(From the \d{4} [^.;(]+? tins)\b', c.get('note') or '')
        return m.group(1) if m else 'A Naruto CCG promo'
    if s.get('kind') == 'Tournament pack':
        return f'From {name}{", " + y if y else ""}'
    if r == 'Super Rare':
        return f'A Super Rare from {name}' + (' that also comes in Black & Gold' if any('Black & Gold' in x for x in v) else '')
    if r == 'Starter':
        return f'A starter deck card from {name}'
    kind = r.lower() if r in ('Common', 'Uncommon', 'Rare') else f'{r} card' if B.known_rar(c) else 'card'
    return f'{"An" if kind[:1].lower() in "aeiou" else "A"} {kind} from {name}' + (f' that {ways}' if ways else '')


def edition_note(c, s):
    """Which editions exist and where the stamp is, by set (rules from /articles/naruto-ccg-1st-edition-vs-unlimited/)."""
    if s.get('kind') != 'Main' or not str(s['id']).isdigit() or c.get('r') in ('Starter', 'Alt Art /20'):   # those two carry no edition
        return ''
    n, eds = int(s['id']), {x for x in (c.get('ed') or []) if x}
    where = 'at the end of the copyright line on the bottom edge' if n <= 11 else 'in the top left corner' + (', above the Ninja symbol' if c.get('t') == 'Ninja' else '')
    v = len([x for x in (c.get('v') or []) if x])
    if eds == {'1st Edition', 'Unlimited'}:
        # Not every printing exists in both editions (Black & Gold and prize cards don't), so only the plain foil families say "all".
        plain = v > 1 and set(c['v']) <= {'Normal', 'Diamond foil', 'Wavy foil', 'Prism foil', 'Spiral foil', 'Flat foil'}
        who = ('Both come' if v == 2 else f'All {WORDS.get(v, v)} come') if plain else 'This card comes'
        return f'{who} in 1st Edition and Unlimited, which sell separately. On this set, the “1st Edition” stamp is {where}. No stamp means Unlimited.'
    if eds == {'1st Edition'} and 13 <= n <= 25:
        return f'Booster packs from this set were 1st Edition only. Unlimited copies exist, but they’re uncommon. The “1st Edition” stamp is {where}.'
    if eds == {'Unlimited'} and n >= 26:
        return 'This set was printed in Unlimited only, so there is no 1st Edition of this card.'
    return ''


def sale_words(c, pr, r):
    """'Diamond foil, 1st Edition, PSA 10' for a sale (printing and edition only when the card has more than one)."""
    p = []
    if pr and pr not in ('Promo', 'Super Rare') and len([x for x in (c.get('v') or []) if x]) > 1:
        p.append(printing_words(pr))
    if r[1] and len(B.card_eds(c)) > 1:
        p.append(r[1])
    p.append('raw' if r[2] == 'Raw' and p else r[2])
    return ', '.join(p)


def hero(c, s, ranks, pops):
    e = B.e
    rec, own = records(c), headline_override(c)
    best_pr, best = max(((k, x) for k, x in (rec.get('v') or {}).items()), key=lambda t: t[1][0], default=('', None))
    gold = bool(best) and best[0] >= RECORD_MIN
    pr = best_pr if gold and best_pr else base_printing(c)
    pic = photo(c, pr)
    shown = pr
    if not pic:                      # no photo of the record printing yet: the main scan, and say so
        pic, shown = photo(c, base_printing(c)) or (c.get('img') if re.match(r'^https://', c.get('img') or '') else ''), base_printing(c)
    alt = f'{c["name"]} {c["n"]}' + (f', {printing_words(shown)}' if len(c.get('v') or []) > 1 else '')
    img = (f'<img loading="lazy" decoding="async" src="{e(pic)}" alt="{e(alt)}" width="750" height="1050">' if pic
           else f'<span class="noimg sm"><b>{e(c["n"])}</b></span>')
    if pic and shown != pr:
        img += f'<figcaption>{e(cap(printing_words(shown)))} shown</figcaption>'
    head = own.get('h') or headline(c, s, best_pr if gold and len(rec.get('v') or {}) > 1 else '')
    note = own.get('note') or ''
    num = ''
    if gold:
        num = (f'<div class="ab-num"><span>Record sale</span><b>{B.money(best[0])}</b>'
               f'<small>{e(cap(sale_words(c, best_pr, best)))}{", " + e(B.sale_date(best[3])) if best[3] else ""}</small></div>')
        if not note and len(c.get('v') or []) > 1 and best_pr != 'Normal' and best_pr in HOW and 'foil' in best_pr:
            note = HOW[best_pr] if best_pr == 'Flat foil' or best_pr.startswith('Black') else 'Look for ' + HOW[best_pr][0].lower() + HOW[best_pr][1:]
    elif best and not own.get('note'):
        k = 'Only sale so far' if rec.get('n') == 1 else 'Top sale'
        note = f'{k}: {B.money(best[0])}, {sale_words(c, best_pr, best).replace("Raw", "raw").replace("Non-foil", "non-foil")}{", " + B.sale_date(best[3]) if best[3] else ""}'
    li = [f'<a href="/character/{ch["slug"]}/most-valuable/"><b>#{r}</b> most valuable {e(ch["label"])}</a>' for ch, r in ranks or []]
    li += [f'<a href="/most-popular/"><b>#{r}</b> most popular card overall</a>' if ch is None else
           f'<a href="/character/{ch["slug"]}/most-popular/"><b>#{r}</b> most popular {e(ch["label"])}</a>' for ch, r in pops or []]
    # Photo of the copy that set the record (slab), when we have a clean one.
    ph = B.sale_photo(c) if gold and best[2] != 'Raw' else ''
    slab = (f'<figure class="ab-slab"><img loading="lazy" decoding="async" src="{e(ph)}" alt="{e(c["name"])} {e(c["n"])} {e(c["top"][2])} Naruto card that sold for {B.money(best[0])}" '
            'width="600" height="1000"><figcaption>The copy that sold</figcaption></figure>') if ph else ''
    return (f'<div class="ab-hero{" gold" if gold else ""}"><figure class="ab-pic">{img}</figure>{num}'
            f'<div class="ab-say"><p class="ab-h">{e(head)}</p>{f"<p>{e(note)}</p>" if note else ""}'
            f'{f"<p class=ab-rk>{chr(32).join(li)}</p>" if li else ""}</div>{slab}</div>'), pr


def versions(c, s, hero_pr):
    e, rec = B.e, records(c).get('v') or {}
    v = [x for x in (c.get('v') or []) if x and x != hero_pr]
    note = edition_note(c, s)
    if not v and not note:
        return ''
    v.sort(key=lambda x: (x == 'Normal', -(rec[x][0] if x in rec else 0)))
    base = base_printing(c)
    main = photo(c, base) or (c.get('img') if re.match(r'^https://', c.get('img') or '') else '')
    out = ''
    for x in v:
        ph, r = photo(c, x), rec.get(x)
        how = HOW.get(x) or ('A tournament prize version of this card.' if 'prize' in x.lower() else '')
        ed = r and r[1] and len(B.card_eds(c)) > 1
        sale = (f'<b class="ab-vp">{B.money(r[0])}</b><small>Top sale, {e(r[1] + ", " if ed else "")}{"raw" if r[2] == "Raw" else e(r[2])}</small>'
                if r else '<small class="ab-ns">No sales yet</small>')
        tag = ''
        if not ph and main:      # no photo of this printing yet: the card's main scan, saying which one it is (David, Dec 22)
            ph, tag = main, f'<em>{e(cap(printing_words(base)))} shown</em>'
        pic = (f'<span class="ab-pv"><img loading="lazy" decoding="async" src="{e(ph)}" alt="{e(c["name"])} {e(c["n"])}, {e(printing_words(base if tag else x))}" '
               f'width="750" height="1050">{tag}</span>') if ph else ''
        out += f'<li{" class=np" if not ph else ""}>{pic}<div><h4>{e(cap(printing_words(x)))}</h4>{f"<p>{e(how)}</p>" if how else ""}{sale}</div></li>'
    return (f'<section class="ab-vers"><h3>{"Also comes in" if v else "Editions"}</h3>{f"<ul>{out}</ul>" if v else ""}'
            f'{f"<p class=ab-ed>{e(note)}</p>" if note else ""}</section>')


def text_block(c):
    """Card text with the game stats under it (approved scan details, linked to the filtered card list)."""
    e = B.e
    traits, ability, body, flavor = (list(c.get('tx') or []) + [''] * 4)[:4]
    stats = []
    for k, f in (('Turn cost', 'tc'), ('Hand cost', 'hc'), ('', 'el'), ('', 'vil')):
        if c.get(f) in (None, ''):
            continue
        ic = B.detail_icon(f, c[f])
        img = f'<img src="/icons/{ic}.png" alt="" width="22" height="22" loading="lazy">' if ic else ''
        stats.append(f'<a href="/#{f}={B.quote(str(c[f]))}">{img}{k + " " if k else ""}{e(str(c[f]))}</a>')
    if not (body or flavor or stats or traits):
        return ''
    bold = lambda t: re.sub(r'^(Valid|Requirements|Target|Effect|Continuous|Instant|Trigger|Cost):', r'<b>\1:</b>', e(t))
    lines = ''.join(f'<p>{B.cost_icons(bold(x))}</p>' for x in body.split('\n') if x.strip())
    if body.strip() == 'No effect text':
        lines = '<p class="ab-none">No effect text on this card.</p>'
    st = f'<p class="ab-st">{"".join(stats)}{f"<span>{B.kw_links(traits)}</span>" if traits else ""}</p>' if stats or traits else ''
    fl = f'<p class="fl">{e(flavor)}</p>' if flavor else ''
    return (f'<section class="ab-text ctext"><h3>{"Card text" if body or flavor else "In the game"}</h3>'
            f'{f"<p class=ab>[{e(ability)}]</p>" if ability else ""}{lines}{fl}{st}</section>')


def details(c, s, set_cards, chars_by_name):
    e = B.e
    i = next((k for k, x in enumerate(set_cards) if x is c), None)
    same = sum(1 for x in set_cards if x.get('r') == c.get('r'))
    n = len(set_cards)
    rows = [('Set', f'<a href="/set/{B.set_slug(s)}/">{e(s["name"])}</a>' + (f' ({e(B.set_label(s))})' if s.get('kind') == 'Main' else '')),
            ('Number', e(c['n']) + (f', card {i + 1} of {n}' if i is not None and n > 1 else ''))]
    if B.known_rar(c):
        rows.append(('Rarity', e(c['r']) + ('' if not 0 < same < n else ', the only one in the set' if same == 1 else f', 1 of {same} in the set')))
    if c.get('t') and c['t'] != 'Card':
        rows.append(('Type', e(c['t'])))
    cl = B.char_links_for(c, chars_by_name)
    if cl:
        rows.append(('Character', cl))
    if s.get('rel') and s.get('kind') != 'Promo':
        rows.append(('Released', e(s['rel'])))
    dk = [B.SEALED_BY_ID[x] for x in (c.get('dk') or []) if x in B.SEALED_BY_ID]
    if dk:
        rows.append(('Decks', ', '.join(f'<a href="/sealed/{e(x["slug"])}/#inside">{e(x["name"])}</a>' for x in dk)))
    if c.get('note') and not re.fullmatch(r'\[[^\]]*\]', c['note']) and not headline_override(c).get('hide_note'):   # [Ability name] notes repeat the card text
        rows.append(('Note', e(c['note'])))
    return '<section class="ab-det"><h3>Details</h3><dl>' + ''.join(f'<dt>{k}</dt><dd>{v}</dd>' for k, v in rows) + '</dl></section>'


def links(c, s, set_cards, char_lists, chars_by_name, psa):
    e, more, seen = B.e, [], set()
    for x in re.split(r'\s*&\s*', c['name']):
        ch = B.char_of(x, chars_by_name)
        if ch and ch['slug'] not in seen and char_lists.get(ch['slug']):
            seen.add(ch['slug'])
            more.append(f'<a href="/character/{ch["slug"]}/" data-jt="quick-link" data-jt-to="character">All {len(char_lists[ch["slug"]])} {e(ch["label"])} cards</a>')
    sn = 'promo' if s.get('kind') == 'Promo' else re.sub(r'^The | *\(tin\)$', '', s['name']) + (' tin' if s.get('kind') == 'Tin' else '')
    more.append(f'<a href="/set/{B.set_slug(s)}/" data-jt="quick-link" data-jt-to="set">All {len(set_cards)} {e(sn)} cards</a>')
    y = B.set_year(s)
    if y:
        more.append(f'<a href="/year/{y}/">Every card from {y}</a>')
    buy = 'target="_blank" rel="sponsored noopener" data-jt="ebay-click"'
    price = [f'<a href="{e(B.sold(B.card_q(c), "slab", c))}" {buy} data-jt-kind="slab">Sold slabs on eBay ↗</a>',
             f'<a href="{e(B.sold(B.card_q(c), "raw", c))}" {buy} data-jt-kind="raw">Sold raw copies on eBay ↗</a>', *psa,
             '<a href="/price-guide/">Naruto CCG price guide</a>']
    guides = B.card_guides(c, s)
    if B.foil_art_live() and s.get('kind') != 'Promo' and len(c.get('v') or []) > 1:
        guides = [f'<a href="{B.FOIL_ART}">How to tell the foils apart</a>'] + guides
    col = lambda h, xs: f'<div><h4>{h}</h4>{"".join(xs)}</div>' if xs else ''
    arts = B.AB.FEATURED.get(B.card_key(c)) or []
    feat = (f'<details class="ab-feat"><summary>Featured in {len(arts)} Jonin article{"" if len(arts) == 1 else "s"}</summary>'
            + ''.join(f'<a href="/articles/{sl}/">{e(t)}</a>' for sl, t in arts) + '</details>') if arts else ''
    return f'<div class="ab-links">{col("More cards", more)}{col("Prices and pops", price)}{col("Guides", guides)}</div>{feat}'


def section(c, s, set_cards, char_lists, chars_by_name, ranks, pops, psa):
    top, pr = hero(c, s, ranks, pops)
    sell = B.AB.guide_link('how-to-sell-naruto-cards', 'Or read how and where to sell Naruto cards')
    tx = text_block(c)
    facts = ' '.join(x for x in (B.about_card(c, s, set_cards, char_lists, chars_by_name), B.foil_note(c, s)) if x)
    return (f'<section class="abt" id="about"><h2>About this card</h2>{top}{versions(c, s, pr)}'
            f'<div class="ab-two{"" if tx else " one"}">{tx}{details(c, s, set_cards, chars_by_name)}</div>'
            f'<div class="ab-sell"><div><p class="ab-sh">Have this card? We buy collections, any size.</p>{f"<p>{sell}</p>" if sell else ""}</div>'
            '<a class="cp-btn" href="/sell/" data-jt="sell-click" data-jt-from="card-page">Get an offer</a></div>'
            f'<div class="ab-foot">{links(c, s, set_cards, char_lists, chars_by_name, psa)}'
            f'<p>{facts}</p><p>Slab label: {B.e(B.slab_name(c, s))}. <button type="button" class="fbcard" data-fb data-fbcard>Something wrong or missing? Tell us</button></p></div></section>')
