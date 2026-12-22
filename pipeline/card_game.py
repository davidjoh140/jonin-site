"""Bandai's new NARUTO CARD GAME (2027) on jonin.cards (David, Dec 16 2026).

Kept apart from the vintage Bandai CCG: own Supabase tables (ncg_sets, ncg_cards; db/123_card_game.sql), own JSON
(pipeline/card_game.json), own pages under /card-game/. The scanner, prices, cards.json and the Card Index never see
these cards. First version is card pages with card text only (no collections, prices, alerts or deck builder).

  python pipeline/card_game.py --export   Supabase -> pipeline/card_game.json (Sync workflow, needs the service key)
  build_pages.py calls build() to write the pages, and adds them to sitemap-cardgame.xml.

Adding cards: insert rows into ncg_cards (status demo / revealed / confirmed). Demo cards (Gen Con 2026) may change
before release and say so on the page. Card text is in Jonin's own words, and every card names its source.
"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, 'card_game.json')
SLUG = 'card-game'
GAME = 'Naruto Card Game'
NEWS_HUB = '/news/naruto-card-game-2027/'   # Jonin's overview article on the new game

STATUS = {   # PLACEHOLDER wording for David
    'demo': ('Demo card', 'Shown in the Gen Con 2026 demo decks. The number, stats and text may change before the June 2027 release.'),
    'revealed': ('Revealed', 'Revealed by Bandai ahead of release. Details may still change.'),
    'confirmed': ('Confirmed', 'Checked against the released card.'),
}
STATS = (('dmg', 'DMG'), ('pow', 'POW'), ('hp', 'HP'), ('life', 'Life'))
KIND_LABEL = {'demo': 'Demo cards', 'starter': 'Starter deck', 'booster': 'Booster pack', 'promo': 'Event promos',
              'collection': 'Premium collection', 'accessory': 'Playmat'}
LAUNCH_KINDS = ('starter', 'booster')                   # "Launch products" on /card-game/
EARLY_KINDS = ('promo', 'collection', 'accessory')      # "Promos and pre-release products" (David, Dec 18 2026)
NO_CARDS_KINDS = ('accessory',)                         # products with no card list
# Footer on new-game pages: the site-wide one only names the original CCG. PLACEHOLDER wording for David.
OLD_FOOT_LINE = 'Jonin is a fan-made database for the original Bandai Naruto Collectible Card Game (2006–2013).'
NEW_FOOT_LINE = ('Jonin is a fan-made database for the original Bandai Naruto Collectible Card Game (2006–2013) '
                 "and Bandai's new Naruto Card Game (2027).")

B = None


def setup(build_pages):
    global B
    B = build_pages


def export():
    sys.path.insert(0, HERE)
    import supa
    sets = supa.select('ncg_sets', {'select': 'id,name,code,kind,released,sort,notes', 'public': 'eq.true', 'order': 'sort,id'})
    cards = supa.select('ncg_cards', {'select': 'id,set_id,number,name,card_type,traits,dmg,pow,hp,life,rarity,text,status,'
                                                'source_name,source_url,image_url,image_credit,revealed_on',
                                      'public': 'eq.true', 'order': 'set_id,number'})
    vers = supa.select('ncg_printings', {'select': 'card_id,treatment,source,pull_rate,serial,language,notes,sort',
                                         'public': 'eq.true', 'language': 'eq.English', 'order': 'card_id,sort,id'})
    by_card = {}
    for v in vers:
        by_card.setdefault(v.pop('card_id'), []).append(v)
    for c in cards:
        if by_card.get(c['id']):
            c['versions'] = by_card[c['id']]
    fetch_images(cards)
    out = json.dumps({'sets': sets, 'cards': cards}, indent=1, ensure_ascii=False, sort_keys=True) + '\n'
    old = open(DATA, encoding='utf-8').read() if os.path.exists(DATA) else ''
    if out != old:
        open(DATA, 'w', encoding='utf-8').write(out)
    print(f'card game: {len(sets)} sets, {len(cards)} cards')


IMG_DIR = os.path.join(HERE, '..', 'public', 'img', SLUG)


def fetch_images(cards):
    """Jonin keeps its own copy of each card image (public/img/card-game/<id>.<ext>), downloaded once from image_url,
    so pages never hotlink another site. Sets c['img'] to the local path; a failed download leaves the card text-only."""
    import requests
    os.makedirs(IMG_DIR, exist_ok=True)
    for c in cards:
        src = c.get('image_url') or ''
        if not src:
            continue
        ext = (re.search(r'\.(webp|jpe?g|png)(?:$|\?)', src, re.I) or [None, 'webp'])[1].lower().replace('jpeg', 'jpg')
        name = f"{c['id']}.{ext}"
        path = os.path.join(IMG_DIR, name)
        if not os.path.exists(path):
            try:
                r = requests.get(src, timeout=30, headers={'User-Agent': 'Mozilla/5.0 (jonin.cards card image copy)'})
                r.raise_for_status()
                if not r.headers.get('content-type', '').startswith('image/'):
                    raise ValueError('not an image')
                open(path, 'wb').write(r.content)
            except Exception as ex:   # keep going; the card stays text-only until the next run
                print(f'card game image failed for {c["id"]}: {ex}')
                continue
        c['img'] = f'/img/{SLUG}/{name}'


def load():
    if not os.path.exists(DATA):
        return {'sets': [], 'cards': []}
    return json.load(open(DATA, encoding='utf-8'))


def num(c):
    """Card number for display. Bandai showed the first booster's Leaders without numbers; those rows hold a TBA-..
    placeholder in ncg_cards (number is unique per set) that must never reach a page."""
    return 'Number TBA' if c['number'].startswith('TBA') else c['number']


def card_slug(c):
    """/card-game/<slug>/. Demo cards get a demo- prefix so a release card with the same number gets the clean URL."""
    pre = 'demo ' if c.get('status') == 'demo' else ''
    n = f"{c['set_id']} {c['card_type']}" if c['number'].startswith('TBA') else c['number']
    return re.sub(r'[^a-z0-9]+', '-', f"{pre}{n} {c['name']}".lower()).strip('-')


def stats_line(c):
    return ' · '.join(f'{lab} {c[k]}' for k, lab in STATS if c.get(k) is not None)


def badge(c):
    lab = STATUS.get(c['status'], STATUS['demo'])[0]
    return f'<span class="ncg-st ncg-{B.e(c["status"])}">{B.e(lab)}</span>'


def art(c, eager=False):
    e = B.e
    if c.get('img'):
        return (f'<img src="{e(c["img"])}" alt="{e(c["name"])} {e(num(c))} {GAME} card" '
                f'loading="{"eager" if eager else "lazy"}" width="600" height="838">')
    return (f'<span class="ncg-noimg"><b>{e(c["name"])}</b><span>{e(c["card_type"])}</span>'
            f'<span>{e(stats_line(c))}</span><i>Image not revealed yet</i></span>')


def tile(c):
    e = B.e
    return (f'<a class="ncg-tile" href="/{SLUG}/{card_slug(c)}/">{art(c)}'
            f'<span class="ncg-tn"><b>{e(c["name"])}</b><span>{e(num(c))} · {e(c["card_type"])}'
            + (f' · {e(c["rarity"])}' if c.get('rarity') else '') + f'</span>{badge(c)}</span></a>')


CSS = ('<style>'
       '.ncg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:14px;margin:0 0 28px}'
       '.ncg-tile{display:flex;flex-direction:column;gap:6px;text-decoration:none;color:var(--ink)}'
       '.ncg-tile img,.ncg-noimg{width:100%;aspect-ratio:600/838;border-radius:10px;object-fit:cover;background:var(--panel)}'
       '.ncg-noimg{display:flex;flex-direction:column;justify-content:center;align-items:center;gap:6px;text-align:center;'
       'border:1px dashed var(--line);color:var(--mute);padding:12px;box-sizing:border-box;font-size:13px}'
       '.ncg-noimg b{font:800 20px/1.1 "Baloo 2",sans-serif;color:var(--ink)}.ncg-noimg i{font-size:12px;opacity:.8}'
       '.ncg-grid>*,.ncg-card>div{min-width:0}.ncg-tile img{height:auto;max-width:100%;display:block}'
       '.ncg-card img{width:100%;height:auto;border-radius:12px;display:block}'
       '.ncg-tile:hover .ncg-noimg,.ncg-tile:hover img{outline:2px solid var(--acc)}'
       '.ncg-tn{display:flex;flex-direction:column;gap:2px;font-size:13px;color:var(--mute)}.ncg-tn b{color:var(--ink);font-size:14px}'
       '.ncg-st{align-self:flex-start;font-size:11px;font-weight:600;padding:1px 8px;border-radius:99px;border:1px solid var(--line)}'
       '.ncg-demo{color:#E6B450;border-color:#6b5524}.ncg-revealed{color:var(--acc2,#EC7A5C);border-color:var(--accdim)}'
       '.ncg-prod{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px;margin:0 0 28px;padding:0;list-style:none}'
       '.ncg-prod li{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px 14px}'
       '.ncg-prod b{display:block}.ncg-prod span{color:var(--mute);font-size:13px}'
       '.ncg-card{display:grid;grid-template-columns:minmax(220px,340px) 1fr;gap:26px;align-items:start}'
       '@media(max-width:700px){.ncg-card{grid-template-columns:1fr}}'
       '.ncg-text{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px 18px;margin:0 0 18px}'
       '.ncg-vers{width:100%;border-collapse:collapse;margin:0 0 18px;font-size:14px}'
       '.ncg-vers th,.ncg-vers td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line)}'
       '.ncg-vers th{color:var(--mute);font-weight:600}.ncg-vnote td{color:var(--mute);font-size:13px;border-bottom:1px solid var(--line)}'
       '.ncg-row{margin:8px 0 28px}.ncg-row .mt{margin:0 0 12px}'
       '.ncg-warn{border-left:3px solid #E6B450;padding:8px 12px;background:var(--panel);border-radius:6px;color:var(--mute);margin:0 0 18px}'
       '</style>\n')


def foot():
    return B.FOOT.replace(OLD_FOOT_LINE, NEW_FOOT_LINE)


def head(title, desc, url, img, ld, tw='summary_large_image'):
    e = B.e
    return B.HEAD.format(title=e(title), desc=e(desc), url=url, img=e(img), tw=tw, ld=ld) + CSS


def index_page(d):
    e, SITE = B.e, B.SITE
    url = f'{SITE}/{SLUG}/'
    cards = d['cards']
    by_set = {}
    for c in cards:
        by_set.setdefault(c['set_id'], []).append(c)
    title = 'Naruto Card Game (2027) Card List: Every Revealed Card | Jonin'
    desc = (f"Every revealed card for Bandai's new Naruto Card Game (June 25, 2027): {len(cards)} cards with stats and "
            'card text. Updated as Bandai reveals more.')
    def prod_list(title, sub, ps):
        if not ps:
            return ''
        return (B.sec_head(title, sub) + '<ul class="ncg-prod">' + ''.join(
            f'<li><b>{e(s["name"])}</b><span>{e(KIND_LABEL.get(s["kind"], s["kind"]))}'
            + (f' · {e(s["code"])}' if s.get('code') else '') + f' · {e(s.get("released") or "TBA")}</span>'
            + ('' if s['kind'] in NO_CARDS_KINDS else
               f' <span>· {len(by_set[s["id"]])} card{"s" if len(by_set[s["id"]]) != 1 else ""}</span>' if by_set.get(s['id']) else
               '<span> · Card list not revealed yet</span>') + '</li>' for s in ps) + '</ul>\n')
    prod_html = (prod_list('Launch products', 'April 9 and June 25, 2027', [s for s in d['sets'] if s['kind'] in LAUNCH_KINDS])
                 + prod_list('Promos and pre-release products', 'Before and around launch',
                             [s for s in d['sets'] if s['kind'] in EARLY_KINDS]))
    secs = ''
    for s in d['sets']:
        cs = by_set.get(s['id']) or []
        if not cs:
            continue
        secs += (B.sec_head(e(s['name']), f'{len(cs)} cards')
                 + (f'<p class="mt">{e(s["notes"])}</p>' if s.get('notes') else '')
                 + '<div class="ncg-grid">' + ''.join(tile(c) for c in cs) + '</div>\n')
    body = (f'<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › {GAME} (2027)</nav>\n'
            f'<section class="sethead"><h1>{GAME} (2027) card list</h1>\n'
            f'<p class="lede">Every card revealed so far for Bandai\'s new {GAME}, launching worldwide on June 25, 2027. '
            'This page grows as Bandai reveals more cards.</p>\n'
            '<p class="mt">This is a different game from the original Bandai Naruto CCG (2006–2013) that the rest of Jonin covers. '
            f'Old cards can\'t be played in it. <a href="{NEWS_HUB}">Read the overview of the new game</a> · '
            '<a href="/">Browse the original Naruto CCG</a></p></section>\n'
            + prod_html + secs
            + '<p class="note">Card images and names © Masashi Kishimoto / Shueisha. Naruto Card Game is made by Bandai. '
              'Card text on Jonin is written in our own words; each card names where it was revealed.</p>\n')
    ld = B.ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'CollectionPage', 'name': title, 'description': desc, 'url': url},
        {'@type': 'ItemList', 'name': f'Revealed {GAME} cards', 'numberOfItems': len(cards),
         'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': f"{c['name']} {num(c)}",
                              'url': f'{SITE}/{SLUG}/{card_slug(c)}/'} for i, c in enumerate(cards)]},
        B.crumbs(('Naruto CCG cards', SITE + '/'), (f'{GAME} (2027)', url))]})
    img = next((SITE + c['img'] for c in cards if c.get('img')), SITE + '/og.png')
    return head(title, desc, url, img, ld) + body + foot()


def versions_html(c):
    """Every version of this card number (base, parallel, special...). Shown once a card has any (David, Dec 18 2026)."""
    vs = c.get('versions') or []
    if not vs:
        return ''
    e = B.e
    cols = (('treatment', 'Version'), ('source', 'Where from'), ('pull_rate', 'Pull rate'), ('serial', 'Numbered'))
    show = [(k, lab) for k, lab in cols if any(v.get(k) for v in vs)]
    rows = ''.join('<tr>' + ''.join(f'<td>{e(v.get(k) or "–")}</td>' for k, _ in show) + '</tr>'
                   + (f'<tr class="ncg-vnote"><td colspan="{len(show)}">{e(v["notes"])}</td></tr>' if v.get('notes') else '')
                   for v in vs)
    return ('<h2>Versions</h2><table class="ncg-vers"><thead><tr>'
            + ''.join(f'<th>{e(lab)}</th>' for _, lab in show) + f'</tr></thead><tbody>{rows}</tbody></table>\n')


def card_page(c, s, same_set):
    e, SITE = B.e, B.SITE
    url = f'{SITE}/{SLUG}/{card_slug(c)}/'
    st_label, st_note = STATUS.get(c['status'], STATUS['demo'])
    title = f"{c['name']} {num(c)} | {GAME} (2027) | Jonin"
    desc = (f"{c['name']} ({num(c)}), a {c['card_type']} from Bandai's new {GAME}"
            + (f": {stats_line(c)}" if stats_line(c) else '') + f". {st_label}, with card text and traits.")
    rows = [('Number', num(c)), ('Card type', c['card_type'])]
    if c.get('rarity'):
        rows.append(('Rarity', c['rarity']))
    rows += [(lab, c[k]) for k, lab in STATS if c.get(k) is not None]
    if c.get('traits'):
        rows.append(('Traits', c['traits']))
    rows.append(('From', s['name']))
    dl = '<dl>' + ''.join(f'<dt>{e(k)}</dt><dd>{e(v)}</dd>' for k, v in rows) + '</dl>'
    src = (f'<a href="{e(c["source_url"])}" target="_blank" rel="noopener">{e(c.get("source_name") or "source")}</a>'
           if c.get('source_url') else e(c.get('source_name') or ''))
    more = [x for x in same_set if x['id'] != c['id']][:12]
    body = (f'<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/{SLUG}/">{GAME} (2027)</a> › '
            f'{e(c["name"])} {e(num(c))}</nav>\n'
            f'<div class="ncg-card"><div>{art(c, eager=True)}'
            + (f'<p class="mt" style="font-size:12px;margin-top:6px">{e(c.get("image_credit") or "")}</p>' if c.get('img') else '')
            + '</div><div>'
            f'<h1>{e(c["name"])} <span class="mt">{e(num(c))}</span></h1>{badge(c)}\n'
            f'<p class="ncg-warn">{e(st_note)}</p>\n'
            + (f'<h2>Card text</h2><div class="ncg-text"><p>{e(c["text"])}</p></div>\n' if c.get('text') else '')
            + dl + versions_html(c)
            + (f'<p class="mt">Source: {src}. Card text written in our own words.</p>' if src else '')
            + '</div></div>\n'
            + (B.sec_head(f'More from {e(s["name"])}') + '<div class="ncg-grid">' + ''.join(tile(x) for x in more) + '</div>\n' if more else '')
            + f'<p class="mt"><a href="/{SLUG}/">All revealed {GAME} cards</a> · <a href="{NEWS_HUB}">About the new game</a></p>\n')
    ld = B.ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'WebPage', 'name': title, 'description': desc, 'url': url},
        B.crumbs(('Naruto CCG cards', SITE + '/'), (f'{GAME} (2027)', f'{SITE}/{SLUG}/'), (f"{c['name']} {num(c)}", url))]})
    return head(title, desc, url, (SITE + c['img']) if c.get('img') else SITE + '/og.png', ld) + body + foot()


def char_cards(names, label):
    """New-game cards for one character page: the card name is one of the character's names or its short label
    (e.g. 'Gaara' for 'Gaara of the Desert'). Cards with only a base name match, so 'Naruto Uzumaki' finds them all."""
    want = {n.lower() for n in names} | {label.lower()}
    return [c for c in load()['cards'] if re.sub(r'\s*\(.*?\)\s*', ' ', c['name']).strip().lower() in want]


def char_row(names, label):
    """Section for the bottom of a vintage character page (David, Dec 18 2026: vintage stays first)."""
    d = load()
    sets = {s['id']: s for s in d['sets']}
    cs = sorted([c for c in char_cards(names, label) if c['set_id'] in sets],
                key=lambda c: (sets[c['set_id']]['sort'], c['number']))
    if not cs:
        return ''
    e = B.e
    return ('<section class="cgroup ncg-row" id="card-game-2027">' + CSS
            + B.sec_head(f'{e(label)} in the new {GAME} (2027)', f'{len(cs)} revealed so far')
            + f'<p class="mt">Bandai\'s new game launches June 25, 2027. It\'s a different game from the original CCG above. '
              f'<a href="/{SLUG}/">See every revealed card</a></p>'
            + '<div class="ncg-grid">' + ''.join(tile(c) for c in cs) + '</div></section>\n')


def home_band():
    """Banner under the homepage search box (David, Dec 16 2026). Stays visible while searching. PLACEHOLDER copy."""
    n = len(load()['cards'])
    if not n:
        return '<!--cgband--><!--/cgband-->'
    return ('<!--cgband--><a class="cgband" href="/card-game/" data-jt="cgband-click">'
            '<style>.cgband{display:flex;align-items:center;gap:12px;margin:10px 0 6px;padding:12px 16px;border-radius:12px;'
            'background:var(--acc,#E0603F);color:#1A0F02;text-decoration:none;font-size:15px;font-weight:600;'
            'box-shadow:0 4px 18px rgba(224,96,63,.28)}'
            '.cgband:hover{background:var(--acc2,#EC7A5C);color:#1A0F02}'
            '.cgband b{flex:none;display:inline-flex;align-items:center;justify-content:center;line-height:1;background:#1A0F02;color:var(--acc,#E0603F);font-size:11px;letter-spacing:.06em;padding:5px 9px;border-radius:99px}.cgband .cgt{flex:1;min-width:0;line-height:1.3}'
            '.cgband .cgn{flex:none;margin-left:auto;white-space:nowrap;font-weight:700}@media(max-width:600px){.cgband{gap:10px;padding:11px 14px;font-size:14px;margin-bottom:16px}.cgband .cgn{font-size:13px}}'
            '</style>'
            f'<b>NEW</b><span class="cgt">{GAME} (2027): see every revealed card so far</span><span class="cgn">{n} cards →</span></a><!--/cgband-->')


def build(write, root):
    """Writes /card-game/ and its card pages; removes pages for cards that are gone. Returns (files changed, urls)."""
    d = load()
    base = os.path.join(root, SLUG)
    if not d['cards'] and not d['sets']:
        return 0, []
    sets = {s['id']: s for s in d['sets']}
    cards = [c for c in d['cards'] if c['set_id'] in sets]
    d = {'sets': d['sets'], 'cards': sorted(cards, key=lambda c: (sets[c['set_id']]['sort'], c['number']))}
    changed = write(os.path.join(base, 'index.html'), index_page(d))
    urls = [f'{B.SITE}/{SLUG}/']
    keep = set()
    for c in d['cards']:
        sl = card_slug(c)
        keep.add(sl)
        same = [x for x in d['cards'] if x['set_id'] == c['set_id']]
        changed += write(os.path.join(base, sl, 'index.html'), card_page(c, sets[c['set_id']], same))
        urls.append(f'{B.SITE}/{SLUG}/{sl}/')
    import shutil
    for name in sorted(os.listdir(base)):
        if os.path.isdir(os.path.join(base, name)) and name not in keep:
            shutil.rmtree(os.path.join(base, name))
    return changed, urls


if __name__ == '__main__':
    if '--export' in sys.argv:
        export()
    else:
        print(__doc__)
