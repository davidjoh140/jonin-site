"""Build static, indexable pages for jonin.cards from public/cards.json.

Writes:
  public/card/<set>-<number>/index.html   one page per card
  public/set/<set>/index.html             one page per set (card list)
  public/articles/...                     articles from pipeline/articles/*.md (see articles_build.py)
  public/sitemap.xml, public/robots.txt
Output is deterministic (no timestamps), so the sync workflow only commits real changes.
Stale card/set folders (cards removed or renumbered) are deleted.
usage: python pipeline/build_pages.py
"""
import datetime, hashlib, html, json, os, re, shutil, sys
from urllib.parse import quote

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')
SITE = 'https://jonin.cards'
e = lambda s: html.escape(str(s or ''), quote=True)

PSA_POP = 'https://www.psacard.com/pop/tcg-cards/'
PSA = json.loads(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'psa_sets.json')).read())
# CGC's Naruto CCG pop report (feedback #25, Dec 4). One page for the whole game: CGC has no per-set links we can map yet.
CGC_POP = 'https://www.cgccards.com/population-report/tcg/naruto-ccg/80/'
SOLD = 'https://www.ebay.com/sch/i.html?LH_Sold=1&LH_Complete=1&_sop=13&_nkw='
NOT_KO = ' -kayou -mythos -proxy -custom -orica -fan'
# eBay Partner Network tracking (campaign 5339262225). Plan v2 step 2 (David, 2026-11-30): every eBay link's customid
# says where on the site the click came from, so EPN reports show which cards and spots earn.
# PLACEHOLDER format for David to review: jonin_<spot>_<card or product slug>, e.g. jonin_card-forsale_1-n-001.
# The same format is built in public/card-art.js, public/acct.js and public/home.js; keep them in step.
EPN_BASE = '&mkevt=1&mkcid=1&mkrid=711-53200-19255-0&campid=5339262225&toolid=10001&customid='


def epn(spot, key=''):
    tag = 'jonin_' + spot + ('_' + key if key else '')
    return EPN_BASE + re.sub(r'[^a-z0-9_-]+', '-', tag.lower()).strip('-')[:100]


EPN = epn('card-page')   # fallback tag for links with no better spot


def slug(c):
    return (c['s'] + '-' + c['n']).lower()


def set_slug(s):
    return s['id'].lower()


SYMV = '3'  # bump when symbol images change so browsers drop cached copies


_SYM_DIMS = {}


def sym_dims(url):
    """SEO plan 3.4: the symbol PNG's real width/height, read from public/symbols/, so the browser reserves its space
    (CSS still sets the shown height with width:auto). '' when the file isn't local."""
    if url not in _SYM_DIMS:
        _SYM_DIMS[url] = ''
        m = re.match(r'^https://jonin\.cards/(symbols/[\w.-]+\.png)$', url or '')
        p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', m.group(1)) if m else ''
        if p and os.path.exists(p):
            try:
                from PIL import Image
                with Image.open(p) as im:
                    _SYM_DIMS[url] = f' width="{im.width}" height="{im.height}"'
            except Exception:
                pass
    return _SYM_DIMS[url]


def sym_img(s):
    return (f'<img class="ssym" src="{e(s["symbol"])}?v={SYMV}" alt=""{sym_dims(s["symbol"])} loading="lazy">'
            if s.get('symbol') else '')


def sec_head(title_html, sub=''):
    """One section header for listing pages (SEO plan 3.3): the H2 holds only the heading; a count or note sits beside
    it in .shs, not inside the heading. title_html is already escaped."""
    return f'<div class="sh"><h2>{title_html}</h2>{f"<span class=\"shs\">{sub}</span>" if sub else ""}</div>'


# The one sentence that says which sales count (prices.py counts_as_sale_price, David 2026-11-29). Used wherever a
# page explains its prices, so every page says the same, true thing. Card Ladder imports go in approved without a
# hand check (David, Dec 1), so pages no longer say every sale is checked by hand.
SALES_RULE = ('Only completed sales count: final prices, accepted Best Offers and recorded private sales. '
              'Asking prices never do.')
WORTH_GUIDE = '/what-are-my-naruto-cards-worth/'
HOW_SALES = ' <a href="/help/#which-sales">How sales are counted</a>'   # SEO 4.2: links the rules page


def set_label(s):
    return 'Set ' + s['id'] if s.get('kind') == 'Main' else 'Promo' if s.get('kind') == 'Promo' else s['id']


def set_year(s):
    """Year as PSA prints it on the slab (from the PSA pop path), else the first year in the release date."""
    p = PSA.get(s['id'], '')
    if re.match(r'^\d{4}/', p):
        return p[:4]
    if s.get('kind') == 'Promo':
        return ''                     # promos span 2006–2013; no single year
    m = re.search(r'(19|20)\d\d', s.get('rel') or '')
    return m.group(0) if m else ''


def slab_set(s):
    """Set the way PSA labels it: 'Series 18: Fangs of the Snake', 'Tournament Pack 4', 'Untouchables Tin', 'Promo'."""
    if s.get('kind') == 'Main':
        return f"Series {s['id']}: {s['name']}"
    if s.get('kind') == 'Tin':
        return re.sub(r'\s*\(tin\)\s*$', '', s['name'], flags=re.I) + ' Tin'
    if s.get('kind') == 'Promo':
        return 'Promo'
    return s['name']


def slab_num(c):
    """'#N934' as on a PSA label (our N-934)."""
    return '#' + c['n'].replace('-', '')


def title_name(c, s):
    """Shorter card-page <title> wording (SEO audit 2026-11-30): slab_name without the 'Series 18: ' prefix,
    e.g. '2010 Naruto CCG Fangs of the Snake Sasuke Uchiha (State 2) #N934'. The page still shows slab_name."""
    y = set_year(s)
    st = s['name'] if s.get('kind') == 'Main' else slab_set(s)
    return f"{y + ' ' if y else ''}Naruto CCG {st} {c['name']} {slab_num(c)}"


def slab_name(c, s):
    """'2010 Naruto CCG Series 18: Fangs of the Snake Sasuke Uchiha (State 2) #N934', the PSA slab wording."""
    y = set_year(s)
    return f"{y + ' ' if y else ''}Naruto CCG {slab_set(s)} {c['name']} {slab_num(c)}"


def ver_words(c):
    """'Unlimited non-foil' from cards.json prv 'Normal · Unlimited' ('' if unknown)."""
    pv = (c.get('prv') or '').split(' · ')
    if len(pv) != 2:
        return ''
    pr, ed = pv
    return " ".join(w for w in (ed, 'non-foil' if pr == 'Normal' else pr.lower()) if w)   # one-edition cards: no edition word


def one_sale(c):
    """Week 1 trust stops (David, Dec 1): the free value rests on a single recorded sale, so it is shown as
    "last sold", never as a range or a typical value."""
    return bool(c.get('pr')) and (c.get('prn') or 0) == 1


LIMITED_SALES = 3   # 2-3 sales: the range shows, labelled "limited data" (Week 1 trust stops, Dec 1). PLACEHOLDER


def basis_text(c):
    """Plan v2 A08: what the free range is built on, e.g. 'from 5 sales, latest Nov 14'.
    One sale: 'only 1 recorded sale'; 2-3 sales add 'limited data' (Week 1 trust stops, Dec 1)."""
    n, d = c.get('prn') or 0, c.get('prd') or ''
    if not n:
        return ''
    if n == 1:
        return 'only 1 recorded sale'
    when = ''
    if d:
        try:
            when = ', latest ' + datetime.datetime.strptime(d, '%Y-%m-%d').strftime('%b %-d')
        except ValueError:
            pass
    return f"from {n} sales{when}" + (' · limited data' if n <= LIMITED_SALES else '')


def range_text(c):
    """Free price range '$190–$1,300', or 'last sold about $40' when it rests on one sale, or '' with no sales."""
    pr = c.get('pr')
    if not pr:
        return ''
    a, b = pr
    if one_sale(c):
        return f'last sold about {money(a)}'
    return f'about {money(a)}' if a == b else f'{money(a)}–{money(b)}'


def tile_price(c):
    """Short price line for card tiles: '$190–$1,300', or 'Last sold ~$40' for a one-sale card. Same rule as
    home.js band() so a card reads the same on every tile."""
    pr = c.get('pr')
    if not pr:
        return ''
    if one_sale(c):
        return f'Last sold ~{money(pr[0])}'
    return money(pr[0]) if pr[0] == pr[1] else f'{money(pr[0])}–{money(pr[1])}'


def graded_one(c):
    """The free graded headline rests on a single sale."""
    return bool(c.get('gh')) and (c.get('ghn') or 0) == 1


def graded_text(c):
    """Free graded headline value, e.g. '$500–$600' or 'last sold about $420', or '' when the card has no PSA sales.
    Raw and graded never mix (David, Dec 6 2026); the grade itself is c['ghg']."""
    gh = c.get('gh')
    if not gh:
        return ''
    a, b = gh
    if graded_one(c):
        return f'last sold about {money(a)}'
    return f'about {money(a)}' if a == b else f'{money(a)}–{money(b)}'


def graded_tile_price(c):
    """Tile line for a card with no raw sales but a graded headline: 'PSA 10 · $500–$600' (always labelled with the
    grade so it is never read as a raw price)."""
    gh = c.get('gh')
    if not gh:
        return ''
    v = f'Last sold ~{money(gh[0])}' if graded_one(c) else (money(gh[0]) if gh[0] == gh[1] else f'{money(gh[0])}–{money(gh[1])}')
    return f'{c.get("ghg") or "Graded"} · {v}'


def top_caption(c, rank=None, exact=True):
    """Caption for tiles ranked by highest verified sale: what was ranked, so the order is visible (Week 1 trust stops,
    Dec 1). '#2 · Top sale $200+ · PSA 10 · Nov 2026'. Exact price only where the most-valuable pages already reveal it
    (top[4]) and only when exact=True; a row that mixes exact prices and bands reads out of order, so set highlights
    pass exact=False and show bands only."""
    t = c.get('top') or []
    if len(t) < 4:
        return ''
    val = money(t[4]) if exact and len(t) > 4 and t[4] else (BANDS[t[1]] if 0 <= t[1] < len(BANDS) else '')
    grade = (t[2] or '').split(' · ')[-1] if t[2] else ''
    when = ''
    try:
        x = datetime.date.fromisoformat(t[3][:10])
        when = x.strftime('%b %Y')
    except Exception:
        pass
    return (f'#{rank} · ' if rank else '') + 'Top sale ' + ' · '.join(p for p in (val, grade, when) if p)


def sold(q, kind, c=None):
    extra = ' (psa,bgs,cgc,sgc)' if kind == 'slab' else ' -psa -bgs -cgc -sgc'
    return SOLD + quote('naruto ' + q + extra + NOT_KO) + epn('card-soldsearch-' + kind, slug(c) if c else '')


def card_q(c):
    m = re.search(r'\d+', c['n'])
    return '"' + re.sub(r'\s*\[.*\]', '', c['name']) + '" ' + (m.group(0) if m else '')


IG_URL = 'https://www.instagram.com/jonin.cards/'
FB_URL = 'https://www.facebook.com/profile.php?id=61597031673883'
# SEO 4.5 (David, Dec 1): guides and news are credited to David (first name only), linked to the About page.
AUTHOR = {'@type': 'Person', 'name': 'David', 'url': 'https://jonin.cards/about/'}
IG_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.3" cy="6.7" r="1.3" fill="currentColor"/></svg>'
IG_HEADER = '<a class="igf" href="https://www.instagram.com/jonin.cards/" target="_blank" rel="noopener" aria-label="Follow Jonin on Instagram"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.3" cy="6.7" r="1.3" fill="currentColor"/></svg><span>Follow<span class="h"> @jonin.cards</span></span></a><a class="dcf" href="https://discord.gg/begadan33w" target="_blank" rel="noopener" aria-label="Join the Jonin Discord" data-jt="discord-click" data-jt-placement="header"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#5865F2"/><path fill="#fff" transform="translate(2.4 2.2) scale(.8)" d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-4.5 3.5V17H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm4 5.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zm6 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z"/></svg></a><a class="fbf" href="https://www.facebook.com/profile.php?id=61597031673883" target="_blank" rel="noopener" aria-label="Follow Jonin on Facebook"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#1877F2"/><path fill="#fff" d="M13.4 23.9v-8.3h2.8l.4-3.3h-3.2v-2.1c0-.9.3-1.6 1.6-1.6h1.7V5.7c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.4H7.2v3.3H10v8.2a12 12 0 0 0 3.4.1z"/></svg></a><a class="sell" href="/sell/">Sell your cards</a><span class="acct" id="acct" data-auto></span><script src="/acct.js?v={acctv}"></script>'
DISCORD_URL = 'https://discord.gg/begadan33w'   # public Jonin server invite (lands in #welcome), never expires, no roles (same as email_brand.json). Not the founders-only invite.
# Step 5 of the Discord growth list (David, Dec 2 2026): Join the Discord beside Instagram in every footer. PLACEHOLDER wording.
IG_FOOT = '<div class="igrow"><a class="igbtn" href="https://www.instagram.com/jonin.cards/" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.3" cy="6.7" r="1.3" fill="currentColor"/></svg><span>Follow <b class="h">@jonin.cards</b></span></a><a class="igbtn dcbtn" href="https://discord.gg/begadan33w" target="_blank" rel="noopener" data-jt="discord-click" data-jt-placement="footer"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-4.5 3.5V17H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm4 5.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zm6 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z"/></svg><span>Join the <b class="h">Discord</b></span></a><a class="igbtn fbbtn" href="https://www.facebook.com/profile.php?id=61597031673883" target="_blank" rel="noopener" data-jt="facebook-click" data-jt-placement="footer"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.4 23.9v-8.3h2.8l.4-3.3h-3.2v-2.1c0-.9.3-1.6 1.6-1.6h1.7V5.7c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.4H7.2v3.3H10v8.2a12 12 0 0 0 3.4.1z"/></svg><span>Follow on <b class="h">Facebook</b></span></a><span>New finds and top sales on Instagram · free card alerts on Discord.</span></div>'

IG_END = ('<div class="igend"><p>Get Naruto CCG news and top sales in your feed.</p>'
          f'<a class="igbtn" href="{IG_URL}" target="_blank" rel="noopener">{IG_SVG}<span>Follow <b class="h">@jonin.cards</b></span></a></div>\n')

HEAD = '''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="{url}">
<link rel="icon" href="/favicon-32.png" sizes="32x32"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="theme-color" content="#15120F">
<meta property="og:type" content="website"><meta property="og:site_name" content="Jonin">
<meta property="og:title" content="{title}"><meta property="og:description" content="{desc}">
<meta property="og:image" content="{img}"><meta property="og:url" content="{url}">
<meta name="twitter:card" content="{tw}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Baloo+2:wght@700;800&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/pages.css?v={cssv}"><link rel="stylesheet" href="/themes.css?v=3"><link rel="stylesheet" href="/prem.css?v={premv}"><script src="/theme.js?v=12"></script>
{ld}
</head>
<body>
<header><div class="hw"><a class="logo" href="/" aria-label="Jonin home"><span class="jc" aria-hidden="true"><i></i><i><b>J</b></i></span><span aria-hidden="true">JONIN</span></a>
<nav><a href="/">Cards</a><a href="/sets/">Sets</a><a href="/characters/">Characters</a><div class="pxm"><a href="/price-guide/">Prices</a><div class="pxd"><div class="pxb"><a href="/price-guide/">Price guide</a><a href="/report-sale/">Report a sale</a></div></div></div><a class="fsn" href="/slabs/">For sale<b class="fsn-n" hidden></b></a><a href="/lists/">Rankings</a><a href="/sealed/">Sealed</a><a class="nvn" href="/news/">News</a><div class="pxm"><a href="/articles/">Guides</a><div class="pxd"><div class="pxb"><a href="/articles/">All guides</a><a href="/news/">News</a></div></div></div><div class="pn"><a class="pnb" href="/club/">Jonin Club</a><div class="pdd"><div class="scr"><i class="rod"></i><div class="paper"><div class="in"><div class="pad"><p class="pdh">Free with a Jonin account</p><ul><li>Alerts for the cards you&#39;re hunting, on the site, by Discord DM or by email</li><li>Alt Art /20 sniper: a ping the moment a limited alt art is listed</li><li>Buy and sell posts from the Naruto CCG marketplaces</li><li>Average sold price and an estimate for every version</li><li>Every sale, by edition, foil and grade</li><li>Collection value and spreadsheet export</li></ul><a class="go" href="/club/">See what’s free →</a></div></div></div><i class="rod"></i></div></div></div></nav>{igh}</div></header>
<main>
'''
FOOT = '''</main>
<footer>{igf}Jonin is a fan-made database for the original Bandai Naruto Collectible Card Game (2006–2013) and Bandai's new Naruto Card Game (2027). Not affiliated with Bandai, Shueisha or Masashi Kishimoto. As an eBay Partner, Jonin may be compensated if you make a purchase (#ad). <span class="flinks"><a href="/sets/">Sets</a> · <a href="/characters/">Characters</a> · <a href="/price-guide/">Prices</a> · <a href="/top-100/">Top 100</a> · <a href="/lists/">Rankings</a> · <a href="/sealed/">Sealed</a> · <a href="/news/">News</a> · <a href="/articles/">Guides</a> · <a href="/club/">Jonin Club</a> · <a href="/sell/">Sell your cards</a> · <a href="/about/">About</a> · <a href="/help/">How Jonin works</a> · <a href="/updates/">What’s new</a> · <a href="/privacy/">Privacy</a> · <a href="/terms/">Terms</a></span></footer>
<script src="/feedback.js?v={fbv}" defer></script>
<script src="/whatsnew.js?v={wnv}" defer></script>
</body></html>
'''.replace('{igf}', IG_FOOT)


def newbie(where):
    """'New to Jonin?' box for first-time visitors, who mostly land on card, character and set pages from Google.
    theme.js hides it for signed-in members. PLACEHOLDER copy for David to edit."""
    return (f'<aside class="newbie" data-newbie hidden><div><b>New to Jonin?</b> '
            'A free database of every card in the original Bandai Naruto CCG (2006–2013). '
            'Make a free account to track your collection and slabs, see your set completion and vote for the coolest cards.</div>'
            f'<p class="btns"><a class="primary" href="/#signup" data-jt="signup-click" data-jt-from="{where}">Sign up free</a>'
            '<a class="ghostbtn" href="/sets/">Browse every set</a></p></aside>\n')


def drop_canonical(page):
    """Remove the canonical tag from a built page (noindex pages: one signal, not two that disagree)."""
    return re.sub(r'<link rel="canonical" href="[^"]*">\n?', '', page, count=1)


def ld_json(obj):
    return '<script type="application/ld+json">' + json.dumps(obj, ensure_ascii=False).replace('</', '<\\/') + '</script>'


def crumbs(*items):
    """BreadcrumbList structured data: items are (name, url) pairs, last one is the page itself."""
    return {'@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': u} for i, (n, u) in enumerate(items)]}


def money(v):
    return '$' + (f'{round(v):,}' if v >= 100 else (f'{v:.2f}'.removesuffix('.00')))


SETS_BY_ID = {}
BANDS = ['Under $10', '$10–50', '$50–200', '$200+']   # replaced by cards.json "bands" in main()


_CARD_SALES = None


def card_sales(c):
    """The card's newest approved sales from pipeline/card_recent_sales.json (export_cards.py), newest first."""
    global _CARD_SALES
    if _CARD_SALES is None:
        f = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'card_recent_sales.json')
        _CARD_SALES = json.load(open(f)) if os.path.isfile(f) else {}
    return _CARD_SALES.get(c['s'] + ':' + c['n']) or []


def sale_date(d):
    try:
        import datetime
        x = datetime.date.fromisoformat(d[:10])
        return f'{x.strftime("%b")} {x.day}, {x.year}'
    except Exception:
        return d or ''


_GRADE_RANGES = None


def grade_ranges(c):
    """{edition: {grade: [lo, hi, n]}} from pipeline/card_grade_ranges.json (export_cards.grade_ranges), or {}."""
    global _GRADE_RANGES
    if _GRADE_RANGES is None:
        f = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'card_grade_ranges.json')
        _GRADE_RANGES = json.load(open(f)) if os.path.isfile(f) else {}
    return _GRADE_RANGES.get(c['s'] + ':' + c['n']) or {}


def grade_ranges_attr(c):
    """Rough sold band per grade as a data attribute for card-art.js's grade tiles."""
    g = grade_ranges(c)
    return f' data-sold="{e(json.dumps(g, separators=(",", ":")))}"' if g else ''


_CARD_HISTORY = None


def card_history(c):
    """{"v": version label, "s": [[date, price], ...]} from pipeline/card_price_history.json (export_cards.py)."""
    global _CARD_HISTORY
    if _CARD_HISTORY is None:
        f = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'card_price_history.json')
        _CARD_HISTORY = json.load(open(f)) if os.path.isfile(f) else {}
    return _CARD_HISTORY.get(c['s'] + ':' + c['n'])


def history_block(c):
    """Price history chart (David, 2026-11-27): every sale of the card's most-sold version over time, drawn as a
    static SVG so Google sees it. One series, so no legend (the heading names the version). Dots carry a native
    hover tooltip; the numbers are also in a table under the chart. PLACEHOLDER: shown to everyone, 3+ sales."""
    h = card_history(c)
    if not h:
        return ''
    # Raw and graded kept apart (David, Dec 6 2026): one chart per line (raw, then each grade), never one mixed line.
    lines = h.get('l') or ([{'v': h['v'], 's': h['s']}] if h.get('s') else [])
    return ''.join(price_chart(l['s'], f'Price history of {c["name"]} {c["n"]}, {l["v"]}', l['v'])
                   for l in lines if len(l.get('s') or []) >= 2)


def price_chart(series, what, sub):
    """Static price history chart (shared by card and sealed pages): series = [[date, price], ...] oldest first."""
    import datetime
    pts = [(datetime.date.fromisoformat(d), float(p)) for d, p in series]
    d0, d1 = pts[0][0], pts[-1][0]
    span = max((d1 - d0).days, 1)
    lo, hi = min(p for _, p in pts), max(p for _, p in pts)
    lo = 0 if lo < hi * 0.4 else lo * 0.85
    hi = hi * 1.1 if hi > lo else lo + 1
    import math
    raw = (hi - lo) / 3
    mag = 10 ** math.floor(math.log10(raw))
    step = next(m * mag for m in (1, 2, 2.5, 5, 10) if m * mag >= raw)   # clean axis steps ($25, $50, $100…)
    lo = math.floor(lo / step) * step
    hi = lo + step * 3
    while hi < max(p for _, p in pts):
        hi += step
    n_ticks = round((hi - lo) / step)
    # Positions are percentages of the plot area, so the chart stretches to any width while labels stay normal text
    # and dots stay round (they're HTML, the line is an SVG with a non-scaling stroke).
    def X(d):
        return ((d - d0).days / span * 100) if d1 != d0 else 50
    def Y(p):
        return (1 - (p - lo) / (hi - lo)) * 100
    grid = ''.join(f'<i class="phg" style="top:{Y(lo + step * i):.2f}%"><b>{money(lo + step * i)}</b></i>' for i in range(n_ticks + 1))
    xl = (f'<span class="phx" style="left:0">{e(sale_date(d0.isoformat()))}</span>'
          + (f'<span class="phx" style="right:0">{e(sale_date(d1.isoformat()))}</span>' if d1 != d0 else ''))
    days = {}
    for d, p in pts:
        days.setdefault(d, []).append(p)
    path = 'M' + ' L'.join(f'{X(d):.2f},{Y(sum(v) / len(v)):.2f}' for d, v in sorted(days.items()))
    dots = ''.join(f'<span class="phd" style="left:{X(d):.2f}%;top:{Y(p):.2f}%" title="{e(sale_date(d.isoformat()))} · {money(p)}"></span>'
                   for d, p in pts)
    rows = ''.join(f'<tr><td>{e(sale_date(d.isoformat()))}</td><td>{money(p)}</td></tr>' for d, p in reversed(pts))
    label = f'{what}: {len(pts)} sales from {sale_date(d0.isoformat())} to {sale_date(d1.isoformat())}'
    return (f'<section class="ph"><h3>Price history<span>{e(sub)} · {len(pts)} sales</span></h3>'
            f'<div class="phc" role="img" aria-label="{e(label)}"><div class="php">{grid}'
            f'<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="{path}" class="phl"/></svg>{dots}</div>{xl}</div>'
            f'<details class="phn"><summary>See the numbers</summary><table><tr><th>Sold</th><th>Price</th></tr>{rows}</table></details></section>')


GRADE_RE = re.compile(r'^(Raw|PSA|BGS|CGC|SGC|TAG)\b')


def recent_block(c):
    """Recent sales built into the page (David, 2026-11-27) so Google sees real prices. Same markup acct.js uses:
    signed-in members get it swapped for their 10, Jonin Club for the full breakdown."""
    rs = card_sales(c)
    if not rs:
        return ''
    rows = ''
    for p, v, d, u, src in rs:
        ebay = u.startswith('https://') and 'ebay.com' in u
        href = u + ('&' if '?' in u else '?') + epn('card-sold', slug(c)).lstrip('&') if ebay else u
        tag = (f'a class="pvsr pvfr" href="{e(href)}" target="_blank" rel="{"sponsored " if ebay else ""}noopener"'
               if u.startswith('https://') else 'span class="pvsr pvfr"')
        parts = (v or '').split(' · ')
        gr = parts.pop() if parts and GRADE_RE.match(parts[-1]) else ''
        gold = ' gold' if gr in ('PSA 10', 'BGS 10') else ''
        ty = (e(' · '.join(parts)) or ('' if gr else 'Sale')) + (f' <span class="gb{gold}{" raw" if gr == "Raw" else ""}">{e(gr)}</span>' if gr else '')
        rows += (f'<{tag}><span>{e(sale_date(d))}</span><span class="pvty">{ty}</span><b>{money(p)}</b>'
                 f'<span class="pvl">{"eBay ↗" if ebay else ""}</span></{tag.split()[0]}>')
    more = ('<a class="pxlock" href="/#signup" data-jt="signup-click" data-jt-from="recent-sales">'
            '<span>See more recent sales</span><b>Sign in free →</b></a>') if len(rs) >= 5 else ''
    return f'<div class="pxfree" data-static><h4 class="pxfh">Recent sales</h4><div class="pvsl">{rows}</div>{more}</div>'


def known_rar(c):
    """Rarity is shown only when it's known (audit fix 2026-11-27: 14 cards said "Rarity: Unknown")."""
    return bool(c.get('r')) and c['r'] != 'Unknown'


def rar_word(c):
    return f"{c['r']} " if known_rar(c) else ''





sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from settings import MOST_VALUABLE_CHARACTERS, MOST_VALUABLE_TOP, MOST_VALUABLE_OVERALL_TOP, MOST_VALUABLE_MIN_CARDS, CHARACTER_EXTRA_NAMES, FEATURED_CHARACTERS
from settings import STRIP_FOIL_CHARACTERS, STRIP_HOME_N, STRIP_PAGE_N, STRIP_HOME_MIN
from settings import PRICE_BAND_CUTOFFS
import articles_build as AB
import lists_build as LB
import top100 as T100
import reports as RP
import market_week as MW
import value_pages as VP
import sealed_pages as SP
import card_game as CG   # Bandai's new 2027 Naruto Card Game, own tables and pages (David, Dec 16 2026)
import sets_build as SB
import titles as T
featured_in = lambda c: AB.featured_in(c)

NOTES = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'character_notes.json')
AFFILIATIONS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'character_affiliations.json')
CHAR_ART = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'char_art.json')
RANK = {'Alt Art /20': -1, 'Super Rare': 0, 'Promo': 1, 'Rare': 2, 'Uncommon': 3, 'Starter': 4, 'Common': 5}


# Listing strips (plan v2 "Listings across the site"): build_pages writes the section, public/strips.js fills it from
# strip_listings() (db/060). STRIP_MV / STRIP_FOIL are filled in main(): cards on any Most valuable list, and cards of
# the STRIP_FOIL_CHARACTERS (their prism/spiral/diamond/wavy foil copies count as notable).
STRIP_MV, STRIP_FOIL = set(), set()


def card_key(c):
    return c['s'] + ':' + c['n']


def listing_strip(spot, key, cards, order='mixed', n=STRIP_PAGE_N, q='naruto ccg', heading='For sale now', sub='',
                  rare=False, min_price=0):
    """A <section> strips.js fills with live eBay listings for these cards. Empty strips remove themselves."""
    keys = list(dict.fromkeys(card_key(c) for c in cards))
    if not keys and not rare:
        return ''
    mv = ','.join(k for k in keys if k in STRIP_MV) if not rare else ','.join(sorted(STRIP_MV))
    foil = ','.join(k for k in keys if k in STRIP_FOIL)
    sub_html = f' <span>{e(sub)}</span>' if sub else ''
    return (f'<section class="lstrip" hidden data-spot="{e(spot)}" data-key="{e(key)}" data-order="{order}" data-n="{n}"'
            f' data-q="{e(q)}" data-cards="{e(",".join(keys))}" data-mv="{e(mv)}" data-foil="{e(foil)}"'
            + (' data-rare="1"' if rare else '') + (f' data-min="{min_price}"' if min_price else '')
            + f'><h2>{e(heading)}{sub_html}</h2></section>'
            f'<script src="/strips.js?v={file_version("strips.js")}" defer></script>\n')


def base_name(n):
    return re.sub(r'\s*\(.*?\)\s*', ' ', n).strip()


def load_chars():
    """The character list is the homepage's QUICK list (label, 'char:Name|Alias'), so the sidebar,
    the faces in public/chars/ and these pages always agree."""
    src = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
    m = re.search(r'const QUICK=(\[.*?\]);', src)
    out = []
    for label, q in json.loads(m.group(1).replace("'", '"')) if m else []:
        if q.startswith('char:'):
            names = q[5:].split('|')
            slug = re.sub(r'[^a-z0-9]+', '-', label.lower()).strip('-')
            out.append({'label': label, 'name': names[0], 'names': names, 'slug': slug,
                        'extra': CHARACTER_EXTRA_NAMES.get(slug, [])})
    return out


def char_cards(ch, cards):
    want, exact = set(ch['names']), set(ch.get('extra') or [])
    return [c for c in cards if any(x.strip() in exact or base_name(x) in want for x in re.split(r'\s*&\s*', c['name']))]


# First card / first Super Rare per character (David, Dec 6 2026). PLACEHOLDER rule he OK'd: Ninja cards only, from main
# sets, tournament packs and tins (promos left out); the earliest set in release order, then the lowest card number.
# Only single-character cards count (David, Dec 6): cards like "Kakashi Hatake & Might Guy" are skipped.
FIRST_KINDS = ('Main', 'Tournament pack', 'Tin')
FIRSTS = {}   # filled in main(): card key -> [(character, 'card' | 'sr' | 'both')]


def char_firsts(cs, sets_by_id):
    """(first card, first Super Rare or None) for one character's cards, which come in set order then card order."""
    ok = [c for c in cs if c.get('t') == 'Ninja' and '&' not in c['name'] and (sets_by_id.get(c['s']) or {}).get('kind') in FIRST_KINDS]
    return (ok[0] if ok else None), next((c for c in ok if c.get('r') == 'Super Rare'), None)


def firsts_badges(c):
    """Card page: 'Naruto's first card' / 'first Super Rare' outline badges, linking to the character page's Firsts."""
    words = {'card': 'first card', 'sr': 'first Super Rare', 'both': 'first card and first Super Rare'}
    out = ''.join(f'<a class="fbadge" href="/character/{ch["slug"]}/#firsts">{e(ch["label"])}’s {words[k]}</a>'
                  for ch, k in FIRSTS.get(c['s'] + ':' + c['n'], []))
    return f'<p class="fbadges">{out}</p>' if out else ''


def char_of(x, chars_by_name):
    """The character a card-name part belongs to: an exact extra name first (e.g. "Susano'o (Sasuke)"), then its base name."""
    return chars_by_name.get(x.strip()) or chars_by_name.get(base_name(x))


def char_links_for(c, chars_by_name):
    seen, out = set(), []
    for x in re.split(r'\s*&\s*', c['name']):
        ch = char_of(x, chars_by_name)
        if ch and ch['slug'] not in seen:
            seen.add(ch['slug'])
            out.append(f'<a href="/character/{ch["slug"]}/">{e(ch["name"])}</a>')
    return ', '.join(out)


def year(rel):
    m = re.search(r'(19|20)\d\d', rel or '')
    return m.group(0) if m else ''


def card_alt(c, s):
    """Image description for Google Images: name, number, set, rarity and year, e.g.
    'Kakashi Hatake N-011 Naruto CCG card, The Path to Hokage (Uncommon, Bandai 2006)'."""
    y = year(s.get('rel'))
    bits = ', '.join(x for x in (c.get('r') if c.get('r') not in (None, '', 'Unknown') else '', ('Bandai ' + y) if y else 'Bandai') if x)
    return f"{c['name']} {c['n']} Naruto CCG card, {s['name']} ({bits})"


def tile(c, s):
    img = (f'<img loading="lazy" decoding="async" src="{e(c.get("th") or c["img"])}" alt="{e(card_alt(c, s))}" width="750" height="1050">'
           if re.match(r'^https://', c.get('img') or '') else f'<span class="noimg sm"><b>{e(c["n"])}</b></span>')
    return (f'<a class="tile" href="/card/{slug(c)}/" data-card="{e(c["s"] + ":" + c["n"])}">{img}<span class="tt">{e(c["name"])}</span>'
            f'<span class="tn stag">{sym_img(s)}{e(s["name"])}</span><span class="tn">{e(c["n"])} · {e(c["r"])}</span></a>')


def char_page(ch, cs, sets_by_id, chars, notes):
    url = f'{SITE}/character/{ch["slug"]}/'
    n = len(cs)
    in_sets = [sid for sid in sets_by_id if any(c['s'] == sid for c in cs)]
    main_sets = [sid for sid in in_sets if sets_by_id[sid].get('kind') == 'Main']
    first, last = (sets_by_id[main_sets[0]], sets_by_id[main_sets[-1]]) if main_sets else (None, None)
    rc = {}
    for c in cs:
        rc[c['r']] = rc.get(c['r'], 0) + 1
    rar = ', '.join(f'{rc[r]} {r}{"s" if rc[r] > 1 and r not in ("Common", "Uncommon", "Alt Art /20") else ""}'
                    for r in sorted(rc, key=lambda r: RANK.get(r, 9)) if r != 'Unknown')
    title = f"{ch['name']} Cards – All {n} Naruto CCG Cards | Jonin"
    span = (f" from {first['name']} ({year(first.get('rel'))}) to {last['name']} ({year(last.get('rel'))})"
            if first and last and first is not last else f" in {first['name']}" if first else '')
    desc = (f"Every {ch['name']} card in the original Bandai Naruto CCG: {n} cards across {len(in_sets)} sets{span}. "
            f"Rarities, printings, foils and 1st Editions.")
    intro = (f"{e(ch['name'])} appears on {n} card{'s' if n != 1 else ''} in the original Bandai Naruto CCG, "
             f"across {len(in_sets)} set{'s' if len(in_sets) != 1 else ''}{e(span)}"
             + (f": {e(rar)}." if rar else '.'))
    note = notes.get(ch['slug'], '').strip()
    facts = [('Cards', str(n)), ('Sets', str(len(in_sets)))]
    fc, fsr = char_firsts(cs, sets_by_id)
    if fc:
        facts.append(('First card', f'<a href="/card/{slug(fc)}/">{e(fc["name"])} {e(fc["n"])}</a> · {e(sets_by_id[fc["s"]]["name"])}'))
    if fsr:
        facts.append(('First Super Rare', f'<a href="/card/{slug(fsr)}/">{e(fsr["name"])} {e(fsr["n"])}</a> · {e(sets_by_id[fsr["s"]]["name"])}'))
    firsts = ''
    if fc:
        if fsr is fc:
            ftiles = f'<div class="ftile"><p class="flab">First card and first Super Rare</p>{tile(fc, sets_by_id[fc["s"]])}</div>'
            fline = f'{e(ch["label"])} debuted on a Super Rare: the same card is both.'
        else:
            ftiles = (f'<div class="ftile"><p class="flab">First card</p>{tile(fc, sets_by_id[fc["s"]])}</div>'
                      + (f'<div class="ftile"><p class="flab">First Super Rare</p>{tile(fsr, sets_by_id[fsr["s"]])}</div>' if fsr else ''))
            fline = '' if fsr else f'No {e(ch["label"])} Super Rare was printed in the main sets, tournament packs or tins.'
        firsts = (f'<section class="cgroup firsts" id="firsts">{sec_head(f"{e(ch['label'])}’s firsts", "Earliest set, lowest card number")}'
                  f'<div class="grid fgrid">{ftiles}</div>{f"<p class=mt>{fline}</p>" if fline else ""}'
                  + guide_line('naruto-ccg-first-cards', 'Every main character’s first card') + '</section>')
    if len(ch['names']) > 1:
        facts.append(('Also printed as', e(', '.join(ch['names'][1:]))))
    key = sorted([c for c in cs if c['r'] in ('Alt Art /20', 'Super Rare', 'Promo')],
                 key=lambda c: (-(c.get('pb') if c.get('pb') is not None else -1), RANK.get(c['r'], 9)))[:8] if n >= 15 else []
    groups = ''.join(
        '<section class="cgroup">' + sec_head(f'<a href="/set/{set_slug(sets_by_id[sid])}/">{sym_img(sets_by_id[sid])}{e(sets_by_id[sid]["name"])}</a>',
                                              f'{e(set_label(sets_by_id[sid]))}{" · " + e(year(sets_by_id[sid].get("rel"))) if sets_by_id[sid].get("rel") else ""}')
        +         f'<div class="grid">{"".join(tile(c, sets_by_id[sid]) for c in cs if c["s"] == sid)}</div></section>'
        for sid in in_sets)
    art = f'/char-art/{ch["slug"]}.webp'
    CG.setup(sys.modules[__name__])
    ncg_row = CG.char_row(ch['names'], ch['label'])   # new 2027 game cards, below the vintage ones (David, Dec 18 2026)
    mvlink = (f'<a class="ghostbtn" href="/character/{ch["slug"]}/most-valuable/">💰 Most valuable {e(ch["label"])} cards</a>'
              if ch.get('mv') else '') + (f'<a class="ghostbtn" href="/character/{ch["slug"]}/most-popular/">⭐ Most popular {e(ch["label"])} cards</a>'
              if ch.get('pop') else '')
    others = ''.join(f'<a class="chip" href="/character/{o["slug"]}/"><img src="/chars/{o["slug"]}.webp" alt="" width="24" height="24" loading="lazy">{e(o["label"])}</a>'
                     for o in chars if o is not ch)
    body = f'''<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/characters/">Characters</a> › {e(ch["name"])}</nav>
<section class="sethead charhead"><img class="hero" src="{art}" alt="{e(ch["name"])} in action, from a Naruto CCG card" width="480" height="360">
<h1>{e(ch["name"])} cards</h1>
<p class="lede">{intro}</p>
{f'<p class="lede">{e(note)}</p>' if note else ''}
<dl class="inline">{''.join(f'<dt>{k}</dt><dd>{v}</dd>' for k, v in facts)}</dl>
<p class="btns"><a class="primary" href="/#quick={quote('char:' + '|'.join(ch['names']))}">Browse and filter {e(ch['label'])} cards</a>{mvlink}</p></section>
{firsts}
<section class="spx" id="set-progress" data-char="{ch['slug']}" data-total="{n}" data-what="{e(ch['label'])} collection" data-add="/#quick={quote('char:' + '|'.join(ch['names']))}" aria-live="polite"></section>
<section class="votetop" id="vote-top" data-character="{ch['slug']}" data-name="{e(ch['label'])}">{sec_head(f"Coolest {e(ch['label'])} cards", 'Top 3, voted by collectors')}
<p class="mt vxp">Your first vote on {e(ch['label'])} earns scrolls. <a href="/missions/">See all missions</a></p><p class="vbar" id="vote-bar"></p><p class="vnote" id="vote-note"></p><div class="grid" id="vote-grid"></div><p class="vtoast" id="vote-toast" role="status" hidden></p></section>
{listing_strip('character-strip', ch['slug'], cs, q='naruto ccg ' + ch['name'], heading=ch['label'] + ' cards for sale now')}{f'<section class="cgroup">{sec_head("Key cards", "Super Rares and promos")}<div class="grid">{"".join(tile(c, sets_by_id[c["s"]]) for c in key)}</div></section>' if key else ''}
{groups}
{ncg_row}<section class="others">{sec_head(f"{e(ch['label'])} card values")}<p class="mt">{char_value_line(ch)}</p></section>
<section class="others"><h2>More characters</h2><div class="chips">{others}</div></section>
{newbie('character')}<script src="/vote.js?v={file_version('vote.js')}" defer></script>
<script src="/set-progress.js?v={file_version('set-progress.js')}" defer></script>
<script src="/tile-qa.js?v={file_version('tile-qa.js')}" defer></script>
'''
    img = next((c['img'] for c in key + cs if re.match(r'^https://', c.get('img') or '')), SITE + '/og.png')
    ld = ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'CollectionPage', 'name': title, 'description': desc, 'url': url, 'image': img,
         'about': {'@type': 'Thing', 'name': ch['name']}},
        crumbs(('Naruto CCG cards', SITE + '/'), ('Characters', SITE + '/characters/'), (ch['name'], url))]})
    return HEAD.format(title=e(title), desc=e(desc), url=url, img=e(img), tw='summary_large_image', ld=ld) + body + FOOT


def char_value_line(ch):
    """Character page -> the pages that answer "what are my <character> cards worth" (SEO plan 3.5)."""
    li = ([f'<a href="/character/{ch["slug"]}/most-valuable/">Most valuable {e(ch["label"])} cards, by highest recorded sale</a>']
          if ch.get('mv') else [])
    li += ['<a href="/price-guide/">Naruto CCG price guide</a>', f'<a href="{WORTH_GUIDE}">How to tell what your cards are worth</a>']
    return ' · '.join(li)


def mv_live(cs):
    """A character's most-valuable list is live once MOST_VALUABLE_MIN_CARDS of their cards have a sale."""
    return sum(1 for c in cs if c.get('top')) >= MOST_VALUABLE_MIN_CARDS


def most_valuable(cs, top=MOST_VALUABLE_TOP):
    """A character's cards ranked by their single highest sale. Each card appears once (its best-selling
    version), so a card and its foil can't both take spots."""
    return sorted([c for c in cs if c.get('top')], key=lambda c: c['top'][0])[:top]


_SLAB_TILES = None


def slab_tiles():
    """pipeline/slab_tiles.json: which sale photos were flattened (slab_tiles.py)."""
    global _SLAB_TILES
    if _SLAB_TILES is None:
        p = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'slab_tiles.json')
        _SLAB_TILES = json.load(open(p)) if os.path.isfile(p) else {}
    return _SLAB_TILES


def sale_photo(c):
    """Photo of the copy that set the card's top sale (its slab), when we have one. Slab photos where no
    slab could be cleanly cropped and flattened ('noslab'), or that David hasn't OK'd yet ('check'), aren't used,
    so lists stay uniform: the card scan shows instead."""
    t = c.get('top') or []
    ph = t[7] if len(t) > 7 and re.match(r'^https://', t[7] or '') else ''
    if ph and slab_tiles().get(ph.rsplit('/', 1)[-1], {}).get('status') in ('noslab', 'check'):
        return ''
    return ph


def mv_art(c, eager=False):
    """Most-valuable lists show the actual sold copy (the slab) when we have its photo, else the card scan."""
    load = 'eager' if eager else 'lazy'
    ph, ver = sale_photo(c), c['top'][2] if c.get('top') else ''
    if ph:
        return (f'<img class="slab" loading="{load}" src="{e(ph)}" alt="{e(c["name"])} {e(c["n"])} {e(ver)} Naruto card, the copy that sold" '
                f'width="600" height="1000">')
    if re.match(r'^https://', c.get('img') or ''):
        return f'<img loading="{load}" src="{e(c["img"])}" alt="{e(c["name"])} {e(c["n"])} Naruto CCG card" width="750" height="1050">'
    return f'<span class="noimg sm"><b>{e(c["n"])}</b></span>'


def recent_html(c):
    """Other recent sales of a top-list card (newest first), under its top sale."""
    rs = c.get('rs') or []
    if not rs:
        return ''
    li = ''.join(f'<li><b>{money(p)}</b><span>{e(v) or "—"}</span><span class="mt">{e(d)}{AB.sale_link(u, src)}</span></li>'
                 for p, v, d, u, src in rs)
    return f'<div class="mvrs"><h3>Recent sales</h3><ul>{li}</ul></div>'


def slab_ld(c, name_for):
    """ImageObject for Google Images: the photo of the copy that set the card's top sale."""
    ph = sale_photo(c)
    if not ph:
        return None
    t = c['top']
    price = f" for {money(t[4])}" if len(t) > 4 and t[4] else ''
    return {'@type': 'ImageObject', 'contentUrl': ph, 'url': ph, 'name': name_for,
            'caption': f"{c['name']} {c['n']} {t[2]} Naruto CCG card that sold{price}" + (f" on {t[3]}" if t[3] else ''),
            'creditText': 'Seller photo from the sold listing'}



def sold_slab(c):
    """The record sale with the photo of the copy that sold. Lives in the price row under the card (2026-11-26, David:
    the top-right spot goes to the active listings instead, to push buying through our affiliate links)."""
    ph, t = sale_photo(c), c.get('top') or []
    if not (ph and len(t) > 4 and t[4]):
        return ''
    return (f'<figure class="soldslab"><img loading="lazy" src="{e(ph)}" alt="{e(c["name"])} {e(c["n"])} {e(t[2])} Naruto card that sold for {money(t[4])}" width="600" height="1000">'
            f'<figcaption>Record: <b>{money(t[4])}</b> sold · {e(t[2])}{" · " + e(t[3]) if t[3] else ""}</figcaption></figure>')


def mv_page(ch, ranked, sets_by_id, mv_chars):
    url = f'{SITE}/character/{ch["slug"]}/most-valuable/'
    n = len(ranked)
    title = T.branded(f"Most Valuable {ch['name']} Cards – Top {n} Naruto CCG Sales")
    lead = ranked[0]
    desc = (f"The {n} most valuable {ch['name']} cards in the original Bandai Naruto CCG, ranked by their highest recorded sale. "
            f"#1: {lead['name']} {lead['n']} ({sets_by_id[lead['s']]['name']}).")
    # Bug fix Dec 5: the date used to come from the top sales only, so a page showing recent sales up to Dec 1 said
    # "latest sale counted 2026-11-04". It now includes the recent sales shown on the page, in the site's date format.
    upd = latest_sale(ranked)
    rows = []
    for i, c in enumerate(ranked):
        s = sets_by_id[c['s']]
        b, ver, sold_on = c['top'][1], c['top'][2], c['top'][3]
        price = c['top'][4] if len(c['top']) > 4 else None
        sale_url = c['top'][5] if len(c['top']) > 5 else ''
        img = mv_art(c, eager=i == 0)
        lock = f'/club/?card={quote(c["s"] + ":" + c["n"])}&amp;name={quote(c["name"])}'
        band = ('$' + f'{price:,.2f}'.removesuffix('.00')) if price else (e(BANDS[b]) if 0 <= b < len(BANDS) else '—')
        src = AB.sale_link(sale_url, c['top'][6] if len(c['top']) > 6 else '').removeprefix(' · ') if price else ''
        rows.append(
            f'<li class="mvrow"><span class="mvn">{i + 1}</span><a class="mvart" href="/card/{slug(c)}/">{img}</a>'
            f'<div class="mvinfo"><h2><a href="/card/{slug(c)}/">{e(c["name"])} <span class="h2n">{e(c["n"])}</span></a></h2>'
            f'<p class="mt"><span class="stag">{sym_img(s)}{e(s["name"])}</span> · {e(c["n"])} · {e(c["r"])}</p>'
            f'<dl><dt>Top sale</dt><dd><b class="band">{band}</b></dd><dt>Version</dt><dd>{e(ver) or "—"}</dd>'
            f'<dt>Sold</dt><dd>{e(sold_on) or "—"}{" · " + src if src else ""}</dd></dl>'
            f'{recent_html(c)}'
            f'<a class="pxlock" href="{lock}"><span>Every sale of this card, by edition, foil and grade</span><b>Sign in free →</b></a></div></li>')
    others = ''.join(f'<a class="chip" href="/character/{o["slug"]}/most-valuable/"><img src="/chars/{o["slug"]}.webp" alt="" width="24" height="24" loading="lazy">{e(o["label"])}</a>'
                     for o in mv_chars if o is not ch)
    others_html = (f'<section class="others"><h2>Most valuable cards of other characters</h2><div class="chips">{others}</div></section>'
                   if others else '')
    lt = lead['top']
    lead_price = money(lt[4]) if len(lt) > 4 and lt[4] else (BANDS[lt[1]] if 0 <= lt[1] < len(BANDS) else '')
    lead_txt = (f'{e(lead["name"])} {e(lead["n"])} ({e(sets_by_id[lead["s"]]["name"])}'
                f'{", " + e(lt[2].replace(" · ", ", ")) if lt[2] else ""})')
    answer = (f'The most valuable {e(ch["name"])} card is <a href="/card/{slug(lead)}/">{lead_txt}</a>'
              + (f', which sold for {e(lead_price)}' if lead_price else '')
              + (f' in {sale_month(lt[3])}' if sale_month(lt[3]) else '') + '.')
    qas = [(f'What is the most valuable {ch["name"]} card?',
            answer + f' Below are the top {n} {e(ch["name"])} cards by highest recorded sale.'),
           (f'How much are {ch["name"]} cards worth?',
            f'Most {e(ch["name"])} cards sell for a few dollars. Super Rares, promos, 1st Edition foils and graded copies '
            f'are where the value is. <a href="/character/{ch["slug"]}/">See every {e(ch["name"])} card</a> and its price.'),
           KAYOU_QA]
    faq, faq_ld_ = faq_block(qas, f'{ch["name"]} card value questions')
    body = f'''<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/characters/">Characters</a> › <a href="/character/{ch["slug"]}/">{e(ch["name"])}</a> › <a href="/most-valuable/">Most valuable</a></nav>
<section class="sethead charhead"><h1><img class="face" src="/chars/{ch["slug"]}.webp" alt="" width="56" height="56">Most valuable {e(ch["name"])} cards</h1>
{updated_html(upd)}
<p class="lede"><b>{answer}</b></p>
<p class="lede">The top {n} {e(ch["name"])} cards in the original Bandai Naruto CCG, ranked by the highest price each card has sold for. Each card gets one spot, counted by its best-selling version (edition, foil or grade).</p>
<p class="mt">This list is {e(ch["name"])} only. For the most expensive Naruto cards from every character, <a href="/top-100/">see the Top 100 →</a></p>
<p class="mt">{SALES_RULE}{HOW_SALES} Updates on its own as new sales come in.</p>
{not_kayou()}</section>
<ol class="mvlist">{"".join(rows)}</ol>
{listing_strip('list-strip', ch['slug'] + '-most-valuable', ranked, order='rank', q='naruto ccg ' + ch['name'], heading='Cards on this list for sale now', sub='Cheapest copy of each, in list order')}
<p class="btns" style="margin-top:26px"><a class="primary" href="/character/{ch["slug"]}/">All {e(ch["label"])} cards</a><a class="ghostbtn" href="/most-valuable/">💰 Every most-valuable list</a></p>
<p class="mt"><a href="/price-guide/">Naruto CCG price guide</a> · <a href="{WORTH_GUIDE}">How to tell what your cards are worth</a>{" · " + AB.guide_link("biggest-naruto-ccg-sales", "The stories behind the record sales") if AB.guide_link("biggest-naruto-ccg-sales", "x") else ""}</p>
{faq}
{others_html}
'''
    img = next((sale_photo(c) for c in ranked if sale_photo(c)), '') or next((c['img'] for c in ranked if re.match(r'^https://', c.get('img') or '')), SITE + '/og.png')
    ld = ld_json({'@context': 'https://schema.org', '@graph': [faq_ld_,
        {'@type': 'ItemList', 'name': title, 'description': desc, 'url': url, 'numberOfItems': n,
         'itemListOrder': 'https://schema.org/ItemListOrderDescending',
         'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': f"{c['name']} {c['n']}",
                              'url': f'{SITE}/card/{slug(c)}/'} for i, c in enumerate(ranked)]},
        crumbs(('Naruto CCG cards', SITE + '/'), ('Characters', SITE + '/characters/'),
               (ch['name'], f'{SITE}/character/{ch["slug"]}/'), ('Most valuable', url))]
        + [x for x in (slab_ld(c, f"#{i + 1} most valuable {ch['name']} card: {c['name']} {c['n']}") for i, c in enumerate(ranked)) if x]})
    return HEAD.format(title=e(title), desc=e(desc), url=url, img=e(img), tw='summary_large_image', ld=ld) + body + FOOT


def sale_month(d):
    try:
        return datetime.date.fromisoformat((d or '')[:10]).strftime('%b %Y')
    except Exception:
        return ''


def sale_day(d):
    try:
        x = datetime.date.fromisoformat((d or '')[:10])
        return f'{x:%b} {x.day}, {x.year}'
    except Exception:
        return d or ''


def overall_top(cards, top=MOST_VALUABLE_OVERALL_TOP):
    """The most expensive cards ever sold, all characters together: cards whose top sale ranks in the site-wide top N
    and whose exact price is revealed (export_cards.reveal_top_prices). One spot per card, by its best-selling version."""
    return sorted([c for c in cards if c.get('top') and c['top'][0] <= top and len(c['top']) > 4 and c['top'][4]],
                  key=lambda c: c['top'][0])


def mv_index(mv_chars, ranked, sets_by_id, cards=()):
    """/most-valuable/: the most expensive Naruto CCG cards ever sold (one ranked list, all characters), then every
    character's most-valuable list (a list of lists). Built for "most expensive naruto ccg cards" searches (Dec 2)."""
    url = f'{SITE}/most-valuable/'
    # David, Dec 4 2026: /top-100/ owns "most expensive Naruto cards"; this page is the by-character lists and points
    # there, so the two stop competing in Google. The all-characters top 25 that used to sit here moved out.
    overall = []
    n_all = 0
    names = ', '.join(ch['name'].split(' ')[0] for ch in mv_chars[:3])
    title = 'Most Valuable Naruto Cards by Character: Sasuke, Itachi & More | Jonin'   # Dec 7 2026 (David)
    desc = (f'The most valuable Naruto cards for {len(mv_chars)} characters{f" ({names} and more)" if names else ""}, '
            f'each ranked by its highest real sale. Original Bandai Naruto CCG.')

    def price(c):
        p = c['top'][4] if len(c['top']) > 4 else None
        return ('$' + f'{p:,.2f}'.removesuffix('.00')) if p else (e(BANDS[c['top'][1]]) if 0 <= c['top'][1] < len(BANDS) else '')

    def mini(c, i):
        img = mv_art(c)
        when = sale_month(c['top'][3])
        return (f'<a class="mvmini" href="/card/{slug(c)}/"><span class="mvn">{i + 1}</span>{img}'
                f'<b>{e(c["name"])}</b><span class="mt">{e(c["n"])} · {e(sets_by_id[c["s"]]["name"])}</span><span class="band">{price(c)}</span>'
                f'{f"<span class=\"mt\">Sold {e(when)}</span>" if when else ""}</a>')

    def top_row(c, i):
        t, s = c['top'], sets_by_id[c['s']]
        when = sale_month(t[3])
        src = AB.sale_link(t[5] if len(t) > 5 else '', t[6] if len(t) > 6 else '').removeprefix(' · ')
        return (f'<li class="mvtrow"><span class="mvn">{t[0]}</span><a class="mvtart" href="/card/{slug(c)}/">{mv_art(c, eager=i < 3)}</a>'
                f'<div class="mvtinfo"><a class="mvtname" href="/card/{slug(c)}/">{e(c["name"])} <span class="h2n">{e(c["n"])}</span></a>'
                f'<span class="mt">{e(s["name"])} · {e(t[2]) or "—"}</span></div>'
                f'<div class="mvtprice"><b>{money(t[4])}</b><span class="mt">{e(when) or "—"}{" · " + src if src else ""}</span></div></li>')
    upd = latest_sale([c for ch in mv_chars for c in ranked[ch['slug']]])
    rec = record_card(cards)
    leads = [(ch, ranked[ch['slug']][0]) for ch in mv_chars[:3] if ranked[ch['slug']]]
    answer = (f'The most valuable Naruto card sold so far is {record_text(rec, sets_by_id)}. '
              '<a href="/top-100/">See the Top 100 most expensive Naruto cards</a>, or pick a character below.') if rec else ''
    qas = ([('What is the most valuable Naruto card?', answer)] if rec else []) + [
        (f'What is the most valuable {ch["name"]} card?',
         f'<a href="/card/{slug(c)}/">{e(c["name"])} {e(c["n"])}</a> ({e(sets_by_id[c["s"]]["name"])}'
         f'{", " + e(c["top"][2].replace(" · ", ", ")) if c["top"][2] else ""})'
         + (f', which sold for {price(c)}' if price(c) else '') + '. '
         f'<a href="/character/{ch["slug"]}/most-valuable/">See the top {len(ranked[ch["slug"]])} {e(ch["name"])} cards</a>.')
        for ch, c in leads] + [
        ('How are these lists ranked?',
         'By the highest price each card has actually sold for: final prices, accepted Best Offers and recorded private sales. '
         'Each card gets one spot, counted by its best-selling version, so a card and its foil can\'t both take places.'),
        KAYOU_QA]
    faq, faq_ld_ = faq_block(qas, 'Most valuable Naruto card questions')
    blocks = []
    for ch in mv_chars:
        r = ranked[ch['slug']]
        lu = f'/character/{ch["slug"]}/most-valuable/'
        blocks.append(
            '<section class="mvlistcard">'
            + sec_head(f'<a href="{lu}"><img class="face" src="/chars/{ch["slug"]}.webp" alt="" width="44" height="44">'
                       f'Most valuable {e(ch["name"])} cards</a>', f'Top {min(3, len(r))} of {len(r)}')
            + f'<div class="mvminis">{"".join(mini(c, i) for i, c in enumerate(r[:3]))}</div>'
            f'<p class="btns"><a class="primary" href="{lu}">See the full top {len(r)} →</a></p></section>')
    body = ('<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/lists/">Rankings</a> › Most valuable</nav>\n'
            '<section class="sethead"><h1>Most valuable cards for every Naruto character</h1>\n'
            + updated_html(upd) + '\n'
            + (f'<p class="lede"><b>{answer}</b></p>\n' if answer else '')
            + '<p class="lede">The most valuable cards for each character in the original Bandai Naruto CCG (2006–2013), not Kayou or the new Bandai game, '
            'ranked by the highest price each card has actually sold for. One spot per card, counted by its best-selling version. '
            'Lists update on their own as new sales come in.</p>\n'
            f'<p class="mt">{SALES_RULE}{HOW_SALES}</p>\n'
            + not_kayou() + '\n'
            + '<p class="lede">Looking for the most expensive Naruto cards overall? <a href="/top-100/">See the Top 100 →</a></p>'
            + '<p class="btns"><a class="primary" href="/top-100/">Most expensive Naruto cards ever sold: Top 100 →</a></p>'
            + guide_line('biggest-naruto-ccg-sales', 'The stories behind the record sales')
            + guide_line('rarest-naruto-cards', 'The rarest Naruto cards')
            + '</section>\n'
            + (f'<section class="mvtop">{sec_head(f"The {n_all} most expensive Naruto CCG cards ever sold", "All characters · highest recorded sale")}'
               f'<ol class="mvtlist">{"".join(top_row(c, i) for i, c in enumerate(overall))}</ol>'
               f'<p class="btns" style="margin-top:12px"><a class="primary" href="/top-100/">See the full Top 100, graded and raw →</a></p></section>\n' if overall else '')
            + (sec_head('Most valuable cards by character') if overall else '')
            + ''.join(blocks)
            + listing_strip('list-strip', 'most-valuable', [c for ch in mv_chars for c in ranked[ch['slug']]], order='rank',
                            heading='Cards on these lists for sale now', sub='Cheapest copy of each, in list order')
            + faq
            + '\n<p class="mt" style="margin-top:22px">More characters are coming. <a href="/price-guide/">Naruto CCG price guide</a> · <a href="' + WORTH_GUIDE + '">What are my cards worth?</a> · <a href="/characters/">Browse every character</a> · <a href="/most-popular/">Most popular cards</a> · <a href="/lists/">All card lists</a>.</p>\n')
    img = next((sale_photo(c) for c in overall if sale_photo(c)), '') or next((sale_photo(c) for ch in mv_chars for c in ranked[ch['slug']] if sale_photo(c)), '') or \
        next((c['img'] for ch in mv_chars for c in ranked[ch['slug']] if re.match(r'^https://', c.get('img') or '')), SITE + '/og.png')
    main_list = ({'@type': 'ItemList', 'name': f'The {n_all} most expensive Naruto CCG cards ever sold', 'description': desc, 'url': url,
                  'numberOfItems': n_all, 'itemListOrder': 'https://schema.org/ItemListOrderDescending',
                  'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': f"{c['name']} {c['n']}",
                                       'url': f'{SITE}/card/{slug(c)}/'} for i, c in enumerate(overall)]} if overall else
                 {'@type': 'ItemList', 'name': title, 'description': desc, 'url': url, 'numberOfItems': len(mv_chars),
                  'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': f"Most valuable {ch['name']} cards",
                                       'url': f'{SITE}/character/{ch["slug"]}/most-valuable/'} for i, ch in enumerate(mv_chars)]})
    seen = set()
    slabs = []
    for name_for, c in ([(f"#{i + 1} most expensive Naruto CCG card: {c['name']} {c['n']}", c) for i, c in enumerate(overall)]
                        + [(f"#{i + 1} most valuable {ch['name']} card: {c['name']} {c['n']}", c)
                           for ch in mv_chars for i, c in enumerate(ranked[ch['slug']][:3])]):
        if slug(c) not in seen and (x := slab_ld(c, name_for)):
            seen.add(slug(c))
            slabs.append(x)
    ld = ld_json({'@context': 'https://schema.org', '@graph': [
        main_list, faq_ld_, crumbs(('Naruto CCG cards', SITE + '/'), ('Rankings', SITE + '/lists/'), ('Most valuable', url))] + slabs})
    return HEAD.format(title=e(title), desc=e(desc), url=url, img=e(img), tw='summary_large_image', ld=ld) + body + FOOT


def guide_line(slug, text):
    """A '<p class="mt">' link to a published guide, or '' while it's a draft."""
    link = AB.guide_link(slug, text + ' →')
    return f'<p class="mt">{link}</p>' if link else ''


def guide_more(slug, text):
    link = AB.guide_link(slug, text + ' →')
    return ' ' + link if link else ''


# --- Page-1 push (David, Dec 5 2026): updated dates, answer-first ledes, FAQs, "not Kayou" note --------------------

def latest_sale(cs):
    """Newest sale date (YYYY-MM-DD) behind a group of cards: their top sales and the recent sales shown under them.
    Used for the visible "Updated" date, so it only moves when new sales arrive (keeps sitemap lastmod honest)."""
    ds = []
    for c in cs:
        t = c.get('top') or []
        if len(t) > 3 and t[3]:
            ds.append(t[3][:10])
        ds += [r[2][:10] for r in (c.get('rs') or []) if len(r) > 2 and r[2]]
    return max(ds, default='')


def updated_html(d):
    """'Updated Dec 5, 2026' line under a page's H1, or '' with no date."""
    return f'<p class="upd">Updated <time datetime="{e(d)}">{e(sale_day(d))}</time></p>' if d else ''


def not_kayou():
    """One-line note that separates Jonin from Kayou/Mythos pages (most broad "Naruto cards value" searches are Kayou)."""
    link = AB.guide_link('bandai-naruto-ccg-vs-kayou-vs-mythos', 'How to tell them apart →')
    return ('<p class="notk"><b>Original Bandai cards only.</b> Jonin covers the English Bandai Naruto CCG from 2006–2013. '
            'Kayou and Naruto Mythos cards are different games and aren\'t priced here.' + (' ' + link if link else '') + '</p>')


KAYOU_QA = ('Are Kayou Naruto cards on Jonin?',
            'No. Jonin only covers the original English Bandai Naruto CCG (2006–2013). Kayou and Naruto Mythos are newer, '
            'separate games with their own prices. '
            '<a href="/articles/bandai-naruto-ccg-vs-kayou-vs-mythos/">How to tell Bandai, Kayou and Mythos cards apart</a>.')


def record_card(cards):
    """The single most expensive sale on record (rank 1 with its exact price revealed), or None."""
    return next((c for c in cards if c.get('top') and c['top'][0] == 1 and len(c['top']) > 4 and c['top'][4]), None)


def record_text(c, sets_by_id, link=True):
    """'Pain (Deva Path) & Itachi Uchiha N-1096 (Set name, 1st Edition, Super Rare, PSA 10), $26,000 in Oct 2026'."""
    t = c['top']
    name = f'{e(c["name"])} {e(c["n"])}'
    if link:
        name = f'<a href="/card/{slug(c)}/">{name}</a>'
    when = sale_month(t[3])
    return (f'{name} ({e(sets_by_id[c["s"]]["name"])}{", " + e(t[2].replace(" · ", ", ")) if t[2] else ""}), '
            f'{money(t[4])}{" in " + when if when else ""}')


def faq_block(qas, heading='Questions'):
    """Questions section (same look as the year pages) and its FAQPage markup."""
    html = (f'<section class="mvlistcard faq"><h2>{e(heading)}</h2>'
            + ''.join(f'<h3>{e(q)}</h3><p>{a}</p>' for q, a in qas) + '</section>')
    ld = {'@type': 'FAQPage', 'mainEntity': [
        {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': re.sub(r'<[^>]+>', '', a)}} for q, a in qas]}
    return html, ld


PODIUM_BIG = 11   # PLACEHOLDER (Dec 17): price guide #4 to this rank show as large tiles under the podium (8 = two full rows of 4)
PRICE_GUIDE_TILES = 24   # PLACEHOLDER (Dec 5): picture tiles per price band; the rest of the band is a light text list


def guide_raw_value(c):
    """Raw view sort value (Dec 17 2026, David: switch between raw and graded): the middle of the card's free raw range,
    i.e. what a typical raw copy sells for. None when the card has no raw range. PLACEHOLDER: middle of the range."""
    pr = c.get('pr')
    return (pr[0] + pr[1]) / 2 if pr else None


def guide_raw_band(c):
    """Price band of guide_raw_value (same cut-offs as the free bands), or None. The guide's Raw view and the
    /lists/ "Naruto cards worth ..." links both use this, so their counts match."""
    v = guide_raw_value(c)
    return None if v is None else sum(1 for x in PRICE_BAND_CUTOFFS if v >= x)


def guide_graded(c):
    """Graded view headline for a card with a graded sale (c['tg']): (label, value, when).
    The exact top graded sale where the site already shows it (c['top'][4], same sale), else the free graded range
    for that grade (c['gh']), else the band. PLACEHOLDER fallback order for David to revisit."""
    tg = c['tg']
    t = c.get('top') or []
    parts = [x for x in (tg[2] or '').split(' · ') if x]
    grade = parts[-1] if parts and re.search(r'\b(PSA|BGS|CGC|SGC|TAG)\b', parts[-1]) else 'Graded'
    when = sale_month(tg[3])
    if len(t) > 4 and t[4] and t[2] == tg[2] and t[3] == tg[3]:
        return grade, money(t[4]), when
    gh = c.get('gh')
    if gh and c.get('ghg') and grade == c['ghg']:
        val = f'~{money(gh[0])}' if graded_one(c) else (money(gh[0]) if gh[0] == gh[1] else f'{money(gh[0])}–{money(gh[1])}')
        return grade, val, when
    return grade, BANDS[tg[1]] if 0 <= tg[1] < len(BANDS) else '', when


def guide_row(c, mode='raw'):
    """Text row for the rest of a price band: card link, set, the view's one price. No image, so the page stays light."""
    if mode == 'graded':
        g, v, _ = guide_graded(c)
        px = f'{g}: {v}'
    else:
        px = 'Raw: ' + range_text(c)
    return (f'<li><a href="/card/{slug(c)}/">{e(c["name"])} <span class="h2n">{e(c["n"])}</span></a>'
            f'<span class="mt">{e(SETS_BY_ID[c["s"]]["name"])} · {e(c["r"])}</span>'
            f'<span class="tpx">{e(px)}</span></li>')


def weekly_report_btn():
    """Price guide button to the newest approved weekly market report (David, Dec 7 2026); none until one is approved."""
    w = MW.latest_approved()
    return f' <a class="ghostbtn" href="/news/{w["news"]}/">This week’s market report</a>' if w else ''


def price_guide(cards, sets, sets_by_id, mv_chars):
    """/price-guide/: every card with a recorded sale, grouped by its free price band (highest band first).
    Free-tier rules hold: only the band shows here; exact prices by edition, foil and grade stay Jonin Club only.
    Dec 5 2026 (David, page-1 push): answer-first lede with real counts and the record sale, Updated date, not-Kayou
    note, FAQ; each band shows its top PRICE_GUIDE_TILES as pictures and the rest as a text list (was ~930 picture
    tiles on one page, ~590 KB)."""
    url = f'{SITE}/price-guide/'
    priced = [c for c in cards if c.get('pb') is not None and 0 <= c['pb'] < len(BANDS)]
    order = lambda c: (c['top'][0] if c.get('top') else 10 ** 6, RANK.get(c['r'], 9))
    n = len(priced)
    upd = latest_sale(priced)
    rec = record_card(priced)
    # Dec 7 2026 (David, Search Console review): this page owns the "Naruto card value / prices" searches, so the title
    # leads with "Values". The year comes from the build date so it never goes stale.
    title = f'Naruto Card Values & Price Guide ({datetime.date.today().year}) – Bandai Naruto CCG | Jonin'
    desc = (f'What are Naruto cards worth? Real sold prices for all {n:,} original Bandai Naruto CCG cards, grouped by value'
            + (f', from the {money(rec["top"][4])} record to cards under $10.' if rec and len(rec['top']) > 4 and rec['top'][4] else '.'))
    hi = len(BANDS) - 1
    # Dec 17 2026 (David): the page switches between two views, each ranked and grouped by the one number it shows.
    # Raw value: what a raw copy usually sells for (guide_raw_value). Graded records: each card's highest graded sale.
    # The old "Where the cards land" bar and its boxes are gone (David: made no sense).
    raw_cs = [c for c in priced if guide_raw_band(c) is not None]
    grd_cs = [c for c in cards if c.get('tg') and 0 <= c['tg'][1] < len(BANDS)]
    views = (
        ('raw', 'Raw value', 'band-', raw_cs, guide_raw_band, lambda c: (-guide_raw_value(c), RANK.get(c['r'], 9)),
         'What an ungraded copy of each card usually sells for, from real sales. Highest first.'),
        ('graded', 'Graded records', 'gband-', grd_cs, lambda c: c['tg'][1], lambda c: c['tg'][0],
         'The highest sale of a graded copy (PSA, BGS, CGC) of each card. Highest first.'),
    )
    nr = [sum(1 for c in raw_cs if guide_raw_band(c) == b) for b in range(len(BANDS))]
    ng = [sum(1 for c in grd_cs if c['tg'][1] == b) for b in range(len(BANDS))]

    def view_html(key, cs, band_of, sort_key, idp):
        """One view: its top band open with picture tiles, the lower bands folded, each band's first
        PRICE_GUIDE_TILES as pictures and the rest as text rows."""
        out_open, out_fold = '', ''
        first = True
        for b in range(len(BANDS) - 1, -1, -1):
            bc = sorted([c for c in cs if band_of(c) == b], key=sort_key)
            if not bc:
                continue
            shown, rest = bc[:PRICE_GUIDE_TILES], bc[PRICE_GUIDE_TILES:]
            more = (f'<details class="pgmore"><summary>See the other {len(rest):,} cards in {e(BANDS[b])}</summary>'
                    f'<ul class="pglist">{"".join(guide_row(c, key) for c in rest)}</ul></details>') if rest else ''
            cnt = f'{len(bc):,} card{"s" if len(bc) != 1 else ""}'
            tiles = ''.join(pg_tile(c, i + 1, key) for i, c in enumerate(shown))
            if first:
                # Dec 17 2026 (David): the biggest sales lead. #1-3 on a gold/silver/bronze podium, #4-10 large tiles,
                # #11+ the normal grid. PLACEHOLDER tier sizes.
                pod = ''.join(pg_tile(c, i + 1, key, f' pod p{i + 1}') for i, c in enumerate(shown[:3]))
                big = ''.join(pg_tile(c, i + 4, key, ' big') for i, c in enumerate(shown[3:PODIUM_BIG]))
                small = ''.join(pg_tile(c, i + PODIUM_BIG + 1, key) for i, c in enumerate(shown[PODIUM_BIG:]))
                out_open = (f'<section class="cgroup" id="{idp}{b}">{sec_head(e(BANDS[b]), cnt)}'
                            f'<div class="pgpod">{pod}</div>'
                            + (f'<div class="grid pgg pgbig">{big}</div>' if big else '')
                            + (f'<div class="grid pgg">{small}</div>' if small else '') + f'{more}</section>')
                first = False
            else:
                tiles = tiles.replace(' r1"', '"', 1)   # only the open band's #1 carries the accent
                out_fold += (f'<details class="pgband" id="{idp}{b}"><summary><span><b>{e(BANDS[b])}</b>'
                             f'<small>{cnt}</small></span><span class="pgopen">Open</span></summary>'
                             f'<div class="pgband-in"><div class="grid pgg">{tiles}</div>{more}</div></details>')
        return out_open + f'<div class="pgfold">{out_fold}</div>'

    tabs = ''.join(f'<button type="button" role="tab" id="pgt-{k}" aria-controls="pgv-{k}" aria-selected="{"true" if i == 0 else "false"}" data-v="{k}">{lab}</button>'
                   for i, (k, lab, *_r) in enumerate(views))
    panels = ''.join(f'<div class="pgv" id="pgv-{k}" role="tabpanel" aria-labelledby="pgt-{k}"{" hidden" if i else ""}>'
                     f'<p class="pgvi">{intro}</p>{view_html(k, cs, bo, sk, idp)}</div>'
                     for i, (k, lab, idp, cs, bo, sk, intro) in enumerate(views))
    switch = f'<div class="pgsw" role="tablist" aria-label="Price view">{tabs}</div>'
    mv = ''.join(f'<a class="chip" href="/character/{o["slug"]}/most-valuable/"><img src="/chars/{o["slug"]}.webp" alt="" width="24" height="24" loading="lazy">{e(o["label"])}</a>'
                 for o in mv_chars)
    setchips = ''.join(f'<a class="chip" href="/set/{set_slug(x)}/">{sym_img(x)}{e(x["name"])}</a>' for x in sets)
    qas = [
        ('How much are Naruto cards worth?',
         f'Most sell for a few dollars, but it depends on the exact card. Of the {n:,} cards with a recorded sale on Jonin, '
         f'{nr[hi]:,} usually sell for {e(BANDS[hi])} as a raw copy, and {ng[hi]:,} have had a graded copy sell for {e(BANDS[hi])}. To price your own cards, '
         f'see <a href="{WORTH_GUIDE}">what are my Naruto cards worth</a>.'),
        ('What is the most expensive Naruto card?',
         (f'The highest sale on record is {record_text(rec, sets_by_id)}. ' if rec else '')
         + '<a href="/top-100/">See the 100 most expensive Naruto cards ever sold</a>.'),
        ('Why does the same card have different prices?',
         'Edition (1st Edition or Unlimited), foil, condition and grade all change the price. A PSA 10 or a 1st Edition '
         'foil can sell for many times a played Unlimited copy. Each card page splits its sales by version.'),
        ('Where do these prices come from?',
         'Completed sales only: final eBay prices, accepted Best Offers and recorded private sales. Asking prices never count. '
         '<a href="/help/#which-sales">How sales are counted</a>.'),
        ('Can I add a private sale?',
         'Yes. If you sold or bought a Naruto slab privately, <a href="/report-sale/">report the sale</a> with a free Jonin '
         'account. It counts once it\'s confirmed.'),
        KAYOU_QA,
    ]
    faq, faq_ld_ = faq_block(qas, 'Naruto card price questions')
    # Page structure: 1 hook (title, one line, the record sale as the one big fact), 2 the Raw value / Graded records
    # switch, each view's top band open and the lower bands folded (Dec 17 2026), 3 reference (how sales count, guides,
    # one sign-up box) at the bottom.
    rec_html = ''
    if rec:
        rt_ = rec['top']
        rs = sets_by_id[rec['s']]
        rsrc = rec.get('th') or rec.get('img') or ''
        rimg = (f'<img src="{e(rsrc)}" alt="{e(card_alt(rec, rs))}" width="750" height="1050" fetchpriority="high" decoding="async">'
                if rsrc.startswith('https://') else '')
        parts = [x for x in (rt_[2] or '').split(' · ') if x]
        grade = parts[-1] if parts and re.search(r'\b(PSA|BGS|CGC|SGC|TAG)\b', parts[-1]) else ''
        ver = ', '.join(x for x in parts if x != grade)
        when = sale_month(rt_[3])
        rec_html = (f'<a class="pgrec" href="/card/{slug(rec)}/">{rimg}<span class="pgrec-t">'
                    f'<span class="pgey acc">Record sale</span><b class="pgrec-p">{money(rt_[4])}</b>'
                    f'<span class="pgrec-n">{e(rec["name"])} {e(rec["n"])}</span>'
                    f'<span class="pgrec-v">{e(rs["name"])}{" · " + e(ver) if ver else ""}</span>'
                    f'<span class="pgrec-m">{f'<span class="hlg{" g10" if grade.endswith(" 10") else ""}">{e(grade)}</span>' if grade else ''}'
                    f'{("Sold " + e(when)) if when else ""}</span></span></a>')
    upd_txt = f' · Updated <time datetime="{e(upd)}">{e(sale_day(upd))}</time>' if upd else ''
    body = f'''<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › Price guide</nav>
<div class="pgx">
<section class="pghero"><div class="pghero-t">
<p class="pgey">Price guide{upd_txt}</p>
<h1>Naruto card values &amp; price guide</h1>
<p class="pgsub">What original Bandai Naruto CCG cards actually sell for: real completed sales for all {n:,} cards that have ever sold. No asking prices.</p>
{not_kayou()}
<p class="pgsub"><a href="/top-100/">See the 100 most expensive Naruto cards →</a></p>
</div>{rec_html}</section>
<section class="pgviews" aria-label="Prices">
{switch}
{panels}</section>
<section class="pgref"><div><p class="pgey">How sales are counted</p><p>{SALES_RULE} The guide updates on its own as new sales come in.</p><p><a href="/help/#which-sales">Read the method</a></p></div>
<div><p class="pgey">Guides</p><ul><li><a href="{WORTH_GUIDE}">How to tell what your cards are worth</a></li>{(f"<li>{x}</li>") if (x := AB.guide_link('will-old-naruto-cards-go-up-in-value', 'Will old Naruto cards go up in value?')) else ''}<li><a href="/sealed/">Sealed prices</a></li><li><a href="/report-sale/">Sold a slab privately? Report the sale</a></li></ul></div>
<div class="pgjoin"><b>Exact prices by version</b><p>See every edition, foil and grade separately, and track your collection. Free with an account.</p><a class="pgbtn" href="/club/">See what’s free</a></div></section>
<script>(function(){{var bs=document.querySelectorAll('.pgsw button');function show(v,push){{bs.forEach(function(b){{var on=b.dataset.v===v;b.setAttribute('aria-selected',on);document.getElementById('pgv-'+b.dataset.v).hidden=!on}});if(push)history.replaceState(null,'',v==='graded'?'#graded':location.pathname+location.search)}}bs.forEach(function(b){{b.addEventListener('click',function(){{show(b.dataset.v,true)}})}});function o(){{var h=location.hash.slice(1);if(h==='graded'||h.indexOf('gband-')===0)show('graded');else if(h.indexOf('band-')===0)show('raw');var t=h&&document.getElementById(h);if(t&&t.tagName==='DETAILS'){{t.open=true;t.scrollIntoView()}}}}addEventListener('hashchange',o);o()}})()</script>
'''
    body += f'''<section class="mvlistcard"><h2>What makes a Naruto CCG card valuable</h2>
<p><b>Rarity.</b> Look for the dots after the copyright line: none is Common, one Uncommon, two Rare and three Super Rare. Super Rares and promos are the cards most collectors chase.{guide_more('naruto-ccg-rarity-symbols', 'Rarity symbols guide')}</p>
<p><b>Edition.</b> The same card can be 1st Edition or Unlimited. Check the card page for which editions each card was printed in.{guide_more('naruto-ccg-1st-edition-vs-unlimited', 'How to tell 1st Edition from Unlimited')}</p>
<p><b>Foil.</b> Many cards came in more than one finish: flat foil, diamond, wavy, spiral or prism. The same card can sell for very different prices depending on its foil.{guide_more('naruto-ccg-foil-types', 'Foil types guide')}</p>
<p><b>Grade and condition.</b> Graded copies, especially PSA 10s, can sell for many times the price of a raw copy.{guide_more('naruto-ccg-psa-grading-guide', 'PSA grading guide')}</p>
<p class="mt"><a href="/articles/">All Naruto CCG collector guides →</a></p></section>
{faq}
{f'<section class="others"><h2>Most valuable cards by character</h2><div class="chips">{mv}</div><p class="btns" style="margin-top:12px"><a class="primary" href="/top-100/">💰 Most expensive Naruto cards: Top 100</a> <a class="ghostbtn" href="/most-valuable/">Most valuable by character</a>{' <a class="ghostbtn" href="/reports/">Monthly market reports</a>' if any(r.get("status") == "published" for r in RP.load()) else ''}{weekly_report_btn()}</p>{guide_line("biggest-naruto-ccg-sales", "The stories behind the record sales")}</section>' if mv else ''}
<section class="others"><h2>Card lists by set</h2><div class="chips">{setchips}</div></section>
</div>
'''
    img = next((c['img'] for c in sorted(priced, key=order) if re.match(r'^https://', c.get('img') or '')), SITE + '/og.png')
    page_ld = {'@type': 'CollectionPage', 'name': title, 'description': desc, 'url': url}
    if upd:
        page_ld['dateModified'] = upd
    ld = ld_json({'@context': 'https://schema.org', '@graph': [
        page_ld, faq_ld_, crumbs(('Naruto CCG cards', SITE + '/'), ('Price guide', url))]})
    return HEAD.format(title=e(title), desc=e(desc), url=url, img=e(img), tw='summary_large_image', ld=ld) + body + FOOT


def char_affiliations(chars):
    """Browse by Affiliation groups (pipeline/character_affiliations.json), kept to characters that have a page.
    A group needs at least 2 such members, so no tile ever filters down to one or zero characters."""
    have = {c['slug'] for c in chars}
    groups = json.load(open(AFFILIATIONS, encoding='utf-8'))['groups'] if os.path.exists(AFFILIATIONS) else []
    out = []
    for g in groups:
        ms = [m for m in g['members'] if m in have]
        if len(ms) >= 2:
            out.append(dict(g, members=ms))
    return out


def chars_index(chars, counts, char_ids, cards_by_key):
    """/characters/ (redesign Dec 1 2026, David's brief): compact header, featured characters, the visitor's own
    character collections (characters.js, private, filled in the browser), Browse by Affiliation, then every character
    with search, sort and affiliation filters (characters.js). Every character link is plain HTML; the filters only
    hide tiles and keep their state in the #hash, so they never make new indexable URLs."""
    url = f'{SITE}/characters/'
    title = 'Naruto CCG Cards by Character | Jonin'
    desc = ('Explore Naruto CCG cards by character. Discover Naruto, Sasuke, Itachi, Kakashi and other character cards '
            'from the original Bandai Naruto card game (2006–2013).')
    by_slug = {c['slug']: c for c in chars}
    groups = char_affiliations(chars)
    aff_of = {}
    for g in groups:
        for m in g['members']:
            aff_of.setdefault(m, []).append(g['slug'])
    unique = len({k for c in chars for k in char_ids[c['slug']]})
    art_src = json.load(open(CHAR_ART, encoding='utf-8')) if os.path.exists(CHAR_ART) else {}

    def art_card(sl):
        """The card a character's art is cut from, e.g. 'Naruto Uzumaki (N-C-009)', for the image description."""
        k = (art_src.get(sl) or '').replace('/', ':', 1)
        c = cards_by_key.get(k)
        return f'{c["name"]} ({c["n"]})' if c else ''

    def alt(c):
        src = art_card(c['slug'])
        return f'{c["name"]} on the Naruto CCG card {src}' if src else f'{c["name"]} art from a Naruto CCG card'

    def cards_txt(n):
        return f'{n} card{"s" if n != 1 else ""}'

    def small_img(sl, alt_text, sizes):
        return (f'<img src="/char-art/sm/{sl}.webp" srcset="/char-art/sm/{sl}.webp 240w, /char-art/{sl}.webp 480w" sizes="{sizes}" '
                f'alt="{e(alt_text)}" width="240" height="180" loading="lazy" decoding="async">')

    feat = [by_slug[s] for s in FEATURED_CHARACTERS if s in by_slug]
    # First tile is the likely LCP image; the first row (4 on desktop) loads eagerly, the rest lazily.
    LOAD_HINT = (' fetchpriority="high"', '', ' loading="lazy"')
    fcells = ''.join(
        f'<li><a class="chx-f" href="/character/{c["slug"]}/">'
        f'<img src="/char-art/{c["slug"]}.webp" alt="{e(alt(c))}" width="480" height="360" decoding="async"'
        f'{LOAD_HINT[0 if i == 0 else 1 if i < 4 else 2]}>'
        f'<span class="chx-fc"><b>{e(c["name"])}</b><span>{cards_txt(counts[c["slug"]])}</span></span>'
        f'<span class="chx-p" data-prog="{c["slug"]}"></span></a></li>' for i, c in enumerate(feat))

    acells = ''.join(
        f'<li><button type="button" class="chx-a" data-aff="{g["slug"]}" aria-pressed="false" aria-controls="chx-grid">'
        f'<span class="chx-aa"><img src="/affiliation-art/{e(g.get("art", g["slug"]))}.webp" '
        f'alt="" width="960" height="540" loading="lazy" decoding="async"></span>'
        f'<span class="chx-ab"><b>{e(g["name"])}</b><span class="chx-am">{len(g["members"])} characters · '
        f'{cards_txt(len({k for m in g["members"] for k in char_ids[m]}))}</span>'
        f'<span class="chx-ad">{e(g["blurb"])}</span>'
        f'<span class="vh">Members: {e(", ".join(by_slug[m]["name"] for m in g["members"]))}</span></span></button></li>'
        for g in groups)

    def subs(c):
        out = []
        if c.get('mv'):
            out.append(f'<a href="/character/{c["slug"]}/most-valuable/">Most valuable<span class="vh"> {e(c["label"])} cards</span></a>')
        if c.get('pop'):
            out.append(f'<a href="/character/{c["slug"]}/most-popular/">Most popular<span class="vh"> {e(c["label"])} cards</span></a>')
        return f'<span class="chx-sub">{"".join(out)}</span>' if out else ''

    def search_words(c):
        return ' '.join(dict.fromkeys(x.lower() for x in [c['label']] + c['names'] + (c.get('extra') or [])))

    cells = ''.join(
        f'<li class="chx-t" data-i="{i}" data-n="{counts[c["slug"]]}" data-q="{e(search_words(c))}" data-aff="{" ".join(aff_of.get(c["slug"], []))}" data-ch="{c["slug"]}">'
        f'<a class="chx-tl" href="/character/{c["slug"]}/">{small_img(c["slug"], c["name"] + " art from a Naruto CCG card", "(max-width:560px) 46vw, 200px")}'
        f'<b>{e(c["name"])}</b><span class="chx-n">{cards_txt(counts[c["slug"]])}</span></a>'
        f'<span class="chx-p" data-prog="{c["slug"]}"></span>{subs(c)}</li>' for i, c in enumerate(chars))
    affopts = ''.join(f'<option value="{g["slug"]}">{e(g["name"])}</option>' for g in groups)
    mv = any(c.get('mv') for c in chars)
    pop = any(c.get('pop') for c in chars)
    res = ''.join(f'<li><a href="{u}"><b>{t}</b><span>{d}</span></a></li>' for u, t, d, on in (
        ('/most-valuable/', 'Most valuable cards by character', 'Each character’s top cards by highest recorded sale.', mv),
        ('/most-popular/', 'Most popular cards', 'The cards collectors voted the coolest.', pop),
        ('/sets/', 'Sets', 'Track your progress set by set, master sets included.', True),
        ('/missions/', 'Missions', 'Vote for every character’s coolest cards and earn scrolls.', True),
        ('/price-guide/', 'Price guide', 'What Naruto CCG cards sell for, from real sales.', True),
        ('/lists/', 'All card lists', 'Rankings, prices and market lists.', True)) if on)
    body = f'''<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › Characters</nav>
<div class="chx">
<section class="chx-head"><h1>Naruto CCG cards by character</h1>
<p class="lede">From Team 7 to the Akatsuki, discover every card featuring your favorite characters from the original Bandai Naruto card game, and track how close you are to collecting them all.</p>
<p class="chx-stats"><span><b>{len(chars)}</b> characters</span><span><b>{unique:,}</b> character cards</span><span><b>2006–2013</b> original Bandai era</span><a href="#all-characters">Explore all {len(chars)} characters ↓</a></p></section>
<section class="chx-sec" aria-labelledby="chx-feat-h"><h2 id="chx-feat-h">Featured characters</h2>
<ul class="chx-feat">{fcells}</ul></section>
<section class="chx-sec chx-mine" id="chx-mine" aria-labelledby="chx-mine-h" aria-live="polite" hidden></section>
<section class="chx-sec" aria-labelledby="chx-aff-h"><h2 id="chx-aff-h">Browse by affiliation<span>Teams, clans, villages and organizations</span></h2>
<ul class="chx-affs">{acells}</ul></section>
<section class="chx-sec" id="all-characters" aria-labelledby="chx-all-h"><h2 id="chx-all-h">Explore all characters<span id="chx-count" aria-live="polite">{len(chars)} characters</span></h2>
<div class="chx-bar" hidden><input type="search" id="chx-q" placeholder="Search characters" aria-label="Search characters by name" autocomplete="off" spellcheck="false">
<select id="chx-aff" aria-label="Filter by affiliation"><option value="">All affiliations</option>{affopts}</select>
<select id="chx-sort" aria-label="Sort characters"><option value="">Featured</option><option value="az">A–Z</option><option value="most">Most cards</option><option value="fewest">Fewest cards</option></select></div>
<ul class="chx-grid" id="chx-grid">{cells}</ul>
<p class="chx-empty" id="chx-empty" hidden>No characters match. <button type="button" id="chx-clear">Clear filters</button></p></section>
<section class="chx-sec" aria-labelledby="chx-res-h"><h2 id="chx-res-h">More for collectors</h2><ul class="chx-res">{res}</ul></section>
</div>
<script src="/characters.js?v={file_version('characters.js')}" defer></script>
'''
    ld = ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'CollectionPage', 'name': title, 'description': desc, 'url': url,
         'mainEntity': {'@type': 'ItemList', 'numberOfItems': len(chars), 'itemListElement': [
             {'@type': 'ListItem', 'position': i + 1, 'name': f'{c["name"]} cards', 'url': f'{SITE}/character/{c["slug"]}/'}
             for i, c in enumerate(chars)]}},
        crumbs(('Naruto CCG cards', SITE + '/'), ('Characters', url))]})
    img = SITE + f'/char-art/{feat[0]["slug"]}.webp' if feat else SITE + '/og.png'
    return HEAD.format(title=e(title), desc=e(desc), url=url, img=e(img), tw='summary_large_image', ld=ld) + body + FOOT


def missions_page(chars):
    """/missions/: ways to earn scrolls and rank up. Static shell; /missions.js fills in the signed-in member's progress
    and the scroll amounts from Supabase (xp_rules, xp_ranks), so changing the rules there updates this page."""
    url = f'{SITE}/missions/'
    title = 'Missions: earn scrolls and rank up | Jonin'
    desc = 'Earn scrolls on Jonin by voting for the coolest Naruto CCG cards for every character and sending feedback we use. Rank up from Academy Student to Kage.'
    chips = ''.join(f'<a class="chip mch" data-ch="{c["slug"]}" href="/character/{c["slug"]}/#vote-top"><img src="/chars/{c["slug"]}.webp" alt="" width="24" height="24" loading="lazy">{e(c["label"])}<i class="mok" aria-hidden="true">✓</i></a>' for c in chars)
    body = f'''<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › Missions</nav>
<section class="sethead"><h1>Missions</h1>
<p class="lede">Earn scrolls and rank up from Academy Student to Kage. Your rank shows on your profile next to your name.</p>
<p class="btns"><a class="ghostbtn" href="/leaderboard/">📜 See the leaderboard</a></p></section>
<section class="mhero" id="mhero"><p class="mt">Loading your rank…</p></section>
<section class="mlist">
<article class="mcard" id="m-alert"><div class="mtop"><h2>Set your first alert</h2><span class="mxp" data-xp="first_alert">+📜</span></div>
<p class="mt">Pick a card you’re hunting and get a Discord DM or email the minute one is listed. Already have Wants? Turn them all into alerts in one tap. One-time scrolls.</p>
<div class="mprog"><b class="malert">Not done yet</b></div>
<p class="btns"><a class="primary" href="/alerts/#wants">🔔 Set an alert</a></p></article>
<article class="mcard" id="m-inv"><div class="mtop"><h2>Invite friends</h2><span class="mxp" data-xp="invite_signup">+📜</span></div>
<p class="mt">Share your invite link. When a friend signs up through it and adds a card to their collection or casts a vote, you earn scrolls.</p>
<div class="minv"><p class="mt" style="margin:0">Sign in to get your invite link.</p></div></article>
<article class="mcard" id="m-visit"><div class="mtop"><h2>Visit every day</h2><span class="mxp" data-xp="daily_visit">+📜</span></div>
<p class="mt">Open Jonin while signed in and the scrolls land on your first visit of the day. Come back 7 days in a row for a bonus.</p>
<p class="mt mvstreak"></p></article>
<article class="mcard" id="m-battle"><div class="mtop"><h2>Vote in the daily battle</h2><span class="mxp" data-xp="daily_battle">+📜</span></div>
<p class="mt">Two characters, one fight, a new matchup every day. Pick who wins. <a href="/battle/">Today’s battle →</a></p>
<p class="mt mstreak"></p></article>
<article class="mcard" id="m-vote"><div class="mtop"><h2>Vote for every character's coolest cards</h2><span class="mxp" data-xp="vote_character">+📜</span></div>
<p class="mt">Open a character and vote for up to 3 of their best cards. Your first vote on each character earns scrolls, once per character. Moving a vote later keeps your scrolls.</p>
<div class="mprog"><span class="mbar"><i style="width:0%"></i></span><b class="mcount">0 / {len(chars)}</b></div>
<div class="chips mchips">{chips}</div></article>
<article class="mcard" id="m-cards"><div class="mtop"><h2>Log 100 cards</h2><span class="mxp" data-xp="cards_100">+📜</span></div>
<p class="mt">Add 100 different cards to your collection (haves and slabs count). It's a one-time thank-you for helping build the database.</p>
<div class="mprog"><span class="mbar"><i style="width:0%"></i></span><b class="mcount">0 / 100</b></div></article>
<article class="mcard" id="m-fb"><div class="mtop"><h2>Send feedback we use</h2><span class="mxp" data-xp="feedback_accepted">+📜</span></div>
<p class="mt">Spotted a wrong card, a missing foil or a bug? Send a note from any page. Every note that leads to a fix earns scrolls. Sign in first, or leave the email you signed up with, so it's credited to you.</p>
<div class="mprog"><b class="mfb">0 notes used so far</b></div>
<p class="btns"><button type="button" class="primary" data-fb data-fbname="Missions page">💬 Send feedback</button></p></article>
</section>
<section class="mcard mranks"><h2>Ranks</h2><ol id="mladder"></ol></section>
<script src="/missions.js?v={file_version('missions.js')}" defer></script>
'''
    ld = ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'WebPage', 'name': title, 'description': desc, 'url': url},
        crumbs(('Naruto CCG cards', SITE + '/'), ('Missions', url))]})
    return HEAD.format(title=e(title), desc=e(desc), url=url, img=e(SITE + '/og.png'), tw='summary_large_image', ld=ld) + body + FOOT


def slabs_page():
    """/slabs/: slabs for sale from members' collections, approved by David (Dec 5 2026; db/094, db/102), plus a Sold tab.
    Static shell; /featured-slabs.js fills it. Listings come and go, so noindex and not in a sitemap for now."""
    title = 'Naruto CCG slabs for sale | Jonin'
    desc = 'Graded Naruto CCG slabs for sale from Jonin members, checked by Jonin. Contact the seller directly.'
    body = f'''<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › Slabs for sale</nav>
<h1>Slabs for sale</h1>
<p class="mt" style="margin:0 0 16px">Graded cards from Jonin members, checked by Jonin. Tap to contact the seller directly. Have one to sell? Add it to <a href="/#slabs">your collection</a> and tap List for sale.</p>
<div id="fslabs-all"><p class="mt">Loading slabs…</p></div>
<script src="/featured-slabs.js?v={file_version('featured-slabs.js')}" defer></script>
'''
    page = HEAD.format(title=e(title), desc=e(desc), url=SITE + '/slabs/', img=e(SITE + '/og.png'), tw='summary', ld='<meta name="robots" content="noindex">') + body + FOOT
    return drop_canonical(page)


def shop_page():
    """/shop/<slug>/: one seller's shop (David, Dec 17 2026) — their slabs for sale with filters, their sales through
    Jonin, a contact button and a copy-link button for their Instagram bio. One static shell for every seller
    (_redirects sends /shop/* here); /featured-slabs.js reads the slug from the address and fills #fshop.
    PLACEHOLDER: noindex like /slabs/ for now."""
    title = 'Seller shop | Jonin'
    desc = 'Graded Naruto CCG slabs for sale from one seller, checked by Jonin. Contact the seller directly.'
    body = f'''<div id="fshop"><p class="mt">Loading shop…</p></div>
<script src="/featured-slabs.js?v={file_version('featured-slabs.js')}" defer></script>
'''
    page = HEAD.format(title=e(title), desc=e(desc), url=SITE + '/shop/', img=e(SITE + '/og.png'), tw='summary', ld='<meta name="robots" content="noindex">') + body + FOOT
    return drop_canonical(page)


def alerts_page():
    """/alerts/: Jonin Club want-list alerts (David 2026-12-01). Static shell; /alerts.js loads the member's alerts, Wants
    and delivery settings from Supabase (db/067_want_alerts.sql). Members only, so noindex and not in a sitemap."""
    title = 'My alerts | Jonin'
    desc = 'Free Naruto CCG alerts: get pinged on the site, by Discord DM or by email the moment a Naruto CCG card you want is listed.'
    body = f'''<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › My alerts</nav>
<div class="alh"><div><h1>My Alerts</h1><p>Find the cards you’re hunting.</p></div>
<div class="alh-act" id="al-hact" hidden><button type="button" class="al-btn pri" id="al-new" aria-label="Create alert">+<span class="t"> Create alert</span></button><button type="button" class="al-ico" id="al-set" aria-label="Notification settings" title="Where alerts go"></button></div></div>
<div id="alerts"><p class="mt">Loading your alerts…</p></div>
<script src="/alerts.js?v={file_version('alerts.js')}" defer></script>
'''
    page = HEAD.format(title=e(title), desc=e(desc), url=SITE + '/alerts/', img=e(SITE + '/og.png'), tw='summary', ld='<meta name="robots" content="noindex">') + body + FOOT
    css = '<link rel="stylesheet" href="/alerts.css?v=' + file_version('alerts.css') + '">\n</head>'
    page = page.replace('</head>', css, 1)
    return drop_canonical(page)


def discord_page():
    """/discord/: one-click Discord join (David 2026-12-02). Static shell; /discord.js links the member's Discord (or signs
    in with it again), then the discord-join Edge Function adds them to the Jonin Club server with the Club role if
    they have Club. noindex, not in a sitemap."""
    title = 'Join the Jonin Discord | Jonin'
    desc = 'Connect your Discord to Jonin and join the Jonin Discord in one click.'
    body = f'''<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › Discord</nav>
<style>.dj{{max-width:560px;margin:24px auto 0;text-align:center}}.dj h1{{margin-bottom:8px;justify-content:center}}.dj p{{margin:8px 0}}.dj .al-btn{{margin:14px 6px 0}}.dj .err{{color:#ff8a80}}
.dj .lnk{{background:none;border:0;padding:0;color:var(--acc);font:inherit;text-decoration:underline;cursor:pointer}}
.djx{{max-width:560px;margin:36px auto 48px}}.djx h2{{font:700 20px "Baloo 2",sans-serif;margin:0 0 10px}}
.djx ul{{list-style:none;margin:0;padding:0;border:1px solid var(--line);border-radius:12px;background:var(--panel)}}
.djx li{{display:grid;grid-template-columns:150px 1fr;gap:12px;padding:11px 16px;border-top:1px solid var(--line)}}.djx li:first-child{{border-top:0}}
.djx li b{{font-weight:600}}.djx li span{{color:var(--mute);font-size:14px}}.djx li.g b{{color:var(--gold,#D9B45A)}}
#dj-live{{margin-top:28px}}.dj-post{{display:flex;gap:14px;padding:14px;border:1px solid var(--gold,#D9B45A);border-left-width:4px;border-radius:10px;background:var(--panel);color:var(--ink);text-decoration:none}}
.dj-post:hover{{background:var(--ib)}}.dj-post img{{width:88px;height:118px;object-fit:cover;border-radius:6px;flex:none;background:var(--art)}}
.dj-pb{{display:flex;flex-direction:column;gap:4px;min-width:0}}.dj-ch{{color:var(--gold,#D9B45A);font-size:12.5px;font-weight:600}}.dj-pt{{font-weight:600;line-height:1.3}}
.dj-ps{{color:var(--mute);font-size:13px}}.dj-pp{{margin-top:auto;font:700 22px "Baloo 2",sans-serif;display:flex;align-items:center;gap:8px}}
.dj-chip{{font:600 12px Inter,sans-serif;border:1px solid var(--gold,#D9B45A);color:var(--gold,#D9B45A);border-radius:99px;padding:2px 8px}}
@media (max-width:560px){{.djx li{{grid-template-columns:1fr;gap:2px}}}}</style>
<div class="dj" id="dj"><h1>Jonin Discord</h1><p class="mt">Loading…</p></div>
<section class="djx" id="dj-x" hidden><h2>What’s inside</h2><ul>
<li class="g"><b>#grails</b><span>Standout slabs the moment they’re listed. Turn on the ping if you want one.</span></li>
<li><b>Live listings</b><span>New Naruto CCG listings sorted by type: super rares, foils, promos, graded and sealed.</span></li>
<li><b>#deals</b><span>Listings priced well under recent sales.</span></li>
<li><b>#showcase</b><span>Show off your slabs, raw cards and new pickups.</span></li>
<li><b>#general</b><span>Talk cards with other collectors.</span></li>
</ul><div id="dj-live" hidden></div></section>
<script src="/discord.js?v={file_version('discord.js')}" defer></script>
'''
    page = HEAD.format(title=e(title), desc=e(desc), url=SITE + '/discord/', img=e(SITE + '/og.png'), tw='summary', ld='<meta name="robots" content="noindex">') + body + FOOT
    css = '<link rel="stylesheet" href="/alerts.css?v=' + file_version('alerts.css') + '">\n</head>'
    page = page.replace('</head>', css, 1)
    return drop_canonical(page)


UPDATES_SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'updates.json')


def load_updates():
    """What's new entries from pipeline/updates.json, newest first (David, Dec 6 2026)."""
    with open(UPDATES_SRC, encoding='utf-8') as f:
        ups = json.load(f)['updates']
    ns = [u['n'] for u in ups]
    if len(set(ns)) != len(ns):
        raise SystemExit('updates.json: every n must be unique')
    return sorted(ups, key=lambda u: -u['n'])


def updates_day(d):
    dt = datetime.date.fromisoformat(d)
    return f'{dt.strftime("%B")} {dt.day}, {dt.year}'


def updates_page(ups):
    """/updates/: every change users should know about, newest first, grouped by day. Built from pipeline/updates.json;
    public/whatsnew.js shows returning visitors a small popup when there's an entry they haven't seen.
    noindex (a log, not a search landing page), so not in a sitemap."""
    title = "What's new on Jonin | Jonin"
    desc = 'Every new feature, fix and guide on Jonin, the Naruto CCG card database, newest first.'
    days, rows = [], {}
    for u in ups:
        if u['date'] not in rows:
            days.append(u['date'])
            rows[u['date']] = []
        links = ''.join(f'<a href="{e(url)}">{e(txt)} →</a>' for txt, url in u.get('links') or [])
        rows[u['date']].append(f'<article class="upd" id="u{u["n"]}"><h3>{e(u["title"])}</h3><p>{e(u["body"])}</p>'
                               + (f'<p class="ul">{links}</p>' if links else '') + '</article>')
    groups = ''.join(f'<section class="upday"><h2><time datetime="{d}">{updates_day(d)}</time></h2>{"".join(rows[d])}</section>'
                     for d in days)
    body = f'''<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › What’s new</nav>
<style>.updw{{max-width:720px;margin:0 auto 48px}}.updw>p.mt{{margin-top:4px}}.upday{{margin-top:26px}}.upday h2{{font-size:15px;letter-spacing:.04em;text-transform:uppercase;color:var(--acc,#E0603F);margin:0 0 10px}}.upd{{background:var(--deep,#110E0C);border:1px solid var(--edge,#3A332B);border-radius:12px;padding:14px 16px;margin:0 0 10px}}.upd h3{{margin:0 0 6px;font-size:18px}}.upd p{{margin:0}}.upd .ul{{margin-top:8px;display:flex;flex-wrap:wrap;gap:6px 16px}}.upd .ul a{{font-weight:600}}</style>
<div class="updw"><h1>What’s new</h1><p class="mt">New features, fixes and guides on Jonin, newest first. Spotted a problem or have an idea? <a data-fb href="#feedback">Send feedback</a>.</p>
{groups}</div>
'''
    page = HEAD.format(title=e(title), desc=e(desc), url=SITE + '/updates/', img=e(SITE + '/og.png'), tw='summary', ld='<meta name="robots" content="noindex">') + body + FOOT
    return drop_canonical(page)


def updates_feed(ups):
    """/updates.json for public/whatsnew.js: just what the popup needs (newest 10)."""
    return json.dumps({'updates': [{'n': u['n'], 'date': u['date'], 'title': u['title']} for u in ups[:10]]},
                      ensure_ascii=False, separators=(',', ':')) + '\n'


def leaderboard_page():
    """/leaderboard/: members ranked by scrolls. Static shell; /leaderboard.js reads scroll_leaderboard() from Supabase
    (db/029_scroll_leaderboard.sql). Rules (David approved 2026-11-26; top 10 since 2026-12-12): members with 1+ scroll, ties share a place."""
    url = f'{SITE}/leaderboard/'
    title = 'Scrolls leaderboard: top Jonin members | Jonin'
    desc = 'The Jonin members with the most scrolls. Earn scrolls by voting for the coolest Naruto CCG cards, inviting friends and sending feedback, and climb from Academy Student to Kage.'
    body = f'''<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/missions/">Missions</a> › Leaderboard</nav>
<section class="sethead"><h1>📜 Scrolls leaderboard</h1>
<p class="lede">The members who have earned the most scrolls. <a href="/missions/">Do missions</a> to climb the board.</p></section>
<section class="lbx" id="lbx"><p class="lbe mt">Loading the leaderboard…</p></section>
<p class="mt" id="lbfoot"></p>
<script src="/leaderboard.js?v={file_version('leaderboard.js')}" defer></script>
'''
    # SEO plan 1.5 (2026-12-01): thin page filled in by JavaScript, so noindex (links still followed), no canonical,
    # no sitemap entry, and no structured data: it does nothing on a noindex page.
    page = HEAD.format(title=e(title), desc=e(desc), url=url, img=e(SITE + '/og.png'), tw='summary_large_image', ld='<meta name="robots" content="noindex">') + body + FOOT
    return drop_canonical(page)


def my_leads_page():
    """/my-leads/: a vendor's live lots, opened from "My leads" in the profile menu (David OK 2026-12-18).
    Static shell; /my-leads.js reads my_vendor_leads() (db/141). Private to signed-in vendors: noindex, not in the sitemap."""
    url = f'{SITE}/my-leads/'
    title = 'My leads | Jonin'
    desc = 'Lots Jonin has passed you.'
    body = f'''<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › My leads</nav>
<section class="sethead"><h1>My leads</h1>
<p class="lede">Every live lot Dave has passed you. Tap one to see its photos and the full comp.</p></section>
<section id="mlx"><p class="mt">Loading your leads…</p></section>
<script src="/my-leads.js?v={file_version('my-leads.js')}" defer></script>
'''
    page = HEAD.format(title=e(title), desc=e(desc), url=url, img=e(SITE + '/og.png'), tw='summary_large_image', ld='<meta name="robots" content="noindex, nofollow">') + body + FOOT
    return drop_canonical(page)


def not_found_page(chars):
    """404.html (audit fix 2026-11-27). Without it, Cloudflare Pages served the homepage with a 200 for any bad address,
    which Google counts as duplicate pages. Search box sends you to the homepage search; popular characters below.
    PLACEHOLDER copy for David to edit."""
    title = 'Page not found | Jonin'
    desc = 'That page does not exist on Jonin. Search the Naruto CCG card database instead.'
    pills = ''.join(f'<a class="qlink" href="/character/{e(ch["slug"])}/"><img src="/chars/{e(ch["slug"])}.webp" alt="" width="22" height="22">{e(ch["label"])}</a>' for ch in chars[:12])
    body = f'''<section class="sethead"><h1>Page not found</h1>
<p class="lede">That page doesn’t exist, or the link is out of date. Search for the card instead.</p></section>
<form class="nfq" action="/" onsubmit="event.preventDefault();var q=this.q.value.trim();location.href='/'+(q?'#q='+encodeURIComponent(q):'')">
<input name="q" type="search" placeholder="Card, character or number, e.g. Kakashi or N-001" aria-label="Search cards" autofocus>
<button class="ghostbtn" type="submit">Search</button></form>
<h2>Popular characters</h2><p class="qlinks nfp">{pills}</p>
<p class="mt"><a href="/">Browse all cards →</a> · <a href="/sets/">All sets →</a> · <a href="/lists/">Lists →</a></p>
<style>.nfq{{display:flex;gap:8px;max-width:560px;margin:8px 0 20px}}.nfq input{{flex:1;min-height:44px;padding:0 14px;border-radius:10px;border:1px solid var(--line);background:var(--panel);color:inherit;font:inherit}}.nfp{{display:flex;flex-wrap:wrap;gap:8px}}</style>
'''
    page = HEAD.format(title=e(title), desc=e(desc), url=SITE + '/', img=e(SITE + '/og.png'), tw='summary', ld='<meta name="robots" content="noindex">') + body + FOOT
    return drop_canonical(page)   # F05: a noindex error page shown at any bad address must not claim to be the homepage


def battle_page():
    """/battle/: the daily 1v1 character battle (David, 2026-11-27). Static shell; /battle.js reads today_battle() and
    vote_battle() from Supabase (db/038_daily_battle.sql)."""
    url = f'{SITE}/battle/'
    title = 'Daily Naruto battle: who wins the 1v1? | Jonin'
    desc = 'A new Naruto 1v1 every day. Two random characters, one fight: vote for who wins, see what everyone else picked and earn scrolls on Jonin.'
    body = f'''<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/missions/">Missions</a> › Daily battle</nav>
<section class="sethead"><h1>⚔️ Daily battle</h1>
<p class="lede">Two characters, one fight, a new matchup every day at midnight (New York time). Vote for who wins and earn scrolls.</p></section>
<div data-battle data-big style="max-width:560px"></div>
<p class="mt"><a href="/missions/">More ways to earn scrolls →</a></p>
<script src="/battle.js?v={file_version('battle.js')}" defer></script>
'''
    # SEO plan 1.5 (2026-12-01): thin page filled in by JavaScript, so noindex (links still followed), no canonical,
    # no sitemap entry, and no structured data: it does nothing on a noindex page.
    page = HEAD.format(title=e(title), desc=e(desc), url=url, img=e(SITE + '/og.png'), tw='summary_large_image', ld='<meta name="robots" content="noindex">') + body + FOOT
    return drop_canonical(page)


def giveaway_page():
    """/giveaway/: the current Instagram giveaway. Static shell; /giveaway.js reads the giveaway (prize, dates) from the
    Supabase giveaways table and checks the signed-in member's bonus entries (my_giveaway_status).
    Entry rules (David, 2026-11-26): Instagram entry (follow, like, tag a friend; each tag 1 entry, max 3) plus a
    site bonus for a free account with a linked Instagram and a card vote. Amounts live in the giveaways row."""
    url = f'{SITE}/giveaway/'
    title = 'Giveaway: win a sealed Naruto CCG pack | Jonin'
    desc = 'Win a sealed Bandai Naruto CCG pack from Jonin. Enter on Instagram, then link your Instagram on a free jonin.cards account and vote for a card for bonus entries.'
    body = '''<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › Giveaway</nav>
<section class="sethead"><h1 id="gtitle">Win a sealed Naruto CCG pack</h1>
<p class="lede" id="gwhen">Free to enter. US only, 18+.</p></section>
<section class="mcard ghero" id="gprize"><p class="mt">Loading the giveaway…</p></section>
<section class="mlist">
<article class="mcard"><div class="mtop"><h2>1 · Enter on Instagram</h2><span class="mxp">Up to 3 entries</span></div>
<ol class="gsteps"><li>Follow <a href="https://www.instagram.com/jonin.cards/" target="_blank" rel="noopener">@jonin.cards</a></li><li>Like the giveaway post</li><li>Tag a friend who collects Naruto cards in the comments. Each friend you tag is 1 entry, up to <b data-g="max_tag_entries">3</b>.</li></ol>
<p class="btns"><a class="primary" href="https://www.instagram.com/jonin.cards/" target="_blank" rel="noopener">Open @jonin.cards</a></p></article>
<article class="mcard" id="gbonus"><div class="mtop"><h2>2 · Get bonus entries on jonin.cards</h2><span class="mxp">+<b data-g="bonus_entries">5</b> entries</span></div>
<p class="mt">Make a free account, add your Instagram handle and vote for your favorite card on any character. That's how we match your bonus to your Instagram entry.</p>
<div class="gchk" id="gchk"><p class="mt" style="margin:0">Checking your account…</p></div></article>
</section>
<section class="mcard grules"><h2>Rules</h2>
<ul class="mt"><li>Free to enter. No purchase necessary.</li><li>Open to US residents 18 and older.</li><li>Runs <span id="grun">for 7 days</span>. The winner is drawn at random, live on our Instagram stories, and announced on @jonin.cards.</li><li>To win you must follow @jonin.cards and have entered on the giveaway post. Bonus entries only count if the Instagram handle on your jonin.cards account matches your entry.</li><li>The winner is messaged on Instagram and has 72 hours to reply, or a new winner is drawn.</li><li>One prize. Shipped free within the US.</li><li>This giveaway is not sponsored, endorsed or run by Instagram or Meta. Not affiliated with Bandai.</li></ul></section>
<script src="/giveaway.js?v=''' + file_version('giveaway.js') + '''" defer></script>
'''
    ld = ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'WebPage', 'name': title, 'description': desc, 'url': url},
        crumbs(('Naruto CCG cards', SITE + '/'), ('Giveaway', url))]})
    return HEAD.format(title=e(title), desc=e(desc), url=url, img=e(SITE + '/og.png'), tw='summary_large_image', ld=ld) + body + FOOT


def file_version(name):
    return hashlib.sha1(open(os.path.join(ROOT, name), 'rb').read()).hexdigest()[:8]


def css_version():
    # Changes whenever pages.css changes, so browsers and Cloudflare never serve a stale copy.
    return hashlib.sha1(open(os.path.join(ROOT, 'pages.css'), 'rb').read()).hexdigest()[:8]


def related_rows(c, s, set_cards, char_lists, chars_by_name, skip=()):
    """'More <character> cards' and 'More from <set>' rows under a card page, so one card leads to the next.
    Best-selling cards first, then rarity; 6 per row."""
    skip_ids = {id(x) for x in skip}
    pick = lambda xs: sorted([x for x in xs if x is not c and id(x) not in skip_ids], key=lambda x: (x['top'][0] if x.get('top') else 10 ** 6, RANK.get(x['r'], 9), x['n']))[:6]
    out, seen = [], set()
    for x in re.split(r'\s*&\s*', c['name']):
        ch = char_of(x, chars_by_name)
        if not ch or ch['slug'] in seen:
            continue
        seen.add(ch['slug'])
        cs = pick(char_lists.get(ch['slug'], []))
        if cs:
            out.append('<section class="cgroup related">'
                       + sec_head(f'<a href="/character/{ch["slug"]}/">More {e(ch["label"])} cards</a>', f'{len(char_lists[ch["slug"]])} in all')
                       + f'<div class="grid">{"".join(rel_tile(x) for x in cs)}</div>'
                       f'<p class="btns"><a class="ghostbtn" href="/character/{ch["slug"]}/">All {e(ch["label"])} cards →</a></p></section>')
    cs = pick(set_cards)
    if cs:
        out.append('<section class="cgroup related">' + sec_head(f'<a href="/set/{set_slug(s)}/">More from {e(s["name"])}</a>', f'{len(set_cards)} cards')
                   + f'<div class="grid">{"".join(rel_tile(x) for x in cs)}</div>'
                   f'<p class="btns"><a class="ghostbtn" href="/set/{set_slug(s)}/">Full {e(s["name"])} card list →</a></p></section>')
    return '\n'.join(out)


def quick_links(c, s, set_cards, char_lists, chars_by_name):
    """Right under the card name: one-tap links to the character's and set's pages, so the next click is on the first screen."""
    out, seen = [], set()
    for x in re.split(r'\s*&\s*', c['name']):
        ch = char_of(x, chars_by_name)
        if ch and ch['slug'] not in seen and char_lists.get(ch['slug']):
            seen.add(ch['slug'])
            out.append(f'<a class="qlink" href="/character/{ch["slug"]}/" data-jt="quick-link" data-jt-to="character">'
                       f'<img src="/chars/{ch["slug"]}.webp" alt="" width="22" height="22">All {len(char_lists[ch["slug"]])} {e(ch["label"])} cards →</a>')
    out.append(f'<a class="qlink" href="/set/{set_slug(s)}/" data-jt="quick-link" data-jt-to="set">{sym_img(s)}{e(s["name"])}: {len(set_cards)} cards →</a>')
    return f'<p class="qlinks">{"".join(out)}</p>'


def near_top(c, s, set_cards, char_lists, chars_by_name):
    """A small 4-card row near the top of the card page (the first character's best cards, or the set's for jutsu and other
    cards with no character). Returns (html, cards shown) so the bottom rows don't repeat them."""
    for x in re.split(r'\s*&\s*', c['name']):
        ch = char_of(x, chars_by_name)
        if ch and char_lists.get(ch['slug']):
            pool, title, href = char_lists[ch['slug']], f'More {e(ch["label"])} cards', f'/character/{ch["slug"]}/'
            break
    else:
        pool, title, href = set_cards, f'Top cards from {e(s["name"])}', f'/set/{set_slug(s)}/'   # audit fix: was a second "More from" heading
    cs = sorted([x for x in pool if x is not c], key=lambda x: (x['top'][0] if x.get('top') else 10 ** 6, RANK.get(x['r'], 9), x['n']))[:4]
    if not cs:
        return '', []
    return (f'<section class="neartop"><h3><a href="{href}" data-jt="near-top" data-jt-to="all">{title} →</a></h3><div class="ntgrid">'
            + ''.join(f'<a href="/card/{slug(x)}/" data-jt="near-top" data-jt-to="card">'
                      + (f'<img loading="lazy" decoding="async" src="{e(x.get("th") or x["img"])}" alt="{e(card_alt(x, SETS_BY_ID[x["s"]]))}" width="750" height="1050">'
                         if re.match(r'^https://', x.get('img') or '') else f'<span class="noimg sm"><b>{e(x["n"])}</b></span>')
                      + f'<span>{e(x["name"])}</span></a>' for x in cs) + '</div></section>\n'), cs


# Scan-cut icons in public/icons (element discs, village symbols, turn/hand cost tiles); others show text only.
VIL_ICON = {'Leaf': 'leaf', 'Sand': 'sand', 'Sound': 'sound', 'Mist': 'mist', 'Rain': 'rain', 'Rock': 'rock',
            'Cloud': 'cloud', 'Rogue Ninja': 'rogue'}


def detail_icon(f, v):
    name = {'el': f'el-{str(v).lower()}', 'vil': f'vil-{VIL_ICON.get(v, "")}', 'tc': f'tc-{v}', 'hc': f'hc-{v}'}[f]
    return name if os.path.isfile(os.path.join(ROOT, 'icons', f'{name}.png')) else ''


DET_WIDE = ('Note', 'Sealed products')   # long values get a full-width row at the bottom of Card details


def det_cells(rows):
    """Card details grid cells. The last short cell is marked so CSS can stretch it to the row end (no gaps in the lines)."""
    short = [r for r in rows if r[0] not in DET_WIDE]
    wide = [r for r in rows if r[0] in DET_WIDE]
    out = [f'<div{" class=\"lst\"" if i == len(short) - 1 else ""}><dt>{k}</dt><dd>{v}</dd></div>' for i, (k, v) in enumerate(short)]
    out += [f'<div class="wide"><dt>{k}</dt><dd>{v}</dd></div>' for k, v in wide]
    return ''.join(out)


def detail_html(f, v):
    """Value with its icon, linking to the card list filtered on it (e.g. /#el=Fire)."""
    ic = detail_icon(f, v)
    img = (f'<img src="/icons/{ic}.png" alt="" width="22" height="22" '
           f'style="width:22px;height:22px;object-fit:contain;vertical-align:-6px;margin-right:6px">') if ic else ''
    return f'<a href="/#{f}={quote(str(v))}">{img}{e(str(v))}</a>'



# ---- Card-page text (2026-11-27): foil/version note and collector activity. Wording is a placeholder for David to edit. ----
FOIL_ART = '/articles/naruto-ccg-foil-types/'
SEALED_BY_ID = {}   # filled in main(): sealed product id -> product (pipeline/sealed.json), for "In decks"
CARD_INDEX = {}   # filled in main(): card key -> card, plus "n:<number>" -> the main-set card with that number


def foil_art_live():
    """Link the foil article only once it's published (a draft is hidden from search, so card pages don't point at it)."""
    try:
        head = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'articles', 'naruto-ccg-foil-types.md'), encoding='utf-8').read(600)
    except OSError:
        return False
    return not re.search(r'^draft:\s*(true|yes|1)\s*$', head, re.M | re.I)


def card_guides(c, s):
    """SEO brief 2026-12-01: contextual links from a card page to the collector guides that explain it (rarity mark,
    edition stamp, Alt Art /20). Foil types are linked by foil_note(). Only published guides are linked."""
    g, out = AB.guide_link, []
    r = c.get('r') or ''
    if r == 'Starter':
        out.append(g('naruto-ccg-rarity-symbols', 'What red rarity dots mean', '#red-dots-starter-deck-cards'))
    elif r == 'Promo':
        out.append(g('naruto-ccg-rarity-symbols', 'How to spot a Naruto CCG promo', '#promos'))
    elif r in ('Common', 'Uncommon', 'Rare', 'Super Rare'):
        out.append(g('naruto-ccg-rarity-symbols', 'How to read Naruto CCG rarity dots'))
    if {'1st Edition', 'Unlimited'} <= set(c.get('ed') or []):
        out.append(g('naruto-ccg-1st-edition-vs-unlimited', 'How to tell 1st Edition from Unlimited'))
    if r == 'Alt Art /20':
        out.append(g('naruto-ccg-alt-art-20', 'All 20 Alt Art /20 cards and how to spot one'))
    elif c.get('s') == '20' and CARD_INDEX.get('alt:' + c['n']):
        out.append(g('naruto-ccg-alt-art-20', 'About this card’s limited Alt Art /20 version'))
    # SEO keyword audit (Dec 6 2026): the PSA guide had 9 links in. Link it from every card with a graded sale.
    if any(k != 'Raw' for ed in grade_ranges(c).values() for k in ed):
        out.append(g('naruto-ccg-psa-grading-guide', 'How PSA grades Naruto cards'))
    out = [x for x in out if x]
    return f'<p class="mt guides">Collector guides: {" · ".join(out)}</p>\n' if out else ''


def card_a(c):
    return f'<a href="/card/{slug(c)}/">{e(c["name"])} {e(c["n"])}</a>'


SHARED_PROMO_NUMBERS = {'PR068'}   # two different promos printed with this number; the second is filed as <n>B

PROMO_RE = re.compile(r'^(.*?) promo \((\w+) foil\)$', re.I)


def foil_note(c, s):
    """A short "about this version" paragraph from the card's printings, set and rarity. Returns '' when we have nothing solid."""
    v = c.get('v') or []
    vs = set(v)
    rw = (c['r'] if known_rar(c) else 'card')
    out = []
    # Promo foil pairs (PS002 Diamond = Gen Con, PS002B Wavy = E3): name both, link the other.
    m = PROMO_RE.match(c.get('note') or '')
    # Two different promos printed with the same number (PR068 Killer Bee / Sasuke): the second is filed with a B.
    # Only numbers David confirmed are listed in SHARED_PROMO_NUMBERS (other B promos may be foil pairs or unchecked).
    twin = (CARD_INDEX.get('P:' + (c['n'][:-1] if c['n'].endswith('B') else c['n'] + 'B'))
            if c['s'] == 'P' and c['n'].removesuffix('B') in SHARED_PROMO_NUMBERS else None)
    if twin and twin['name'] != c['name'] and not m:
        num = c['n'].removesuffix('B')
        out.append(f'Bandai printed two different promos with the number {e(num)}: this {e(c["name"])} and '
                   f'{card_a(twin)}. Both cards say {e(num)}; we list one as {e(num)}B to keep them apart.')
    elif c['s'] == 'P' and m:
        sib = CARD_INDEX.get('P:' + (c['n'][:-1] if c['n'].endswith('B') else c['n'] + 'B'))
        m2 = PROMO_RE.match((sib or {}).get('note') or '')
        if sib and m2:
            out.append(f'This card in {m.group(2).title()} foil is the exclusive {e(m.group(1))} promo, while the '
                       f'<a href="/card/{slug(sib)}/">{e(m2.group(2).title())} foil variant</a> is the {e(m2.group(1))} promo.')
        else:
            out.append(f'This is the {e(m.group(1))} promo, printed in {e(m.group(2).lower())} foil.')
    elif c['s'] == 'P' and re.search(r' promo$', c.get('note') or ''):
        main = CARD_INDEX.get('n:' + c['n'])
        ev = c['note'][:-6]
        out.append(f'This is the {e(ev)} promo printing.' + (f' The regular pack version is {card_a(main)} from {e(CARD_INDEX["set:" + main["s"]]["name"])}.' if main and main['name'] == c['name'] else ''))
    elif 'Alt Art /20' in vs:
        base = CARD_INDEX.get('n:' + c['n'].replace('-ALT', ''))
        out.append('One of the 20 alternate arts Bandai made to mark Tales of the Gallant Sage, the 20th set, printed full art with a very shiny finish. '
                   'Only 20 copies of this art exist, randomly inserted into booster and blister packs.'
                   + (f' The regular version is {card_a(base)}.' if base else ''))
    elif vs == {'Normal', 'Diamond foil', 'Wavy foil'}:
        out.append(f'This {e(rw)} comes three ways: a normal (non-foil) card, a diamond foil and a wavy foil. On these foils the card name stays non-foil. '
                   'Listings often just say "foil", so check which pattern the photos show: the two don\'t always sell for the same price.')
    elif vs == {'Normal', 'Prism foil', 'Spiral foil'}:
        out.append(f'This {e(rw)} comes as a normal card, a prism foil and a spiral foil. The Chosen is the only set with these two foils, '
                   'so a foil from this set is never diamond or wavy.')
    elif vs == {'Normal', 'Flat foil'}:
        out.append(f'This {e(rw)} comes in two finishes: a normal card and a flat foil (sometimes called full foil). '
                   'From Approaching Wind on, flat foil was the only foil finish.')
    elif 'Super Rare' in vs:
        # David, Dec 7: every Super Rare has one printing, "Super Rare". "Full art" was a description, not a printing
        # (later sets have non-full-art Super Rares too). The gold-lettering line is only confirmed for sets 1-18.
        early = c['s'].isdigit() and int(c['s']) <= 18
        out.append('Super Rares were printed one way only' + (', with gold foil lettering on the name and three dots after the copyright line' if early else '')
                   + '. There is no separate normal and foil version, so "foil" and "non-foil" listings of this card are the same card.'
                   + (' This one also has a Black &amp; Gold foil version, printed only in 1st Edition.' if any('Black & Gold' in x for x in v) else ''))
    elif vs == {'Starter (no foil)'}:
        out.append('A starter deck card. It was printed without a foil version.')
    elif vs == {'Black & Gold'}:
        out.append(f'Printed in Black &amp; Gold foil for the {e(s["name"].replace(" (tin)", ""))} collector tin.')
    if not out:
        return ''
    # Reverse links: a main-set card that also has a promo or an Alt Art /20 version.
    for k in ('promo:' + c['n'], 'alt:' + c['n']):
        o = CARD_INDEX.get(k)
        if o and o is not c and c['s'] != 'P' and 'Alt Art /20' not in vs:
            out.append(f'A {"limited Alt Art /20" if k.startswith("alt") else e((o.get("note") or "promo").replace(" promo", "") + " promo")} version of this card also exists: {card_a(o)}.')
    eds = [x for x in (c.get('ed') or []) if x]
    if len(eds) > 1:
        out.append(f'It was printed in {" and ".join(e(x) for x in eds)}, which sell separately.')
    if 'placeholders until confirmed' in (s.get('notes') or ''):
        out.append('Printing details for this set are still being confirmed.')
    more = f' <a href="{FOIL_ART}">How to tell the foils apart</a>' if foil_art_live() and c['s'] != 'P' else ''
    return f'<section class="aboutv"><h3>About this version</h3><p>{" ".join(out)}{more}</p></section>\n'


ACT_MIN = 2   # placeholder: collector counts show once at least this many people track the card (1 is usually just us)


def activity_line(c):
    a = c.get('act')
    if not a:
        return ''
    n, have, want, slabs, votes = (list(a) + [0] * 5)[:5]
    bits = []
    if n >= ACT_MIN:
        bits.append(f'<b>{n}</b> collectors on Jonin track this card')
        if have: bits.append(f'{have} {"has" if have == 1 else "have"} it')
        if want: bits.append(f'{want} want{"s" if want == 1 else ""} it')
        if slabs: bits.append(f'{slabs} slab{"s" if slabs != 1 else ""} logged')
    if votes:
        bits.append(f'<b>{votes}</b> battle vote{"s" if votes != 1 else ""}' if not bits else f'{votes} battle vote{"s" if votes != 1 else ""}')
    if not bits:
        return ''
    return f'<p class="actline" data-jt="activity-line">{" · ".join(bits)}</p>\n'


def kw_links(traits):
    """Each keyword on the trait line links to the card search filtered by it (David, Dec 4 2026: clickable keywords)."""
    def href(k):
        if k.startswith('Mental Power:'):     # own filter (Dec 4 clean-up)
            return '/#mp=' + quote(k[13:].strip())
        if k.startswith('Name:'):             # not in the Keyword list; search the name instead
            return '/#q=' + quote(k[5:].strip())
        return '/#kw=' + quote(k)
    return ' | '.join(f'<a href="{href(k)}">{e(k)}</a>' for k in (x.strip() for x in traits.split('|')) if k)


COST_ICON = {'土': 'Earth', '水': 'Water', '火': 'Fire', '風': 'Wind', '雷': 'Lightning'}


def cost_icons(html):
    """Cost icons printed inside card text, typed as [[土]] (element chakra, dark disc) or [[3]] (any chakra, orange disc).
    Shown as small round badges like on the card; the element name is the hover/alt text."""
    def one(m):
        k = m.group(1)
        if k in COST_ICON:
            return f'<span class="cic el" title="{COST_ICON[k]}" aria-label="{COST_ICON[k]}">{k}</span>'
        return f'<span class="cic any" title="{k} Chakra" aria-label="{k} Chakra">{k}</span>'
    return re.sub(r'\[\[([土水火風雷]|\d+)\]\]', one, html)


# ---- Card page redesign, Dec 22 2026 (David, mockups approved in chat) ----
# .cp5 on top of .cp3/.cp4: card image, "N for sale" button and Collection / Want / Alert on the left; name and "What it
# sells for" on the right; the shop as its own panel across the page; then About this card. public/card-shop.js fills
# the sales section (card_page_sales, db/155) and the shop (card_listings). What is written here is what Google and
# visitors without scripts see: the last 5 sales and the rough range per grade, same limits as before.

def ver_label(v):
    """A sale's or button's printing in plain words: Normal -> Non-foil, the others as they are."""
    return {'Normal': 'Non-foil', 'Starter (no foil)': 'Starter'}.get(v, v)


def sales_static(c):
    """Sales section body before card-shop.js takes over: grade ranges, the last 5 sales, sign-up line."""
    rs = card_sales(c)
    if not rs:
        return ('<div class="cp-none"><b>No recorded sales yet</b><p>We add sales as they happen. '
                f'<a href="{WORTH_GUIDE}">How to work out what your card is worth →</a></p></div>')
    multi_p, multi_e = len(c.get('v') or []) > 1, len(card_eds(c)) > 1
    pooled = {}
    for grp in ed_grade_ranges(c).values():
        for k, (lo, hi, n) in grp.items():
            o = pooled.get(k)
            pooled[k] = [min(o[0], lo), max(o[1], hi), o[2] + n] if o else [lo, hi, n]
    grs = ''.join(f'<div class="cp-gr cp-sm"><span>{e(k)}</span><b>{"~" + money(pooled[k][0]) if pooled[k][0] == pooled[k][1] else money(pooled[k][0]) + "–" + money(pooled[k][1])}</b>'
                  f'<small>{"only 1 sale" if pooled[k][2] == 1 else str(pooled[k][2]) + " sales"}</small></div>'
                  for k in sorted(pooled, key=lambda k: (k == 'Raw', grade_key(k))))
    rows = ''
    for p, v, d, u, src in rs:
        ebay = u.startswith('https://') and 'ebay.com' in u
        href = u + ('&' if '?' in u else '?') + epn('card-sold', slug(c)).lstrip('&') if ebay else u
        parts = [x for x in (v or '').split(' · ') if x]
        gr = parts.pop() if parts and GRADE_RE.match(parts[-1]) else ''
        eds = [x for x in card_eds(c) if x]
        words = [ver_label(x) for x in parts if (multi_e if x in eds else multi_p)]
        look = 'gold' if gr.endswith(' 10') else 'raw' if gr in ('', 'Raw') else 'slab'
        tag = (f'a class="cp-srow" href="{e(href)}" target="_blank" rel="{"sponsored " if ebay else ""}noopener"' if u.startswith('https://') else 'div class="cp-srow"')
        rows += (f'<{tag}><span class="cp-ph"></span><span class="cp-sb"><em class="cp-bdg {look}">{e(gr or "Raw")}</em></span>'
                 f'<span class="cp-sm"><b>{e(sale_date(d))}</b><small>{e(" · ".join(words))}</small></span>'
                 f'<span class="cp-sp"><b>{money(p)}</b><small>{"See on eBay" if ebay else ""}</small></span></{tag.split()[0]}>')
    return ((f'<div class="cp-grs cp-rng">{grs}</div>' if grs else '')
            + f'<div class="cp-box"><h3>{"Last sale" if len(rs) == 1 else f"Last {len(rs)} sales"}</h3>{rows}'
            '<div class="cp-join"><div><b>See every sale, free</b><p>Plus the full price graph and exact values for every grade and condition.</p></div>'
            '<a class="cp-btn" href="/#signup" data-jt="signup-click" data-jt-from="card-sales">Create free account</a></div></div>')


def sales_section(c):
    """"What it sells for". The data attributes tell card-shop.js the card's versions, editions and free ranges."""
    j = lambda x: e(json.dumps(x, separators=(',', ':'), ensure_ascii=False))
    v = [x for x in (c.get('v') or []) if x]
    base = 'Normal' if 'Normal' in v else (v[0] if v else '')
    v = [x for x in v if x == base] + [x for x in v if x != base]
    num = (re.search(r'\d+', c['n']) or re.search(r'.+', c['n'])).group(0)
    q = re.sub(r'\s+', ' ', 'naruto ' + re.sub(r'[()\[\]]', ' ', re.sub(r'\s*\[.*\]', '', c['name'])) + ' ' + num).strip()
    info = value_title(c)
    return (f'<section class="sl" id="sales" aria-labelledby="slt" data-card="{e(c["s"] + ":" + c["n"])}" data-slug="{slug(c)}" data-name="{e(c["name"] + " " + c["n"])}" '
            f'data-prints="{j([[x, ver_label(x)] for x in v])}" data-eds="{j([x for x in card_eds(c) if x])}" data-ed0="{e(free_ed(c) or card_eds(c)[0])}" '
            f'data-q="{e(q)}" data-nq="{e(NOT_KO)}"{grade_ranges_attr(c)}>'
            f'{info}<p class="slh" data-slh hidden></p><div class="slb" data-slb>{sales_static(c)}</div>'
            f'<p class="rps"><a href="/report-sale/?card={quote(c["s"] + ":" + c["n"])}">Sold this card privately? Report the sale →</a></p></section>')


def shop_section(c):
    """"For sale now": the shop panel. card-shop.js fills it; the member slab box is filled by featured-slabs.js."""
    return ('<section class="shop" id="buy" aria-label="Copies for sale"><div class="shh" data-shh><div><h2>For sale now</h2><p>Copies on eBay right now</p></div></div>'
            f'<div class="shx"><div class="fslabc" data-fslab-card="{e(c["s"] + ":" + c["n"])}" hidden></div>'
            '<div class="cp-shb2" data-shb aria-live="polite"><div class="cp-tiles" aria-hidden="true">' + '<span class="cp-tile cp-sk"></span>' * 4 + '</div>'
            f'<div class="cp-sfoot"><p>{DISCLOSURE.removeprefix("#ad · ")}</p><p class="cp-slk"><a href="{e(shop_url(c, "", "card-shop"))}" target="_blank" rel="sponsored noopener" '
            f'data-jt="ebay-click" data-jt-kind="shop" data-jt-placement="shop-foot" data-jt-card="{slug(c)}">Search eBay for this card ↗</a></p></div></div></div></section>')


def value_title(c):
    """Title of the sales section: one summary line under it, and the fine print folded behind an (i).
    PLACEHOLDER wording for David."""
    ps = (c.get('ps') or '').strip()
    info = ('<details class="pvinfo"><summary aria-label="How these prices work">i</summary><div class="pvinfo-b">'
            '<p>Prices are real sales from eBay and reported private sales, never asking prices. Raw (ungraded) and graded '
            'copies are priced separately.</p><p>A price with one sale shows that sale. With three or more, the '
            'estimate is the middle of the last three, and never above the cheapest copy listed right now. Best offers show the accepted price.</p>'
            f'<p>{HOW_SALES.strip()}</p></div></details>')
    return (f'<div class="pvhd2"><h2 class="pvt" id="slt">What it sells for</h2>{info}</div>'
            f'<p class="pvsum">{e(ps or sales_line(c) or "No sales recorded yet.")}</p>')


PAGE_SALES_CAP = 5   # same as export_cards.CARD_PAGE_SALES: card_recent_sales.json keeps this many per card


def sales_line(c):
    """Fallback summary under "Sold Prices" when the card has sales but no price story (stories need 3+ sales, see
    price_stories.MIN_SALES). Fixes cards with 1-2 sales (raw, graded or private) saying "No sales recorded yet"
    while the boxes below show a sale (David, Dec 12 2026). No dollar amounts, like the stories.
    PLACEHOLDER wording for David."""
    rs = card_sales(c)
    if not rs:
        return ''
    n = len(rs)
    times = ('at least {} times'.format(n) if n >= PAGE_SALES_CAP else
             'once' if n == 1 else 'twice' if n == 2 else f'{n} times')
    try:
        import datetime
        first = datetime.date.fromisoformat(min(r[2] for r in rs if r[2])[:10])
        when = '' if n >= PAGE_SALES_CAP else (' in ' if n == 1 else ' since ') + first.strftime('%B %Y')   # only the newest 5 are here
    except Exception:
        when = ''
    graded = sum(1 for r in rs if grade_of(r[1]) not in ('', 'Raw'))
    mix = 'graded' if graded == n else 'raw' if graded == 0 else 'raw and graded'
    if n > 1 and mix != 'raw and graded':
        mix = 'all ' + mix
    priv = sum(1 for r in rs if (r[4] or '') == 'Private')
    tail = '' if not priv else ', private sale' if priv == n == 1 else ', all private sales' if priv == n else ', incl. private sales'
    return f'Sold {times}{when}, {mix}{tail}.'


def card_text(c):
    """The card's printed text, typed from the scan (card_text table). Trait line, ability name, rules text, flavor quote."""
    t = c.get('tx')
    if not t:
        return ''
    traits, ability, body, flavor = (list(t) + [''] * 4)[:4]
    lines = ''.join(f'<p>{cost_icons(re.sub(r"^(Valid|Requirements|Target|Effect|Continuous|Instant|Trigger|Cost):", r"<b>\1:</b>", e(x)))}</p>' for x in body.split('\n') if x.strip())
    return ('<section class="ctext"><h3>Card text</h3>'
            + (f'<p class="tr">{kw_links(traits)}</p>' if traits else '')
            + (f'<p class="ab">[{e(ability)}]</p>' if ability else '')
            + lines + (f'<p class="fl">{e(flavor)}</p>' if flavor else '') + '</section>\n')


NAME_INDEX = {}       # filled in main(): card name -> every card with that exact name, in set order
SAME_NAME_MAX = 12    # PLACEHOLDER: list other same-name cards by name up to this many; past it, point to the character page


def plural(n, word, many=None):
    return f'{n:,} {word if n == 1 else (many or word + "s")}'


def set_phrase(s):
    """How a set reads in a sentence: 'The Path to Hokage (Set 1)', 'the Untouchables collector tin', 'the Naruto CCG promos'."""
    k = s.get('kind')
    if k == 'Promo':
        return 'the Naruto CCG promos'
    if k == 'Tin':
        return f'the {e(re.sub(r"\s*\(tin\)\s*$", "", s["name"], flags=re.I))} collector tin'
    if k == 'Main':
        return f'<a href="/set/{set_slug(s)}/">{e(s["name"])}</a> (Set {e(s["id"])})'
    return f'<a href="/set/{set_slug(s)}/">{e(s["name"])}</a>'


def about_card(c, s, set_cards, char_lists, chars_by_name):
    """F08 (plan v2): a short paragraph made only from this card's own facts (set, place in the set, rarity, stats,
    character, other cards with the same name), so the ~3,000 card pages with no card text or sales yet aren't
    copies of each other. No guesses: a fact we don't hold is left out. PLACEHOLDER wording for David to edit."""
    out = []
    rel = s.get('rel') or ''
    rel = '' if s.get('kind') == 'Promo' else rel
    what = ' '.join(x for x in (e(c['r']) if known_rar(c) else '', e(c.get('t') or 'card')) if x)
    if (c.get('t') or '').lower() != 'card':
        what += ' card'
    art = 'an' if re.match(r'^[AEIOU]', what) else 'a'
    out.append(f'{e(c["name"])} ({e(c["n"])}) is {art} {what} from {set_phrase(s)} in the original Bandai Naruto CCG'
               + (f', released {e(rel)}.' if rel else '.'))
    chips = []   # card page polish (David, Dec 1): the key counts as chips above the prose
    i = next((k for k, x in enumerate(set_cards) if x is c), None)
    if i is not None and len(set_cards) > 1:
        chips.append(f'<b>#{i + 1}</b> of {len(set_cards)} in the set')
        same_r = sum(1 for x in set_cards if x.get('r') == c['r']) if known_rar(c) else 0
        if 0 < same_r < len(set_cards):   # skip "one of 112 Promos" when the whole set is one rarity
            chips.append(f'The only {e(c["r"])} in the set' if same_r == 1 else
                         f'<b>1</b> of {same_r} {e(c["r"])}{"" if c["r"].endswith("s") or "/" in c["r"] else "s"}')
    stats = []
    if c.get('el'):
        stats.append(f'{e(c["el"])} element')
    if c.get('tc') not in (None, ''):
        stats.append(f'turn cost {e(str(c["tc"]))}')
    if c.get('hc') not in (None, ''):
        stats.append(f'hand cost {e(str(c["hc"]))}')
    if stats:
        vil = c.get('vil')
        out.append('In the game it has ' + ', '.join(stats[:-1]) + (' and ' if len(stats) > 1 else '') + stats[-1]
                   + (f', and it is a {e(vil)} ninja' if vil == 'Rogue Ninja' else f', from the {e(vil)} village' if vil else '') + '.')
    v = c.get('v') or []
    eds = [x for x in (c.get('ed') or []) if x]
    if v:
        n_ver = max(1, len(v)) * max(1, len(eds))
        chips.append(f'<b>{n_ver}</b> version{"" if n_ver == 1 else "s"}')
        out.append(f'Collectors track it as {plural(n_ver, "version")}: {", ".join(e(x) for x in v)}'
                   + (f', each in {" and ".join(e(x) for x in eds)}' if len(eds) > 1 and len(v) > 1 else f', in {" and ".join(e(x) for x in eds)}' if eds else '') + '.')
    keys = {id(x) for x in set_cards}
    seen = set()
    for part in re.split(r'\s*&\s*', c['name']):
        ch = char_of(part, chars_by_name)
        if not ch or ch['slug'] in seen or not char_lists.get(ch['slug']):
            continue
        seen.add(ch['slug'])
        cl = char_lists[ch['slug']]
        here = sum(1 for x in cl if id(x) in keys)
        chips.append(f'<a href="/character/{ch["slug"]}/">{e(ch["name"])}</a>: <b>{len(cl)}</b> card{"" if len(cl) == 1 else "s"}'
                     + (f', {here} in this set' if here > 1 else ''))
    others = [x for x in NAME_INDEX.get(c['name'], []) if x is not c]
    if others and len(others) <= SAME_NAME_MAX:
        out.append(f'Other cards named {e(c["name"])}: '
                   + ', '.join(f'<a href="/card/{slug(x)}/">{e(x["n"])}</a> ({e(SETS_BY_ID[x["s"]]["name"])})' for x in others) + '.')
    elif others:
        out.append(f'{plural(len(others), "other card")} {"is" if len(others) == 1 else "are"} also named {e(c["name"])}.')
    if not c.get('pr') and c.get('pb') is None and not card_sales(c):   # graded/private sales count too (Dec 12)
        out.append('Jonin has no checked sale of this card yet.')
    cs = f'<ul class="facts">{"".join(f"<li>{x}</li>" for x in chips)}</ul>' if chips else ''
    return f'<section class="aboutc"><h3>About this card</h3>{cs}<p>{" ".join(out)}</p></section>\n'


def price_story(c):
    """2-3 plain sentences about how this card has sold, from pipeline/price_stories.py (template sentences, placeholder thresholds)."""
    t = (c.get('ps') or '').strip()
    return f'<section class="pstory"><h3>Price story</h3><p>{e(t)}</p></section>\n' if t else ''




# ---- Card page redesign, Dec 1 2026 (David's brief "Card Detail Page Redesign & Affiliate Revenue Optimization") ----
# One template for every card page: scan on the left (sticky on desktop) with compact collection / want buttons; on the
# right the name, one metadata line, the edition picker, ONE headline value per edition, the Shop on eBay button (the
# only orange button on the page), then Available to buy, Recent sales, Prices by grade, Records & rankings (folded),
# one Jonin Club box, Card details and related cards. Decisions (David, Dec 1): grade prices split by edition; the Shop
# button goes to an eBay search for the card + edition; neutral grade badges with gold for 10s; clicks only, every shop
# link tagged with placement + edition (Umami data-jt-*), no impression events.
GRADER_ORDER = ['Raw', 'PSA', 'BGS', 'CGC', 'SGC', 'TAG']
# eBay Partner Network disclosure (EPN messaging application, Dec 5 2026): EPN's own US wording, placed next to
# every block of eBay links (not only the footer). AD_P is the small line that sits right under a listings heading.
AD = '#ad · As an eBay Partner, Jonin may be compensated if you make a purchase.'
AD_P = '<p class="adn" style="margin:4px 0 12px;font-size:12px;color:var(--mute)">' + AD + '</p>'
DISCLOSURE = AD


def card_eds(c):
    """The card's editions, in order ('' when it has none recorded)."""
    return [x for x in (c.get('ed') or []) if x] or ['']


def free_ed(c):
    """The edition the free typical value (cards.json pr/prv) is for ('' for single-edition cards)."""
    eds = card_eds(c)
    if len(eds) < 2:
        return eds[0]
    return next((x for x in eds if x in (c.get('prv') or '')), '')


def shop_url(c, ed='', spot='card-shop', grade=''):
    """eBay search for this card (+ edition, + grade), with the EPN tag for the spot. Same words as the site's other
    card searches (name + number). 1st Edition adds "1st"; Unlimited (on cards printed in both) leaves out titles that
    say "1st", since an untitled edition counts as Unlimited (David's rule). PLACEHOLDER query wording for David."""
    num = (re.search(r'\d+', c['n']) or re.search(r'.+', c['n'])).group(0)
    q = 'naruto ' + re.sub(r'[()\[\]]', ' ', re.sub(r'\s*\[.*\]', '', c['name'])) + ' ' + num
    if len(card_eds(c)) > 1:
        q += ' 1st' if ed == '1st Edition' else ' -1st' if ed == 'Unlimited' else ''
    if grade == 'Raw':
        q += ' -psa -bgs -cgc -sgc'
    elif grade:
        q += ' "' + grade.lower() + '"'
    q = re.sub(r'\s+', ' ', q).strip() + NOT_KO
    return 'https://www.ebay.com/sch/i.html?_nkw=' + quote(q) + epn(spot, slug(c))


def shop_label(c, ed):
    # Week 1 trust stops (Dec 1): the generic eBay search is a secondary link now; the specific listings lead.
    return f'Search eBay for {ed}' if ed and len(card_eds(c)) > 1 else 'Search eBay for this card'


def ed_sales(c, ed):
    """Free recent sales (newest first) for one edition: rows whose version names that edition, or name none."""
    rs = card_sales(c)
    if not ed or len(card_eds(c)) < 2:
        return rs
    other = [x for x in card_eds(c) if x != ed]
    return [r for r in rs if ed in (r[1] or '') or not any(o in (r[1] or '') for o in other)]


def grade_of(label):
    return (label or '').split(' · ')[-1] if label else ''


def ed_value(c, ed):
    """Headline values for one edition, raw and graded side by side (David, Dec 6 2026: a slab sale never sets the raw
    price, and a raw sale never sets the graded one). Raw: the free typical raw value when it's for this edition, else
    this edition's last raw sale, else "No raw sales yet". Graded: graded_box()."""
    return raw_value(c, ed) + graded_box(c, ed)


def raw_value(c, ed):
    rt, pb = range_text(c), c.get('pb')
    multi = len(card_eds(c)) > 1
    rs = [r for r in ed_sales(c, ed) if grade_of(r[1]) == 'Raw']
    last = rs[0] if rs else None
    edl = f' · {e(ed)}' if multi and ed else ''
    if rt and one_sale(c) and (not multi or ed == free_ed(c)):
        # Week 1 trust stops (David, Dec 1): one sale is a last sale, not a typical value. Rounded for free visitors.
        when = sale_date(c.get('prd') or '')
        return (f'<div class="vmain"><span class="vlab">Ungraded{edl}</span>'
                f'<b class="vnum">about {e(money(c["pr"][0]))}</b>'
                f'<span class="vsub">Last sold{" " + e(when) if when else ""} · only 1 sale</span></div>')
    if rt and (not multi or ed == free_ed(c)):
        bt = basis_text(c)
        return (f'<div class="vmain"><span class="vlab">Ungraded{edl}</span><b class="vnum">{e(rt)}</b>'
                f'<span class="vsub">{e(ver_words(c) or "raw copy")}{"<br>" + e(bt) if bt else ""}</span></div>')
    if last:
        return (f'<div class="vmain"><span class="vlab">Ungraded{edl}</span><b class="vnum">{money(last[0])}</b>'
                f'<span class="vsub">Last sold {e(sale_date(last[2]))}</span></div>')
    if pb is not None and 0 <= pb < len(BANDS) and not multi:
        return f'<div class="vmain"><span class="vlab">Ungraded</span><b class="vnum">{e(BANDS[pb])}</b><span class="vsub">across all raw versions</span></div>'
    return (f'<div class="vmain"><span class="vlab">Ungraded{edl}</span><b class="vnum vnone">No sales yet</b>'
            '<span class="vsub">We add sales as they happen</span></div>')


def graded_box(c, ed):
    """Graded headline box (David, Dec 6 2026): PSA 10, else the highest PSA grade with sales, always labelled with the
    grade. BGS/CGC are in the grade table below, not here. Multi-edition cards show it on the edition it's for; other
    editions show their last PSA sale, else nothing. The full table by grade is in Prices by grade."""
    multi = len(card_eds(c)) > 1
    gt = graded_text(c)
    ged = next((x for x in card_eds(c) if x and x in (c.get('ghv') or '')), '')
    if gt and (not multi or ed == ged or not ged):
        n = c.get('ghn') or 0
        sub = ('only 1 sale' if n == 1 else f'from {n} sales') + ' · <a href="#prices">all grades</a>'
        return (f'<div class="vside vgrd"><span class="vslab">Graded · {e(c.get("ghg") or "")}</span>'
                f'<b class="vsnum">{e(gt)}</b><span class="vsub">{sub}</span></div>')
    rs = [r for r in ed_sales(c, ed) if grade_of(r[1]).startswith('PSA ')]
    if rs:
        last = rs[0]
        return (f'<div class="vside vgrd"><span class="vslab">Graded · {e(grade_of(last[1]))}</span>'
                f'<b class="vsnum">{money(last[0])}</b><span class="vsub">Last sold {e(sale_date(last[2]))} · <a href="#prices">all grades</a></span></div>')
    if any(k != 'Raw' for k in ed_grade_ranges(c).get(ed if multi else card_eds(c)[0]) or {}):
        return ('<div class="vside vgrd"><span class="vslab">Graded</span><b class="vsnum vnone">See grades</b>'
                '<span class="vsub"><a href="#prices">Prices by grade</a></span></div>')
    return ''


# Card page cleanup (David, Dec 6 2026), class .cp4 on top of .cp3: one Alert button (under the scan, no hero pitch),
# one #ad line (above the first affiliate links), no doubled "Promos · PR062 · Promo", Card details + card text in the
# left column, which stays in view; Recent sales right under the price, then Available to buy (with the eBay search
# link at its foot, card-art.js); brighter grey text, "Limited data" as a tag, clearer listing rows.
# Preview on one card first; set to 'all' to roll it out to every card page.
CP4_PREVIEW = 'all'


def cp4(c):
    return CP4_PREVIEW == 'all' or f"{c['s']}:{c['n']}" in CP4_PREVIEW


def hero_block(c, s):
    """Right column, first screen: name, metadata, edition picker, headline value, Shop on eBay, alert, disclosure."""
    new = cp4(c)
    eds = card_eds(c)
    multi = len(eds) > 1
    ped = free_ed(c) if multi and free_ed(c) else eds[0]
    y = set_year(s)
    meta = ' · '.join(x for x in (f'<a href="/set/{set_slug(s)}/">{sym_img(s)}{e(s["name"])}</a>', f'<span class="cnum">{e(c["n"])}</span>',
                                     f'<a href="/year/{y}/">{y}</a>' if y else '',
                                     e(c['r']) if known_rar(c) and not (new and c['r'].lower() in s['name'].lower()) else '') if x)
    tabs = ''
    if multi:
        tabs = ('<div class="vtabs" role="tablist" aria-label="Edition">'
                + ''.join(f'<button type="button" role="tab" data-ed="{e(x)}" aria-selected="{"true" if x == ped else "false"}" '
                          f'tabindex="{0 if x == ped else -1}">{e(x)}</button>' for x in eds) + '</div>')
    vals = ''.join(f'<div class="hval" data-ved="{e(x)}"{"" if x == ped else " hidden"}>{ed_value(c, x)}</div>' for x in eds)
    hrefs = ''.join(f' data-href-{i}="{e(shop_url(c, x, "card-shop"))}" data-label-{i}="{e(shop_label(c, x))}"' for i, x in enumerate(eds)) if multi else ''
    shop = (f'<a class="shopbtn" href="{e(shop_url(c, ped, "card-shop"))}" target="_blank" rel="sponsored noopener" '
            f'data-jt="ebay-click" data-jt-kind="shop" data-jt-placement="hero" data-jt-edition="{e(ped)}" data-jt-card="{slug(c)}"'
            f'{hrefs} data-eds="{e("|".join(eds))}">{e(shop_label(c, ped))}<span aria-hidden="true"> ↗</span></a>')
    # Alerts pitch (David, Dec 5 2026): a real button where people want the card, a one-line explainer, and a
    # "would have caught N listings" proof line that card-art.js fills from card_alert_proof() (db/093). PLACEHOLDER wording.
    alert = (f'<div class="apitch"><a class="alertlink" href="/alerts/?add={quote(c["s"] + ":" + c["n"])}" data-qalert="{e(c["s"] + ":" + c["n"])}" '
             'data-jt="alerts-click" data-jt-placement="hero-pitch"><span aria-hidden="true">🔔</span> Get pinged when this lists</a>'
             '<p class="apl">Free. A ping on the site, by Discord DM or email the moment a copy hits eBay.</p>'
             '<p class="apf" data-aproof hidden></p></div>')
    # "11 listings now · cheapest raw $X total" (Week 1 trust stops, Dec 1): filled by card-art.js from the same listings
    # as Available to buy, and placed before the generic eBay search, which is now a secondary link.
    live = '<a class="hlive" href="#buy" data-hlive hidden></a>'
    if new:   # .cp5 (Dec 22 2026): just the name and the facts line; versions live in the sales section, eBay in the shop
        return f'<div class="hero"><h1>{e(c["name"])} <span class="h1n">{e(c["n"])}</span></h1><p class="hmeta">{meta}</p>{firsts_badges(c)}</div>'
    return (f'<div class="hero"><h1>{e(c["name"])} <span class="h1n">{e(c["n"])}</span></h1><p class="hmeta">{meta}</p>{firsts_badges(c)}{tabs}'
            f'<div class="hvals">{vals}</div>{live}<div class="hcta">{shop}{alert}</div><p class="disc">{DISCLOSURE}</p>'
            # Featured vendor slab of this card, if one is live (public/featured-slabs.js, db/094; David Dec 5 2026).
            f'<div class="fslabc" data-fslab-card="{e(c["s"] + ":" + c["n"])}" hidden></div></div>')


def grade_key(k):
    p = k.split(' ', 1)
    gi = GRADER_ORDER.index(p[0]) if p[0] in GRADER_ORDER else 99
    try:
        g = -float(p[1]) if len(p) > 1 else 0
    except ValueError:
        g = 0
    return (gi, g)


def ed_grade_ranges(c):
    """{edition: {grade: [lo, hi, n]}} for the card's editions (export_cards.grade_ranges, split by edition Dec 1).
    Single-edition cards fold every key into their one edition. An older pooled file (grade -> [..]) is read as one
    group, so a build never breaks while the export catches up."""
    global _GRADE_RANGES
    if _GRADE_RANGES is None:
        grade_ranges_attr(c)
    g = (_GRADE_RANGES or {}).get(c['s'] + ':' + c['n']) or {}
    if g and all(isinstance(v, list) for v in g.values()):
        g = {'': g}
    eds = card_eds(c)
    if len(eds) < 2:
        merged = {}
        for grp in g.values():
            for k, v in grp.items():
                if k in merged:   # same grade under two keys ('' and the edition): widen the band, add the counts
                    a = merged[k]
                    merged[k] = [min(a[0], v[0]), max(a[1], v[1]), a[2] + v[2]]
                else:
                    merged[k] = list(v)
        return {eds[0]: merged} if merged else {}
    return {x: g[x] for x in eds if g.get(x)}


def grade_table(c):
    """Prices by grade, one table per edition (the edition picker shows one at a time; without JS both show, each
    labelled). Rough sold ranges are free; exact values by version stay Jonin Club."""
    gr = ed_grade_ranges(c)
    if not gr:
        return ''
    eds = card_eds(c)
    multi = len(eds) > 1
    ped = free_ed(c) if multi and free_ed(c) else eds[0]
    pooled = len(c.get('v') or []) > 1
    # Week 1 trust stops (Dec 1): the Raw row of the headline edition must not disagree with the headline value. Same
    # sales behind both -> the row shows the headline numbers; different sales (foils pooled here) -> say so.
    hl_ed = ped if c.get('pr') else None
    differs = False
    out = ''
    for ed in eds:
        rows = gr.get(ed) or {}
        cap = f'<h3>{e(ed)}</h3>' if multi else ''
        if not rows:
            out += f'<div class="gtab" data-ved="{e(ed)}">{cap}<p class="mt">No {e(ed)} sales logged yet.</p></div>'
            continue
        trs = ''
        for k in sorted(rows, key=grade_key):
            lo, hi, n = rows[k]
            if k == 'Raw' and ed == hl_ed:
                if n == (c.get('prn') or 0):
                    lo, hi = c['pr']
                else:
                    differs = True
            gold = ' gold' if k in ('PSA 10', 'BGS 10') else ''
            trs += (f'<tr><th scope="row"><span class="gb{gold}{" raw" if k == "Raw" else ""}">{e(k)}</span></th>'
                    f'<td class="num">{money(lo) if lo == hi else money(lo) + "–" + money(hi)}</td>'
                    f'<td class="cnt">{n} sale{"s" if n != 1 else ""}</td>'
                    f'<td class="act"><a href="{e(shop_url(c, ed, "card-grade", k))}" target="_blank" rel="sponsored noopener" '
                    f'data-jt="ebay-click" data-jt-kind="shop" data-jt-placement="grade-table" data-jt-edition="{e(ed)}" '
                    f'data-jt-grade="{e(k)}" data-jt-card="{slug(c)}">Shop {e(k)} ↗</a></td></tr>')
        out += (f'<div class="gtab" data-ved="{e(ed)}">{cap}<table><thead><tr><th scope="col">Grade</th><th scope="col" class="num">Sold for</th>'
                f'<th scope="col" class="cnt">Sales</th><th scope="col"><span class="vh">Shop</span></th></tr></thead><tbody>{trs}</tbody></table></div>')
    note = ('Rough sold ranges from approved sales' + (', all foils of an edition together' if pooled else '')
            + (f'. The value at the top counts {e(ver_words(c) or "one version")} copies only, so the Raw row can differ'
               if differs else '')
            + f'. <a href="/club/?card={quote(c["s"] + ":" + c["n"])}&amp;name={quote(c["name"])}">Exact values by version are free with a Jonin account</a>.')
    return (f'<section class="cpsec" id="prices"><h2>Prices by grade</h2>{out}<p class="mt fine">{note}</p></section>')


# No-sales card pages (3,600-odd) point to the worth guide instead of promising a price (SEO plan 3.5).
NO_SALES = ('<div class="pxfree" data-static><p class="mt">No sales recorded for this card yet. '
            f'<a href="{WORTH_GUIDE}">How to work out what your card is worth →</a></p></div>')


def sales_block(c):
    """Recent sales, built into the page for Google (last 5, any version). acct.js keeps its rules: signed-in members get
    their 10, Jonin Club gets the full breakdown in place of the a.pxt row. The edition picker filters the rows."""
    ps = (c.get('ps') or '').strip()
    rb = recent_block(c).replace('<h4 class="pxfh">Recent sales</h4>', '')
    lock = (f'<a class="pxt" href="/club/?card={quote(c["s"] + ":" + c["n"])}&amp;name={quote(c["name"])}" '
            'aria-label="Every sale by edition, foil and grade, free with a Jonin account">'
            '<span>Every sale by edition, foil and grade, with estimates</span><b>Sign in free →</b></a>')
    head = '' if cp4(c) else f'<p class="mt fine">{e(ps) + " " if ps else ""}Sold prices, not current asking prices.{HOW_SALES}</p>'
    return (f'<section class="cpsec px" id="sales"><h2>Recent sales</h2>{head}'
            f'{rb or NO_SALES}{lock}'
            f'<p class="mt fine rps"><a href="/report-sale/?card={quote(c["s"] + ":" + c["n"])}">Sold this card privately? '
            'Report the sale →</a></p></section>')


def rank_links(c, ranks, pops):
    """Most valuable / most popular / article links, plain text (no emoji badges), for Records & rankings."""
    arts = AB.FEATURED.get(c['s'] + ':' + c['n']) or []
    li = []
    if ranks:
        li.append('<li><span>Most valuable</span>' + ' · '.join(
            f'<a href="/character/{ch["slug"]}/most-valuable/">#{r} {e(ch["label"])}</a>' for ch, r in ranks) + '</li>')
    if pops:
        li.append('<li><span>Most popular</span>' + ' · '.join(
            f'<a href="/most-popular/">#{r} overall</a>' if ch is None else
            f'<a href="/character/{ch["slug"]}/most-popular/">#{r} {e(ch["label"])}</a>' for ch, r in pops) + '</li>')
    li += [f'<li><span>Featured in</span><a href="/articles/{sl}/">{e(t)}</a></li>' for sl, t in arts]
    return f'<ul class="ranks">{"".join(li)}</ul>' if li else ''


def records_block(c, ranks, pops):
    """Records & rankings: record sale (photo), price history chart, list ranks. Folded (tertiary), still in the HTML."""
    t = c.get('top') or []
    rec = ''
    if len(t) > 4 and t[4] and not sale_photo(c):
        rec = (f'<p class="rec">Record sale: <b>{money(t[4])}</b> · {e(t[2])}{" · " + e(sale_date(t[3])) if len(t) > 3 and t[3] else ""}</p>')
    body = rank_links(c, ranks, pops) + rec + f'<div class="recgrid">{sold_slab(c)}{history_block(c)}</div>'
    if not (rank_links(c, ranks, pops) or rec or sold_slab(c) or history_block(c)):
        return ''
    return f'<details class="cpsec recs"><summary><h2>Records &amp; rankings</h2></summary>{body}</details>'


def club_box(c):
    """One Jonin Club box (replaces the blurred teaser and the repeated upgrade links). Only real, live benefits.
    Hidden for members (html.jmem)."""
    # A <p> label, not an H2: the upsell isn't part of the card's content outline (SEO audit M4).
    return ('<aside class="clubbox"><div><p class="clubh">Free with a Jonin account</p><ul>'
            '<li>Alerts the moment a card you want is listed: on the site, by Discord DM or email</li>'
            '<li>Every sale of every card, by edition, foil and grade</li>'
            '<li>An estimate and average sold price for every version</li>'
            '<li>Alt Art /20 sniper alerts</li></ul></div>'
            f'<a class="clubgo" href="/club/?card={quote(c["s"] + ":" + c["n"])}&amp;name={quote(c["name"])}" data-jt="premium-click" '
            'data-jt-placement="card-club-box">Sign up free</a></aside>')


def rel_tile(x):
    """Related-card tile with the free price range, when the card has one."""
    t = tile(x, SETS_BY_ID[x['s']])
    rt = range_text(x)
    return t.replace('</a>', f'<span class="tpx">{e(rt)}</span></a>', 1) if rt else t


DESC_MAX = 160   # Google shows about 155-160 characters (SEO audit M2)


def desc_fit(parts, limit=DESC_MAX):
    """Join description sentences in order. The first always goes in; each later one only if the whole still fits."""
    out = parts[0].strip()
    for p in parts[1:]:
        if p and len(out) + 1 + len(p) <= limit:
            out += ' ' + p
    return out


def guide_tile(c):
    """Price guide tile. The guide groups cards by their best-ever sale (often a graded copy), while the free range is
    for the card's most common version, so a "$200+" card can read "last sold about $12". Both lines are labelled so
    they don't contradict each other: "Raw: $10–$15" and "Top sale $200+ · PSA 10 · Nov 2026"."""
    t = tile(c, SETS_BY_ID[c['s']])
    rt, tc = range_text(c), top_caption(c, exact=False)
    gt = graded_tile_price(c)
    extra = ((f'<span class="tpx">Raw: {e(rt)}</span>' if rt else f'<span class="tpx">{e(gt)}</span>' if gt else '')
             + (f'<span class="tpx tsub">{e(tc)}</span>' if tc else ''))
    return t.replace('</a>', extra + '</a>', 1) if extra else t


def pg_tile(c, rank=None, mode='raw', cls=''):
    """Price guide tile. Dec 17 2026 (David: the page didn't make sense, raw range shown but cards ranked by their
    best graded sale): each view shows ONE price, the same number the view ranks and groups by.
    Raw view: what a raw copy usually sells for. Graded view: the highest graded sale (see guide_graded).
    Reading order: the card, a small label, the big price, the name, then set and number (muted)."""
    s = SETS_BY_ID[c['s']]
    src = c.get('th') or c.get('img') or ''
    img = (f'<img loading="lazy" decoding="async" src="{e(src)}" alt="{e(card_alt(c, s))}" width="750" height="1050">'
           if re.match(r'^https://', c.get('img') or '') else f'<span class="noimg sm"><b>{e(c["n"])}</b></span>')
    if mode == 'graded':
        grade, val, when = guide_graded(c)
        chip = f'<span class="pgt-g{" g10" if grade.endswith(" 10") else ""}">{e(grade)}</span>'
        lab = '<span class="pgt-l">Top graded sale</span>'
        foot = f'<span class="pgt-top">{chip}{f"<span class=pgt-w>Sold {e(when)}</span>" if when else ""}</span>'
    else:
        val = tile_price(c).replace('Last sold ~', '~')
        lab = f'<span class="pgt-l">Raw copies sell for{" · 1 sale" if one_sale(c) else ""}</span>'
        foot = ''
    rk = f'<span class="pgt-rk">#{rank}</span>' if rank else ''
    cl = cls or (' r1' if rank == 1 else '')
    return (f'<a class="pgt{cl}" href="/card/{slug(c)}/" data-card="{e(c["s"] + ":" + c["n"])}">'
            f'<span class="pgt-art">{img}{rk}</span><span class="pgt-tx">{lab}<b class="pgt-p">{e(val)}</b>'
            f'<span class="pgt-n">{e(c["name"])}</span><span class="pgt-s">{e(s["name"])} · <span class="nw">{e(c["n"])}</span></span>{foot}</span></a>')


def card_has_value(c):
    """A recorded sale, a price band or a last-sale price: the card page can answer "what is it worth"."""
    return bool(card_sales(c)) or c.get('pb') is not None or bool(c.get('pr')) or bool(c.get('gh'))


def card_indexable(c):
    """Thin-page rule (David, 2026-12-02): a card page is shown to search engines once it has something of its own,
    a sale/price (card_has_value) or its live card text (card_text table). Until then it stays on the site for
    visitors but is noindex and out of the sitemap, so Google spends its crawl on the filled-out pages. Pages come
    back on their own at the next Sync as sales and card text arrive. PLACEHOLDER rule for David to revisit."""
    tx = c.get('tx') or []
    return card_has_value(c) or bool(len(tx) > 2 and (tx[2] or '').strip())


def card_page(c, s, prev, nxt, chars_by_name=None, set_cards=(), char_lists=None, ranks=None, pops=None):
    img = c.get('img') if re.match(r'^https://', c.get('img') or '') else ''
    url = f'{SITE}/card/{slug(c)}/'
    eds = [x for x in (c.get('ed') or []) if x]
    # "value" in the title and the "worth?" question only when the card has sale data: a recorded sale, a price band or a
    # last-sale price (SEO plan 2.1, David 2026-12-01). The 3,600-odd cards with none don't promise a price.
    has_val = card_has_value(c)
    # Within ~70 characters (audit fixes, David Dec 1): "| Jonin" goes first, then the set name. PLACEHOLDER order.
    # Only main-set names are dropped: tournament packs and promos reuse card numbers, so they need the set to stay unique.
    y0 = set_year(s)
    st = s['name'] if s.get('kind') == 'Main' else slab_set(s)
    title = T.fit([(f"{y0} " if y0 else '', None), ('Naruto CCG ', None), (f"{st} ", 2 if s.get('kind') == 'Main' else None),
                   (f"{c['name']} {slab_num(c)}", None), (' value' if has_val else '', None), (T.BRAND, 1)])
    y = set_year(s)
    rt = range_text(c)
    band = BANDS[c['pb']] if c.get('pb') is not None and 0 <= c['pb'] < len(BANDS) else ''
    # SEO plan 2.3: identity and the price sentence always lead; the card facts and printings follow only while the
    # description stays within DESC_MAX, so Google doesn't cut it mid-sentence.
    # A name that starts with "The" and no year in front would read "the The Second Hokage" (SEO audit Dec 6).
    who = f"{y} {c['name']}" if y else re.sub(r'^The ', '', c['name'])
    desc = desc_fit([
        (f"What is the {who} {slab_num(c)} from {s['name']} worth? " if has_val else
         f"The {who} {slab_num(c)} from {s['name']}: no recorded sales yet. ")
        + (f"The only recorded sale of a raw {ver_words(c) + ' ' if ver_words(c) else ''}copy was about {money(c['pr'][0])}"
           f"{' on ' + sale_date(c.get('prd')) if c.get('prd') else ''}." if one_sale(c) else
           f"A typical raw {ver_words(c) + ' ' if ver_words(c) else ''}copy sells for {rt}." if rt else
           f"Price range: {band}." if band else
           f"A {c['ghg']} copy {'last sold for ' + graded_text(c).removeprefix('last sold ') if graded_one(c) else 'sells for ' + graded_text(c)}." if c.get('gh') else ''),
        f"{rar_word(c)}{(c['el'] + ' ') if c.get('el') else ''}{c['t']} card, {slab_set(s).split(':')[0]} of the Bandai Naruto CCG.",
        f"Printings: {', '.join(c.get('v') or [])}{'; ' + ' and '.join(eds) if eds else ''}."])
    psa = (f'<a href="{e(PSA_POP + PSA[c["s"]])}" target="_blank" rel="noopener">PSA pop report · {e(set_label(s))}</a>'
           if c['s'] in PSA else '<a href="https://www.psacard.com/pop/tcg-cards" target="_blank" rel="noopener">PSA pop report</a>')
    psa += f'<a href="{CGC_POP}" target="_blank" rel="noopener">CGC pop report</a>'
    # SEO plan 3.4: the scan is the card page's largest image above the fold, so it loads first.
    art = (f'<img src="{e(img)}" alt="{e(card_alt(c, s))}" width="750" height="1050" fetchpriority="high">'
           if img else f'<div class="noimg"><b>{e(c["n"])}</b><span>{e(c["t"])} · scan coming soon</span></div>')
    cy = set_year(s)
    rows = [*([('Year', f'<a href="/year/{cy}/">{cy}</a>')] if cy else []),
            ('Set', f'<a class="stag" href="/set/{set_slug(s)}/">{sym_img(s)}{e(s["name"])}</a>'
                    f'<span class="ddsub">{e(set_label(s))}{" · " + e(s["rel"]) if s.get("rel") else ""}</span>'),
            ('Number', f'<span class="cnum">{e(c["n"])}</span>'), *([('Rarity', e(c['r']))] if known_rar(c) else []), ('Type', e(c['t'])),
            *[(k, detail_html(f, c[f])) for k, f in (('Element', 'el'), ('Turn cost', 'tc'), ('Hand cost', 'hc'), ('Village', 'vil'))
              if c.get(f) not in (None, '')],   # approved scan details (cards.json el/tc/hc/vil), with the scan-cut icon
            ('Editions', ', '.join(e(x) for x in eds) or '—'),
            ('Printings', ', '.join(e(v) for v in (c.get('v') or [])))]
    cl = char_links_for(c, chars_by_name or {})
    if cl:
        rows.insert(2 if cy else 1, ('Character', cl))
        chs = []
        for x in re.split(r'\s*&\s*', c['name']):
            ch = char_of(x, chars_by_name or {})
            if ch and ch['slug'] + ':' + ch['label'] not in chs:
                chs.append(ch['slug'] + ':' + ch['label'])
        # Votes row removed from the card page (redesign, David 2026-11-30); voting stays on the character pages.
    if c.get('note'):
        rows.append(('Note', e(c['note'])))
    dk = [SEALED_BY_ID[x] for x in (c.get('dk') or []) if x in SEALED_BY_ID]
    if dk:   # the theme / starter decks whose card list has this card (deck_cards, 2026-11-30)
        rows.append(('Sealed products', ', '.join(f'<a href="/sealed/{e(x["slug"])}/#inside">{e(x["name"])}</a>' for x in dk)))
    # F07 (plan v2): the page is about one card. No Product, Offer or price properties: Jonin doesn't sell the card,
    # and price wording (A07) isn't settled. The scan is the page's main image, with the same words as its alt text.
    thing = {'@type': 'Thing', 'name': f"{c['name']} ({c['n']})", 'description': desc, 'url': url,
             'identifier': c['n'],
             **({'image': [x for x in (img, sale_photo(c) if ranks else '') if x]} if img or (ranks and sale_photo(c)) else {}),
             'isPartOf': {'@type': 'CreativeWork', 'name': f"Naruto CCG · {s['name']}", 'url': f'{SITE}/set/{set_slug(s)}/'}}
    page_ld = {'@type': 'WebPage', '@id': url, 'url': url, 'name': title, 'about': thing,
               'isPartOf': {'@type': 'WebSite', 'name': 'Jonin', 'url': SITE + '/'}}
    if img:
        page_ld['primaryImageOfPage'] = {'@type': 'ImageObject', 'contentUrl': img, 'caption': card_alt(c, s)}
    ld = ld_json({'@context': 'https://schema.org', '@graph': [
        page_ld,
        crumbs(('Naruto CCG cards', SITE + '/'), ('Sets', SITE + '/sets/'), (s['name'], f'{SITE}/set/{set_slug(s)}/'), (f"{c['name']} {c['n']}", url))]})
    nav = ''.join([
        f'<a class="pn" href="/card/{slug(prev)}/" rel="prev">‹ {e(prev["n"])} {e(prev["name"])}</a>' if prev else '<span></span>',
        f'<a class="pn" href="/card/{slug(nxt)}/" rel="next">{e(nxt["n"])} {e(nxt["name"])} ›</a>' if nxt else '<span></span>'])
    links = (f'<p class="plinks"><a href="{e(sold(card_q(c), 'slab', c))}" target="_blank" rel="sponsored noopener" data-jt="ebay-click" data-jt-kind="slab">eBay sold · slabs ↗</a>'
             f'<a href="{e(sold(card_q(c), 'raw', c))}" target="_blank" rel="sponsored noopener" data-jt="ebay-click" data-jt-kind="raw">eBay sold · raw ↗</a>{psa}'
             '<a href="/price-guide/">Naruto CCG price guide</a></p>')
    new = cp4(c)
    slot = f'<div class="fsslot" data-fsslot data-kind="{"graded" if c.get("gh") and not c.get("pr") else "raw"}"{grade_ranges_attr(c)}></div>'
    if new:   # .cp4 (David, Dec 6): panels Value (price + sales tabs), Buy (listings), About this card (this section)
        side_det, mid = '', ''
        det_head, det_text = f'<h2 data-hk="札">About this card</h2><dl>{det_cells(rows)}</dl>{card_text(c)}', ''
    else:
        side_det, mid = '', f'{slot}\n{sales_block(c)}'
        det_head, det_text = f'<h2>Card details</h2><dl>{det_cells(rows)}</dl>', card_text(c)
    body = f'''<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/sets/">Sets</a> › <a href="/set/{set_slug(s)}/">{e(s["name"])}</a> › {e(c["n"])}</nav>
{'<link href="https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@600;700&amp;display=swap" rel="stylesheet">' if new else ''}
<article class="cardpage cp3{' cp4 cp5' if new else ''}">
{'<div class="cp-top">' if new else ''}<div class="side"><div class="art" data-card="{e(c["s"] + ":" + c["n"])}" data-alt="{e(card_alt(c, s))}">{art}</div>{printing_switch(c)}<script src="/card-art.js?v={file_version('card-art.js')}" defer></script>
{'<a class="jumpb" href="#buy" data-jump data-jt="jump-listings" hidden></a>' if new else ''}
<div class="cacts"><button type="button" class="cact" data-collgo data-jt="track-click">{'Collection' if new else '＋ Add to collection'}</button><button type="button" class="cact" data-wantgo data-jt="want-click">{'' if new else '♡ '}Want</button><button type="button" class="cact" data-qalert="{e(c["s"] + ":" + c["n"])}" data-alertgo data-jt="alert-click">{'' if new else '🔔 '}Alert</button></div>
<section class="coll" id="coll" data-card="{e(c["s"] + ":" + c["n"])}" data-name="{e(c["name"] + " · " + c["n"])}"></section><script src="/card-coll.js?v={file_version('card-coll.js')}" defer></script>{f'<script src="/card-shop.js?v={file_version("card-shop.js")}" defer></script>' if new else ''}<script src="/quick-alert.js?v={file_version('quick-alert.js')}" defer></script><script src="/featured-slabs.js?v={file_version('featured-slabs.js')}" defer></script>
{side_det}</div>
<div class="info">
<div class="cnav">{f'<a href="/card/{slug(prev)}/" aria-label="Previous card: {e(prev["name"])} {e(prev["n"])}" data-key="prev">‹</a>' if prev else ''}{f'<a href="/card/{slug(nxt)}/" aria-label="Next card: {e(nxt["name"])} {e(nxt["n"])}" data-key="next">›</a>' if nxt else ''}</div>
{hero_block(c, s)}
{f'<p class="disc">{DISCLOSURE}</p>{sales_section(c)}</div></div>{shop_section(c)}<div class="info more">' if new else ''}
{mid}
{'' if new else grade_table(c)}
{records_block(c, ranks, pops)}
{club_box(c)}
<section class="cpsec cpdet{' pnl pabout' if new else ''}">{det_head}
{about_card(c, s, set_cards, char_lists or {}, chars_by_name or {})}{foil_note(c, s)}
<h3 class="resh">Collector resources</h3>{quick_links(c, s, set_cards, char_lists or {}, chars_by_name or {})}{card_guides(c, s)}{links}{det_text}
<p class="mt sellnote"><a href="/sell/" data-jt="sell-click" data-jt-from="card-page">Have this card? We buy collections, any size →</a>{(' · ' + x) if (x := AB.guide_link('how-to-sell-naruto-cards', 'How and where to sell Naruto cards')) else ''}</p>
<p class="slabname"><span>Slab label: {e(slab_name(c, s))}</span><button type="button" class="fbcard" data-fb data-fbcard>Something wrong or missing? Tell us</button></p></section>
{newbie('card')}
</div>
</article>
<nav class="prevnext">{nav}</nav>
{related_rows(c, s, set_cards, char_lists or {}, chars_by_name or {}, ())}
'''
    if not card_indexable(c):   # thin page: noindex (links still followed), no canonical, no structured data
        return drop_canonical(HEAD.format(title=e(title), desc=e(desc), url=url, img=e(img or SITE + '/og.png'),
                                          tw='summary_large_image', ld='<meta name="robots" content="noindex">') + body + FOOT)
    return HEAD.format(title=e(title), desc=e(desc), url=url, img=e(img or SITE + '/og.png'),
                       tw='summary_large_image', ld=ld) + body + FOOT


RAR_NAME = {'C': 'Common', 'U': 'Uncommon', 'R': 'Rare', 'SR': 'Super Rare', 'ALT': 'Alt Art /20', 'UR': 'Ultra Rare',
            'P': 'Promo', 'F': 'Starter', '': 'Unknown'}
RAR_ORDER = ['C', 'U', 'R', 'SR', 'UR', 'ALT', 'P', 'F', '']
TYPE_ORDER = ['Ninja', 'Jutsu', 'Mission', 'Client']
EL_ORDER = ['Fire', 'Water', 'Wind', 'Lightning', 'Earth', 'Void']
VIL_ICON = {'Leaf': 'leaf', 'Sand': 'sand', 'Sound': 'sound', 'Mist': 'mist', 'Rain': 'rain', 'Rock': 'rock', 'Cloud': 'cloud',
            'Rogue Ninja': 'rogue'}
FOIL_KEY = {'Flat foil': 'flat', 'Full foil': 'flat', 'Diamond foil': 'diamond', 'Diamond': 'diamond', 'Wavy foil': 'wavy',
            'Wavy': 'wavy', 'Prism foil': 'prism', 'Prism': 'prism', 'Spiral foil': 'spiral', 'Spiral': 'spiral',
            'Diamond-checkered foil': 'prism', 'Diamond-spiral foil': 'spiral', 'Flat': 'flat'}


def print_label(v):
    """Short button label for a printing (Dec 4 2026 printing switch). PLACEHOLDER wording."""
    if v == 'Normal':
        return 'Non-foil'
    if v == 'Starter (no foil)':
        return 'Starter'
    if v in ('Flat foil', 'Full foil', 'Flat'):
        return 'Flat foil'   # David Dec 22 2026: "Flat" alone was confusing; the other foils keep their short names
    return re.sub(r' foil$', '', v) if v in FOIL_KEY else v


def printing_switch(c):
    """Printing switch under the card image (David, Dec 4 2026): one button per printing when a card has more than one.
    card-art.js fills in the photos from Supabase scans; a printing with no photo yet says so. The first button is the
    printing the main scan shows (Normal when the card has one)."""
    v = [x for x in (c.get('v') or []) if x]
    if len(v) < 2:
        return ''
    base = 'Normal' if 'Normal' in v else v[0]
    v = [base] + [x for x in v if x != base]
    def sw(x):
        return f'<span class="fx f-{FOIL_KEY[x]}" aria-hidden="true"></span>' if x in FOIL_KEY else ''
    btn = ''.join(f'<button type="button" data-pr="{e(x)}" aria-pressed="{"true" if x == base else "false"}">'
                  f'{sw(x)}{e(print_label(x))}</button>' for x in v)
    return (f'<div class="pswrap"><div class="psw" role="group" aria-label="Show printing" data-base="{e(base)}">{btn}</div>'
            '<p class="pswcap" aria-live="polite"></p></div>')


def rs_html(k):
    n = {'U': 1, 'R': 2, 'SR': 3}.get(k)
    inner = '<i></i>' * n if n else {'C': 'C', 'ALT': '/20', 'UR': 'UR', 'P': 'PR', 'F': 'ST', '': '?'}.get(k, e(k))
    return f'<span class="rs rs-{e(k or "X")}" title="{e(RAR_NAME.get(k, k))}">{inner}</span>'


def el_icon(v, cls='bi'):
    return f'<img class="{cls}" src="/icons/el-{e(str(v).lower())}.png" alt="" width="20" height="20">' if v in EL_ORDER else ''


def vil_icon(v, cls='bi'):
    return f'<img class="{cls}" src="/icons/vil-{VIL_ICON[v]}.png" alt="" width="20" height="20">' if v in VIL_ICON else ''


def vil_word(v):
    return 'Rogue' if v == 'Rogue Ninja' else v


def bkey(v):
    return re.sub(r'[^a-z0-9]+', '', str(v).lower()) or 'x'


def breakdown(title, key, rows, total, note=''):
    """One breakdown card: a stacked bar plus a row per value. Rows are (value, label_html, count); each row filters the grid."""
    if not rows or not total:
        return ''
    bar = ''.join(f'<i class="b-{e(key)} b-{e(key)}-{e(bkey(v))}" style="width:{c / total * 100:.2f}%" title="{e(str(v))}: {c}"></i>'
                  for v, _l, c in rows)
    lis = ''.join(f'<li><button type="button" class="bdrow" data-f="{e(key)}" data-v="{e(str(v))}" aria-pressed="false">'
                  f'<span class="bdsw b-{e(key)} b-{e(key)}-{e(bkey(v))}"></span><span class="bdl">{lab}</span>'
                  f'<span class="bdn">{c}</span><span class="bdp">{round(c / total * 100)}%</span></button></li>'
                  for v, lab, c in rows)
    nt = f'<p class="bdnote">{note}</p>' if note else ''
    return f'<div class="bd"><h3>{e(title)}</h3><div class="bdbar">{bar}</div><ul>{lis}</ul>{nt}</div>'


def set_tile(c, s, main=True, cap=None):
    img = (f'<img loading="lazy" decoding="async" src="{e(c.get("th") or c["img"])}" alt="{e(card_alt(c, s))}" width="750" height="1050">'
           if re.match(r'^https://', c.get('img') or '') else f'<span class="noimg sm"><b>{e(c["n"])}</b></span>')
    pr = c.get('pr')
    px = ''
    if cap is not None:
        px = f'<span class="tpx ttop">{e(cap)}</span>' if cap else ''
    elif pr:
        px = f'<span class="tpx{" t1" if one_sale(c) else ""}">{e(tile_price(c))}</span>'
    elif c.get('gh'):   # no raw sales: the graded headline, labelled with its grade (Dec 6 2026)
        px = f'<span class="tpx{" t1" if graded_one(c) else ""}">{e(graded_tile_price(c))}</span>'
    else:
        px = '<span class="tpx none">No recorded sale yet</span>'   # Week 1: a blank price was ambiguous
    fl = list(dict.fromkeys(FOIL_KEY[v] for v in (c.get('v') or []) if v in FOIL_KEY))
    foils = ''.join(f'<span class="fx f-{k}" title="{e(k.title())} foil"></span>' for k in fl)
    attrs = {'card': c['s'] + ':' + c['n'], 'name': (c['name'] + ' ' + c['n']).lower(), 'n': c['n'], 'r': c.get('src') or '',
             't': c.get('t') or '', 'el': c.get('el') or '', 'vil': c.get('vil') or '',
             'tc': '' if c.get('tc') is None else c['tc'], 'hc': '' if c.get('hc') is None else c['hc'],
             'px': pr[1] if pr else '', 'pl': pr[0] if pr else '', 'foil': '1' if foils else ''}
    if not main:   # the Most valuable row: no data-card, so set-progress.js doesn't count these twice
        attrs = {}
    da = ' '.join(f'data-{k}="{e(v)}"' for k, v in attrs.items())
    meta = rs_html(c.get('src') or '') + el_icon(c.get('el'), 'ti') + vil_icon(c.get('vil'), 'ti')
    if c.get('tc') is not None:
        meta += f'<span class="tcost" title="Turn cost {c["tc"]}">{c["tc"]}</span>'
    fc = f'<span class="fchips">{foils}</span>' if foils else ''
    return (f'<a class="tile st" href="/card/{slug(c)}/" {da}><span class="tart">{img}{fc}</span>'
            f'<span class="tt">{e(c["name"])}</span><span class="tn">{e(c["n"])} · {e(c.get("t") or "")}</span>'
            f'<span class="tmeta">{meta}</span>{px}</a>')


SET_INTEL = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'set_intel.json')
_INTEL = None


def set_intel(set_id):
    """Confirmed intel for a set (pipeline/set_intel.json, exported from Supabase set_intel), grouped by field."""
    global _INTEL
    if _INTEL is None:
        _INTEL = json.load(open(SET_INTEL, encoding='utf-8')) if os.path.exists(SET_INTEL) else {}
    return _INTEL.get(set_id) or []


def intel_block(s):
    rows = set_intel(s['id'])
    if not rows:
        return ''
    groups = {}
    for r in rows:
        groups.setdefault(r.get('field') or 'Notes', []).append(r)
    out = ''
    for f, rs in groups.items():
        items = ''
        for r in rs:
            src = ''
            if r.get('source_name'):
                nm = e(r['source_name'])
                src = (f'<a href="{e(r["source_url"])}" target="_blank" rel="noopener">{nm}</a>'
                       if re.match(r'^https://', r.get('source_url') or '') else nm)
                src = f'<span class="isrc">Source: {src}</span>'
            items += f'<li><b>{e(r["topic"])}</b><p>{e(r["detail"])}</p>{src}</li>'
        out += f'<div class="ig"><h3>{e(f)}</h3><ul>{items}</ul></div>'
    return (f'<section class="setsec" id="intel"><div class="sechd"><h2>Set intel</h2>'
            f'<span class="mt0">Confirmed by Jonin from collectors and trade sources. Know something we don\u2019t? '
            f'<button type="button" class="linkbtn" data-fb>Tell us</button></span></div><div class="igrid">{out}</div></section>')


ONLY_1ST = {'Black & Gold foil'}   # PLACEHOLDER until editions are stored per printing (David, 2026-11-30)


def set_prints(cards):
    """Master-set size: every printing x edition of every card (the definition lives in sets_build.combos)."""
    return sum(len(SB.combos(c)) for c in cards)


SET_KIND_NAMES = {'Main': 'Main sets', 'Tournament pack': 'Tournament packs', 'Tin': 'Collector tins', 'Promo': 'Promos'}


def set_neighbors(s, sets):
    """The set before and after this one, within the same kind (Set 4 ↔ Set 5, Tournament Pack 1 ↔ 2)."""
    same = [x for x in sets if x.get('kind') == s.get('kind')]
    i = next(k for k, x in enumerate(same) if x is s)
    return (same[i - 1] if i else None), (same[i + 1] if i + 1 < len(same) else None)


def set_links_block(s, cards, sets, chars, char_lists, by_set=None):
    """F03 (plan v2) + Sets redesign: links from a set page to the characters in it (most cards first), its guides,
    the releases either side (with their pictures), its year and every set. All plain links."""
    keys = {id(c) for c in cards}
    cc = sorted(((ch, sum(1 for c in char_lists.get(ch['slug'], []) if id(c) in keys)) for ch in chars),
                key=lambda x: -x[1])
    cc = [(ch, n) for ch, n in cc if n]

    def chip(ch, n):
        mv = f'<a class="cc-mv" href="/character/{ch["slug"]}/most-valuable/">Most valuable</a>' if ch.get('mv') else ''
        return (f'<li><a class="cc-a" href="/character/{ch["slug"]}/"><img src="/chars/{ch["slug"]}.webp" alt="" width="44" height="44" loading="lazy">'
                f'<span><b>{e(ch["label"])}</b><small>{n} card{"s" if n != 1 else ""} in this set</small></span></a>{mv}</li>')
    TOPN = 12
    chars_html = ''
    if cc:
        more = (f'<details class="cc-more"><summary>All {len(cc)} characters</summary><ul class="ccg">{"".join(chip(*x) for x in cc[TOPN:])}</ul></details>'
                if len(cc) > TOPN else '')
        chars_html = (f'<section class="setsec others" id="characters"><div class="sechd"><h2>Characters in {e(s["name"])}</h2>'
                      f'<a class="seclink" href="/characters/">All characters →</a></div>'
                      f'<ul class="ccg">{"".join(chip(*x) for x in cc[:TOPN])}</ul>{more}</section>\n')
    y = set_year(s)
    more = ' · '.join(x for x in (
        f'<a href="/year/{y}/">Every Naruto CCG set from {y}</a>' if y else '',   # every set year has a /year/ page (value_pages.years_of)
        '<a href="/sets/">All Naruto CCG sets</a>', '<a href="/sealed/">Sealed products</a>', '<a href="/price-guide/">Price guide</a>') if x)
    return chars_html + set_guides(s) + SB.neighbors_block(s, sets, by_set or {s['id']: cards}) + f'<p class="mt">{more}</p>\n'


def set_guides(s):
    """SEO brief 2026-12-01: contextual links from a set page to the collector guides that apply to it."""
    g, out, sid = AB.guide_link, [], str(s.get('id'))
    if s.get('kind') == 'Main':
        out.append(g('naruto-ccg-rarity-symbols', 'How to read the rarity dots'))
        where = 'bottom edge' if (s.get('stamp') or '').lower().startswith('bottom') else 'top left corner' if s.get('stamp') else ''
        out.append(g('naruto-ccg-1st-edition-vs-unlimited',
                     f'Finding the 1st Edition stamp ({where} in this set)' if where else 'Finding the 1st Edition stamp'))
        foils = [re.sub(r'\s*\(.*\)$', '', f) for f in (s.get('foils') or [])]
        if foils:
            two = [f for f in foils if f not in ('Flat foil', 'Black & Gold')]
            text = (f'{two[0]} vs {two[1].lower()} foils explained' if len(two) == 2 else
                    'Flat foil and Black &amp; Gold Super Rares explained' if 'Black & Gold' in foils else
                    'Flat foil explained' if 'Flat foil' in foils else 'Foil types explained')
            out.append(g('naruto-ccg-foil-types', text))
        if sid == '20':
            out.append(g('naruto-ccg-alt-art-20', 'The 20 Alt Art /20 cards in this set'))
    elif s.get('kind') == 'Promo':
        out.append(g('naruto-ccg-rarity-symbols', 'How to spot a Naruto CCG promo', '#promos'))
    out.append(g('naruto-ccg-set-list', 'Every set in release order'))
    out = [x for x in out if x]
    # Any other published article that declares this set (sets: in its front matter), so new guides reach set pages
    # without code changes here.
    out += AB.set_extra_links(s, skip={m for x in out for m in re.findall(r'/articles/([^/"#]+)/', x)})
    if not out:
        return ''
    hub = '<a href="/articles/">All collector guides</a>'
    return f'<p class="mt guides">Collector guides for {e(s["name"])}: {" · ".join(out)} · {hub}</p>\n'


def set_h1_tail(s):
    """SEO plan 2.7: the set H1 reads "Fateful Reunion – Naruto CCG Set 13". The tail is visually hidden because the
    kicker right above already shows it (same pattern as the card number in card H1s)."""
    return 'Naruto CCG ' + {'Main': set_label(s), 'Promo': 'promo card list'}.get(s.get('kind'), 'set')


def set_page(s, cards, sets=(), chars=(), char_lists=None, by_set=None, votes=None, cards_by_key=None):
    url = f'{SITE}/set/{set_slug(s)}/'
    priced = any(c.get('pb') is not None or c.get('pr') for c in cards)   # SEO plan 2.7: no price promise without prices
    if s.get('kind') == 'Promo':
        # Keyword owner map (Dec 6 2026): the promo set page owns "Naruto promo cards list"; the promo guide owns the history.
        title = T.branded(f"Naruto CCG Promo Card List: All {len(cards)} Promos{' & Prices' if priced else ''}")
    else:
        title = T.branded(f"{s['name']} Card List{' & Prices' if priced else ''} · Naruto CCG {set_label(s)}")
    n = len(cards)
    by_set = by_set or {s['id']: cards}
    st = SB.set_stats(s, cards, SP.for_set(s['id']))
    tot = st[0]

    def cnt(key):
        out = {}
        for c in cards:
            v = c.get(key) or ''
            out[v] = out.get(v, 0) + 1
        return out

    rc = cnt('src')
    rar_rows = [(k, f'{rs_html(k)} {e(RAR_NAME.get(k, k))}', rc[k]) for k in RAR_ORDER if rc.get(k)]
    rar_txt = ', '.join(f'{c} {RAR_NAME.get(k, k)}' for k, _l, c in rar_rows)
    mp = f", {tot['master']:,} printings for the master set" if tot['master'] != n else ''
    kind_word = {'Main': 'main set', 'Tournament pack': 'tournament pack', 'Tin': 'collector tin', 'Promo': 'promo collection'}.get(s.get('kind'), 'release')
    if n:
        # content pass (Dec 1): ~160 chars, and "values" only when the set has cards with recorded sales.
        # Optional parts drop in order (master-set printings, then the rarity breakdown) while it runs long.
        n_priced = sum(1 for c in cards if c.get('pb') is not None)
        tail = (f". {n_priced} have recorded sales." if n_priced else ". Sealed products and characters too.")
        lead = f"{s['name']} ({set_label(s)}{', ' + s['rel'] if s.get('rel') else ''}) Bandai Naruto CCG {kind_word} checklist: all {n} cards"
        sr = next((c for k, _l, c in rar_rows if k == 'SR'), 0)
        for rt, m in ((rar_txt, mp), (rar_txt, ''), (f'{sr} Super Rare{"s" if sr != 1 else ""}' if sr else '', ''), ('', '')):
            desc = f"{lead}{' (' + rt + ')' if rt else ''}{m}{tail}"
            if len(desc) <= 160:
                break
    else:
        desc = (f"{s['name']} ({set_label(s)}{', ' + s['rel'] if s.get('rel') else ''}), a Bandai Naruto CCG {kind_word}. "
                "Its card list isn't on Jonin yet: what is known, and its sealed product.")
    tcn = cnt('t')
    type_rows = [(k, e(k), tcn[k]) for k in TYPE_ORDER if tcn.get(k)] + \
                [(k, e(k), v) for k, v in tcn.items() if k and k not in TYPE_ORDER]
    ec = cnt('el')
    el_rows = [(k, el_icon(k) + e(k), ec[k]) for k in EL_ORDER if ec.get(k)]
    el_known = sum(x[2] for x in el_rows)
    vc = cnt('vil')
    vil_rows = sorted([(k, vil_icon(k) + e(vil_word(k)), v) for k, v in vc.items() if k], key=lambda x: -x[2])
    ninjas = tcn.get('Ninja', 0)
    vil_known = sum(x[2] for x in vil_rows)
    el_note = f'{el_known} of {n} cards read so far' if el_known < n else ''
    vil_note = (f'Ninja cards · {vil_known} of {ninjas} read so far' if vil_known < ninjas else 'Ninja cards')
    bds = (breakdown('Rarity', 'r', rar_rows, n) + breakdown('Card type', 't', type_rows, n)
           + breakdown('Element', 'el', el_rows, el_known, el_note) + breakdown('Village', 'vil', vil_rows, vil_known, vil_note))

    foils = s.get('foils') or []
    foil_html = ''.join(f'<span class="hfoil"><span class="fx f-{FOIL_KEY.get(f, "flat")}"></span>{e(f)}</span>' for f in foils) or '—'
    eds = SB.editions_of(s)
    prints = tot['master']
    n_sealed = tot['sealed']
    facts = [('Released', e(s.get('rel') or 'Not confirmed')), ('Unique cards', f'{n:,}' if n else 'Not documented'),
             ('Editions', (e(SB.editions_line(s)) + guide_more('naruto-ccg-1st-edition-vs-unlimited', 'How to tell')) if eds else '—')]
    if n and prints != n:
        facts.append(('Master set', f'{prints:,} printings <span class="spx-why" title="Every printing and edition of every card: each foil, 1st Edition and Unlimited.">ⓘ</span>'))
    facts.append(('Foils', foil_html))
    if n_sealed:
        facts.append(('Sealed', f'<a href="#sealed">{n_sealed} product{"s" if n_sealed != 1 else ""}</a>'))
    priced = [c for c in cards if c.get('pr')]
    art = SB.set_art(s, cards)
    sym = f'<img class="hsym" src="{e(s["symbol"])}?v={SYMV}" alt="{e(s["name"])} set symbol" width="80" height="80">' if s.get('symbol') else ''
    art_html = (f'<div class="hart">{SB.art_img(art, "hart-img", True)}{sym}</div>' if art else f'<div class="hsymw">{sym}</div>')
    kicker = f'{e(set_label(s))}{" · " + e(s["code"]) if s.get("code") and s["code"] != s["id"] else ""} · Bandai Naruto CCG'
    sealed = SP.set_block(s['id'], s['name'])
    intel = intel_block(s)
    highlights = SB.highlights_block(s, cards, votes, cards_by_key or {}) if n else ''
    value = SB.value_block(s, cards) if n else ''
    panel = SB.coll_panel(s, cards, st)
    chars_html = set_links_block(s, cards, list(sets) or [s], chars, char_lists or {}, by_set)
    # 'Your progress' left the jump bar (Dec 7 2026): the panel sits right under it.
    jumps = [('highlights', 'Highlights', bool(highlights)),
             ('cards', f'Checklist ({n})' if n else 'Checklist', bool(n)), ('sealed', 'Sealed', bool(sealed)), ('value', 'Value', bool(value)),
             ('breakdown', 'Breakdown', bool(bds)), ('intel', 'History', bool(intel)), ('characters', 'Characters', 'id="characters"' in chars_html)]
    jump = ''.join(f'<a href="#{h}">{t}</a>' for h, t, ok in jumps if ok)
    rar_chips = ''.join(f'<button type="button" class="chip fc" data-f="r" data-v="{e(k)}" aria-pressed="false">{rs_html(k)}'
                        f'<span>{e(RAR_NAME.get(k, k))}</span></button>' for k, _l, _c in rar_rows)
    type_chips = ''.join(f'<button type="button" class="chip fc" data-f="t" data-v="{e(k)}" aria-pressed="false"><span>{e(k)}</span></button>'
                         for k, _l, _c in type_rows)
    foil_chip = ('<button type="button" class="chip fc" data-f="foil" data-v="1" aria-pressed="false">'
                 '<span class="fx f-diamond"></span><span>Has foils</span></button>') if any(c.get('v') and any(v in FOIL_KEY for v in c['v']) for c in cards) else ''
    own_chips = ''.join(f'<button type="button" class="chip fc" data-f="own" data-v="{k}" aria-pressed="false"><span>{lab}</span></button>'
                        for k, lab in (('have', 'Owned'), ('miss', 'Missing'), ('want', 'On my wants')))
    el_opts = ''.join(f'<option value="{e(k)}">{e(k)} ({c})</option>' for k, _l, c in el_rows)
    vil_opts = ''.join(f'<option value="{e(k)}">{e(vil_word(k))} ({c})</option>' for k, _l, c in vil_rows)
    sorts = [('num', 'Set number'), ('name', 'Name A–Z'), ('rar-d', 'Rarity: high to low'), ('rar', 'Rarity: low to high')]
    if priced:
        sorts += [('px', 'Raw value: high to low'), ('px-a', 'Raw value: low to high')]
    fav = SB.favorites(s, cards, votes, cards_by_key or {}, top=10 ** 6, min_votes=1)
    votes_of = {c['s'] + ':' + c['n']: v for c, v in fav}
    if votes_of:
        sorts.append(('pop', 'Most voted'))
    if any(c.get('tc') is not None for c in cards):
        sorts += [('tc', 'Turn cost: low to high'), ('tc-d', 'Turn cost: high to low')]
    if el_rows:
        sorts.append(('el', 'Element'))
    if vil_rows:
        sorts.append(('vil', 'Village'))
    sorts.append(('own', 'Copies you own'))
    sort_opts = ''.join(f'<option value="{k}"{" class=mine-opt hidden disabled" if k == "own" else ""}>{v}</option>' for k, v in sorts)
    el_sel = f'<select id="sel-el" aria-label="Element"><option value="">Any element</option>{el_opts}</select>' if el_rows else ''
    vil_sel = f'<select id="sel-vil" aria-label="Village"><option value="">Any village</option>{vil_opts}</select>' if vil_rows else ''
    grid = ''.join(set_tile(c, s).replace(' data-foil=', f' data-pop="{votes_of.get(c["s"] + ":" + c["n"], "")}" data-foil=', 1) for c in cards)
    note = f'<p class="hnote">{e(s["notes"])}</p>' if s.get('notes') else ''
    fact_html = ''.join(f'<div><dt>{k}</dt><dd>{v}</dd></div>' for k, v in facts)
    if n:
        cards_html = (
            f'<section class="setsec" id="cards"><div class="sechd"><h2>{e(s["name"])} card checklist</h2>'
            f'<a class="seclink" href="/#set={quote(s["id"])}">Open in the full database →</a></div>\n'
            f'<div class="sbar" id="setfilters"><input type="search" id="sq" placeholder="Search this set: name or number" aria-label="Search this set" autocomplete="off">'
            f'{el_sel}{vil_sel}<select id="sel-sort" aria-label="Sort">{sort_opts}</select>'
            '<span class="cview" role="group" aria-label="Checklist view"><button type="button" data-cview="grid" aria-pressed="true">Cards</button>'
            '<button type="button" data-cview="list" aria-pressed="false">List</button>'
            + ('<button type="button" data-cview="prints" aria-pressed="false">Printings</button>' if prints != n else '')
            + '</span></div>\n'
            f'<div class="chips fchipsrow" role="group" aria-label="Rarity">{rar_chips}</div>\n'
            f'<div class="chips fchipsrow" role="group" aria-label="Card type">{type_chips}{foil_chip}</div>\n'
            f'<div class="chips fchipsrow mine-only" role="group" aria-label="Your collection" hidden>{own_chips}</div>\n'
            f'<p class="scount" aria-live="polite"><span id="scount">{n} cards</span> <button type="button" class="linkbtn" id="sclear" hidden>Clear filters</button></p>\n'
            f'<section class="grid setgrid" id="setgrid">{grid}</section>\n'
            '<div class="prints" id="prints" hidden></div>\n'
            f'<p class="none" id="snone" hidden>No cards match. <button type="button" class="linkbtn" data-clear>Clear filters</button></p></section>\n')
    else:
        sealed_for = SP.for_set(s['id'])
        cards_html = (
            '<section class="setsec" id="cards"><div class="sechd"><h2>Card checklist</h2></div>'
            '<div class="sgap"><p><b>No card list is documented for this release yet.</b> Jonin lists it because the release is '
            'recorded in the collector sources the catalog is built from, but which cards it contains (and whether they are '
            'exclusive or reprints from other sets) hasn’t been confirmed, so no checklist or completion is shown.</p>'
            + ('<p>Its sealed product is tracked in the Sealed section, below.</p>' if sealed_for else
               '<p>Have one, or a photo of its contents? <button type="button" class="linkbtn" data-fb>Tell us</button> and it will be added.</p>')
            + '</div></section>\n')
    body = (
        f'<link rel="stylesheet" href="/sets.css?v={file_version("sets.css")}">\n'
        f'<div class="sx"><nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/sets/">Sets</a> › {e(s["name"])}</nav>\n'
        f'<section class="sethero{" has-art" if art else ""}">{art_html}<div class="htxt"><p class="kick">{kicker}</p><h1>{e(s["name"])}<span class="vh"> – {e(set_h1_tail(s))}</span></h1>'
        f'{note}<dl class="hfacts">{fact_html}</dl></div></section>\n'
        f'<nav class="jump snav" aria-label="On this page">{jump}</nav>\n'
        f'{panel}'
        f'{highlights}\n{cards_html}{sealed}\n{value}\n'
        f'{listing_strip("set-strip", set_slug(s), cards, q="naruto ccg " + s["name"], heading=s["name"] + " cards for sale now") if n else ""}'
        + (f'<section class="setsec" id="breakdown"><div class="sechd"><h2>What’s in {e(s["name"])}</h2>'
           f'<span class="mt0">Tap a row to filter the checklist</span></div><div class="bds">{bds}</div></section>\n' if bds else '')
        + f'{intel}\n{chars_html}{newbie("set")}</div>\n'
        + (f'<script src="/set-coll.js?v={file_version("set-coll.js")}" defer></script>\n'
           f'<script src="/set-page.js?v={file_version("set-page.js")}" defer></script>\n'
           # Quick add + want on each card tile (David, Dec 7 2026): public/tile-qa.js, same buttons as the homepage grid.
           f'<script src="/tile-qa.js?v={file_version("tile-qa.js")}" defer></script>\n' if n else ''))
    ld_main = {'@type': 'CollectionPage', 'name': title, 'description': desc, 'url': url, 'numberOfItems': n,
               **({'image': art['full']} if art and re.match(r'^https://', art['full']) else
                  {'image': s['symbol']} if re.match(r'^https://', s.get('symbol') or '') else {}),
               'isPartOf': {'@type': 'CollectionPage', 'name': 'Every Naruto CCG Set', 'url': SITE + '/sets/'}}
    if n:
        ld_main['mainEntity'] = {'@type': 'ItemList', 'name': f'{s["name"]} card checklist', 'numberOfItems': n,
                                 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': f'{c["name"]} {c["n"]}',
                                                      'url': f'{SITE}/card/{slug(c)}/'} for i, c in enumerate(cards)]}
    ld = ld_json({'@context': 'https://schema.org', '@graph': [
        ld_main, crumbs(('Naruto CCG cards', SITE + '/'), ('Sets', SITE + '/sets/'), (s['name'], url))]})
    og = art['full'] if art and re.match(r'^https://(jonin\.cards|img\.jonin\.cards)/', art['full']) else SITE + '/og.png'
    return HEAD.format(title=e(title), desc=e(desc), url=url, img=e(og), tw='summary_large_image', ld=ld) + body + FOOT


NEWS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'news')


def fmt_date(iso):
    d = datetime.date.fromisoformat(iso)
    return d.strftime('%B ') + str(d.day) + d.strftime(', %Y')


def load_news():
    """Articles live in pipeline/news/<slug>.html: a <!--meta {json} --> block, then the article body HTML."""
    out = []
    for f in sorted(os.listdir(NEWS)) if os.path.isdir(NEWS) else []:
        if not f.endswith('.html'):
            continue
        raw = open(os.path.join(NEWS, f), encoding='utf-8').read()
        m = re.match(r'\s*<!--meta\s*(\{.*?\})\s*-->\s*(.*)$', raw, re.S)
        if m:
            meta = json.loads(m.group(1))
            meta['body'] = m.group(2)
            out.append(meta)
    return sorted(out, key=lambda a: a['published'], reverse=True)


def news_page(a):
    url = f"{SITE}/news/{a['slug']}/"
    title = T.branded(a['title'])
    ld = ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'NewsArticle', 'headline': a['title'], 'description': a['description'], 'url': url,
         'image': a.get('image') or SITE + '/og.png', 'datePublished': a['published'], 'dateModified': a.get('updated') or a['published'],
         'author': AUTHOR,
         'publisher': {'@type': 'Organization', 'name': 'Jonin', 'logo': {'@type': 'ImageObject', 'url': SITE + '/icon-512.png'}}},
        crumbs(('Naruto CCG cards', SITE + '/'), ('News', SITE + '/news/'), (a.get('short') or a['title'], url))]})
    upd = f" · Updated {fmt_date(a['updated'])}" if a.get('updated') and a['updated'] != a['published'] else ''
    body = (f'<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/news/">News</a> › {e(a.get("short") or a["title"])}</nav>\n'
            f'<article class="news"><h1>{e(a["title"])}</h1><p class="mt">{fmt_date(a["published"])}{upd}</p>\n{a["body"]}</article>\n'
            + IG_END)
    return HEAD.format(title=e(title), desc=e(a['description']), url=url, img=e(a.get('image') or SITE + '/og.png'),
                       tw='summary_large_image', ld=ld) + body + FOOT


# News categories, in filter-tab order. A post sets one with "category" in its meta block.
NEWS_CATS = ['New Game', 'Market', 'Big Sales', 'Events']


def news_cat_key(c):
    return re.sub(r'[^a-z0-9]+', '-', (c or '').lower()).strip('-')


def news_tile(a, featured):
    """One post on /news/: the 1200x630 cover (public/img/news/<slug>.jpg) when there is one, otherwise the card
    image from the meta shown whole on a dark panel. The newest post is the big featured tile."""
    img = a.get('image') or ''
    if img.startswith(SITE + '/img/news/'):
        pic = f'<span class="ncov"><img src="{e(img[len(SITE):])}" alt="" width="1200" height="630" loading="{"eager" if featured else "lazy"}"></span>'
    elif img and not img.endswith('/og.png'):
        pic = f'<span class="ncov ncard"><img src="{e(img)}" alt="" loading="lazy"></span>'
    else:
        pic = '<span class="ncov nnone"><img src="/logo-mark.png" alt="" width="190" height="160" loading="lazy"></span>'
    cat = a.get('category') or ''
    return (f'<a class="newstile{" newsfeat" if featured else ""}" href="/news/{a["slug"]}/" data-cat="{news_cat_key(cat)}">{pic}'
            f'<span class="ntx">{f"<span class=ncat>{e(cat)}</span>" if cat else ""}<b>{e(a["title"])}</b>'
            f'<span class="mt">{fmt_date(a["published"])}</span><span class="nds">{e(a["description"])}</span></span></a>')


NEWS_FILTER_JS = ('<script>(function(){var t=[].slice.call(document.querySelectorAll(".newsf .chip")),n=[].slice.call(document.querySelectorAll(".newstile"));'
                  'function pick(k){t.forEach(function(c){var on=c.getAttribute("data-cat")===k;c.classList.toggle("on",on);c.setAttribute("aria-pressed",on?"true":"false")});'
                  'n.forEach(function(x){x.hidden=!!k&&x.getAttribute("data-cat")!==k});document.querySelector(".newsgrid").classList.toggle("filtered",!!k)}'
                  't.forEach(function(c){c.addEventListener("click",function(){pick(c.getAttribute("data-cat"))})})})();</script>\n')


def news_index(arts):
    url = f'{SITE}/news/'
    title = 'Naruto Card Game News & Collector Updates | Jonin'
    desc = 'News on Naruto trading card games: Bandai\'s new Naruto Card Game (2027), the original Bandai Naruto CCG (2006–2013) and collecting.'
    items = ''.join(news_tile(a, i == 0) for i, a in enumerate(arts))
    cats = [c for c in NEWS_CATS if any(a.get('category') == c for a in arts)]
    chips = ''.join(f'<button type="button" class="chip" data-cat="{news_cat_key(c)}" aria-pressed="false">{e(c)}</button>' for c in cats)
    tabs = (f'<nav class="chips newsf" aria-label="Filter news"><button type="button" class="chip on" data-cat="" aria-pressed="true">All</button>{chips}</nav>\n'
            if len(cats) > 1 else '')
    body = (f'<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › News</nav>\n<section class="sethead"><h1>Naruto Card Game News</h1>'
            f'<p class="lede">Naruto card game news, from Bandai\'s new 2027 game to the original CCG.</p></section>\n'
            f'{tabs}<section class="newsgrid">{items}</section>\n'
            + (NEWS_FILTER_JS if tabs else ''))
    ld = ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'CollectionPage', 'name': title, 'description': desc, 'url': url},
        crumbs(('Naruto CCG cards', SITE + '/'), ('News', url))]})
    return HEAD.format(title=e(title), desc=e(desc), url=url, img=e(SITE + '/og.png'), tw='summary_large_image', ld=ld) + body + FOOT


PAGES = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pages')


def load_pages():
    out = []
    for f in sorted(os.listdir(PAGES)) if os.path.isdir(PAGES) else []:
        if f.endswith('.html'):
            raw = open(os.path.join(PAGES, f), encoding='utf-8').read()
            m = re.match(r'\s*<!--meta\s*(\{.*?\})\s*-->\s*(.*)$', raw, re.S)
            if m:
                meta = json.loads(m.group(1)); meta['body'] = m.group(2); out.append(meta)
    return out


COVERAGE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sales_coverage.json')
SOURCE_NAMES = {'eBay': 'eBay', 'Fanatics': 'Fanatics Collect (via Card Ladder)', 'Alt': 'Alt (via Card Ladder)'}


def coverage_block(cov=None):
    """/help/ "What the data covers" (content pass, Dec 1): the counts from pipeline/sales_coverage.json
    (export_cards.sales_coverage), so the methodology page states how much data the prices rest on and since when.
    Empty when the file is missing, so the page never shows made-up numbers."""
    if cov is None:
        cov = json.load(open(COVERAGE, encoding='utf-8')) if os.path.exists(COVERAGE) else {}
    if not cov.get('sales') or not cov.get('first'):
        return ''
    src = '; '.join(f'{SOURCE_NAMES.get(k, e(k))}: {v:,}' for k, v in cov.get('sources', {}).items())
    pct = round(100 * cov['cards'] / cov['total_cards']) if cov.get('total_cards') else None
    first = fmt_date(cov['first']); last = fmt_date(cov['last'])
    pend = (f'<li><b>{cov["pending"]:,}</b> more recorded sales are waiting to be checked. They don\'t count until they are.</li>'
            if cov.get('pending') else '')
    return ('<h2 id="coverage">What the data covers</h2>\n'
            f'<p>As of the latest recorded sale ({last}):</p>\n<ul>\n'
            f'<li><b>{cov["sales"]:,}</b> sales count toward prices ({src}).</li>\n'
            f'<li>They cover <b>{cov["cards"]:,}</b> of the {cov["total_cards"]:,} cards in the database'
            + (f' (about {pct}%)' if pct is not None else '') + '. The rest show "No sales yet".</li>\n'
            f'<li><b>{cov["graded"]:,}</b> are graded copies and <b>{cov["raw"]:,}</b> are raw.</li>\n'
            f'<li>The earliest sale on Jonin is from <b>{first}</b>. Jonin has no sales from when the cards were in print (2006–2013), so prices show what copies sell for now, not what they cost new.</li>\n'
            f'{pend}</ul>\n')


def plain_page(a):
    url = f"{SITE}/{a['slug']}/"
    if '<!--coverage-->' in a['body']:
        a = dict(a, body=a['body'].replace('<!--coverage-->', coverage_block()))
    ld = ''
    if a['slug'] == 'about':   # SEO 4.1: who runs Jonin, for search engines (no prices or offers)
        ld = ld_json({'@context': 'https://schema.org', '@type': 'AboutPage', 'name': a['title'], 'url': url,
                      'description': a['description'],
                      'mainEntity': {'@type': 'Organization', 'name': 'Jonin', 'url': SITE + '/', 'logo': SITE + '/icon-512.png',
                                     'sameAs': ['https://www.instagram.com/jonin.cards/', FB_URL],
                                     'founder': {'@type': 'Person', 'name': 'David'}}})
    body = (f'<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › {e(a["title"])}</nav>\n'
            f'<article class="news"><h1>{e(a["title"])}</h1><p class="mt">Last updated {fmt_date(a["updated"])}</p>\n{a["body"]}</article>\n')
    return HEAD.format(title=e(T.branded(a['title'])), desc=e(a['description']), url=url, img=e(SITE + '/og.png'),
                       tw='summary', ld=ld) + body + FOOT


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    old = open(path, encoding='utf-8').read() if os.path.exists(path) else None
    if old != text:
        open(path, 'w', encoding='utf-8').write(text)
        return 1
    return 0


FP_VER = 'g'   # first letter of lastmod hashes; bump when content_fingerprint() changes so dates carry over
               # 'g' Dec 22 2026: the small print left the fingerprint. 'f' same day: card page redesign moved the same facts around; not a content change, so dates stay
LASTMOD = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lastmod.json')
# Dec 21 2026, one-time: real dates for pages that shared text had re-dated. {url: [date it had, real date]}. Only read
# in the build that switches a page to FP_VER 'e', and only if its date hasn't moved since. Safe to delete after that.
LASTMOD_FIX = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lastmod_fix.json')


def page_path(u):
    rel = u[len(SITE) + 1:]
    return os.path.join(ROOT, rel, 'index.html') if rel else os.path.join(ROOT, 'index.html')


FP_SKIP = (
    r'<details class="pvinfo">.*?</details>',                             # "How these prices work" small print on card pages
    r'<p class="mt sellnote">.*?</p>',                                    # "Have this card?" sell note
    r'<aside class="newbie"[^>]*>.*?</aside>',                            # "New to Jonin?" sign-up note
    r'<p class="(?:qlinks|mt guides|plinks)">.*?</p>',                    # Collector resources link rows
    r'<li><span>(?:Most valuable|Most popular|Featured in)</span>.*?</li>',   # Records & rankings: ranks move with other cards
    r'<li><a href="/character/[^"]*">[^<]*</a>: <b>[\d,]+</b> cards?[^<]*</li>',   # how many cards the character has
)


def content_fingerprint(html):
    """What counts as a page's own content for <lastmod>: its title, meta description and the text a
    reader sees inside <main> (plus image alt text). The shared header, footer, scripts, styles and
    markup (classes, image URLs, link targets) are left out, so a site-wide or layout tweak doesn't
    mark every page as changed (Google stops trusting lastmod when every page claims to change at once)."""
    t = re.search(r'<title>(.*?)</title>', html, re.S)
    d = re.search(r'<meta name="description" content="([^"]*)"', html)
    m = re.search(r'<main\b[^>]*>(.*)</main>', html, re.S)
    body = m.group(1) if m else html
    body = re.sub(r'<script\b.*?</script>|<style\b.*?</style>|<svg\b.*?</svg>|<!--.*?-->', ' ', body, flags=re.S)
    # Dec 10 2026: other cards' tiles ("More from <set>", "More <character> cards", the near-top row) don't count.
    # Their prices moved whenever another card sold, so one sale marked thousands of card pages as changed.
    body = re.sub(r'<section class="(?:cgroup related|neartop)">.*?</section>', ' ', body, flags=re.S)
    # Dec 22 2026: the printing button went from "Flat" to "Flat foil"; a label tweak isn't a content change, so dates stay.
    body = body.replace('</span>Flat foil</button>', '</span>Flat</button>')
    # Dec 21 2026: shared notes, vote ranks and "All 43 Gaara cards" counts don't count either. A one-word change to the
    # sell note on Dec 18 marked all 4,330 card pages as changed.
    for rx in FP_SKIP:
        body = re.sub(rx, ' ', body, flags=re.S)
    body = re.sub(r'<img\b[^>]*?\balt="([^"]*)"[^>]*>', r' \1 ', body)
    body = re.sub(r'<[^>]+>', ' ', body)
    body = re.sub(r'\s+', ' ', body).strip()
    return '\n'.join((t.group(1) if t else '', d.group(1) if d else '', body))


def lastmods(urls):
    """Sitemap <lastmod> per page: the date a page's content last changed. pipeline/lastmod.json keeps a
    content hash and date per URL; the date only moves when the hash does, so unchanged builds stay identical."""
    old = json.load(open(LASTMOD)) if os.path.exists(LASTMOD) else {}
    fix = json.load(open(LASTMOD_FIX)) if os.path.exists(LASTMOD_FIX) else {}
    today, new = datetime.date.today().isoformat(), {}
    for u in urls:
        p = page_path(u)
        h = (FP_VER + hashlib.sha1(content_fingerprint(open(p, encoding='utf-8').read()).encode()).hexdigest()[:15]
             if os.path.exists(p) else '')
        prev = old.get(u)
        if prev and prev[0] == h:
            new[u] = prev
        elif prev and h and prev[0][:1] != FP_VER:
            was, real = fix.get(u) or ('', '')
            new[u] = [h, real if was == prev[1] else prev[1]]   # fingerprint rule changed, not the page: keep its date (one-time switch)
        else:
            new[u] = [h, today]
    return new


HOME_TOP_CARDS = 24   # PLACEHOLDER (8 -> 24, audit Dec 4): how many of the most valuable cards get a plain link on the homepage (rest via /most-valuable/)


def set_links(sets, chars=(), top_cards=(), articles=(), news=(), years=(), mv_chars=(), has_pop=False):
    """'Explore the Naruto CCG database' directory at the foot of the homepage: plain links to sets, characters,
    rankings and guides, so visitors (and search engines, without running JavaScript) reach every section in one click.
    Short links show as chips, long titles (guides, news) as a list. Per-character most-valuable pages are not
    repeated here: each character page and /most-valuable/ link them.
    Kept between <!--setlinks--> markers (the old name) so older copies of index.html still get replaced."""
    groups, order = {}, []
    for s in sets:
        k = s.get('kind') or 'Other'
        if k not in groups:
            groups[k] = []
            order.append(k)
        groups[k].append(f'<a href="/set/{set_slug(s)}/">{e(s["name"])}</a>')
    names = {'Main': 'Main sets', 'Promo': 'Promos', 'Tournament pack': 'Tournament packs', 'Tin': 'Collector tins'}
    row = lambda label, links: (f'<div class="exrow"><b>{e(label)}</b><div class="chips">{"".join(x for x in links if x)}</div></div>'
                                if any(links) else '')
    lst = lambda label, links: (f'<div class="exrow"><b>{e(label)}</b><ul class="exlist">{"".join(f"<li>{x}</li>" for x in links if x)}</ul></div>'
                                if any(links) else '')
    sets_col = (''.join(row(names.get(k, k), groups[k]) for k in order)
                + (row('Release years', [f'<a href="/year/{y}/">{y}</a>' for y in years]) if years else ''))
    chars_col = row('Character collections', [f'<a href="/character/{ch["slug"]}/">{e(ch["label"])} cards</a>' for ch in chars]) if chars else ''
    market = row('Rankings and prices', [
        '<a href="/price-guide/">Naruto card price guide</a>',
        '<a href="/top-100/">Most expensive Naruto cards</a>' if top_cards else '',
        '<a href="/most-valuable/">Most valuable by character</a>' if mv_chars else '',
        '<a href="/most-popular/">Most popular cards</a>' if has_pop else '',
        '<a href="/lists/">All card lists</a>',
        '<a href="/what-are-my-naruto-cards-worth/">What are my Naruto cards worth?</a>',
        '<a href="/sealed/">Sealed product prices</a>'])
    market += (row('Most valuable cards', [f'<a href="/card/{slug(c)}/">{e(c["name"])} {e(c["n"])}</a>' for c in top_cards]
                   + ['<a class="exmore" href="/top-100/">See the Top 100 →</a>']) if top_cards else '')
    guides = lst('Collector guides', [f'<a href="/articles/{a["slug"]}/">{e(a["title"])}</a>' for a in articles if not a.get('draft')]
                 + ['<a class="exmore" href="/articles/">All articles →</a>'])
    guides += lst('News', [f'<a href="/news/{a["slug"]}/">{e(a["title"])}</a>' for a in list(news)[:3]] + ['<a class="exmore" href="/news/">All news →</a>']) if news else ''
    guides += row('New Naruto Card Game (2027)', ['<a href="/card-game/">Revealed card list</a>',
                                                   '<a href="/news/naruto-card-game-2027/">About the new game</a>'])
    guides += row('Collector tools', ['<a href="/#mine" data-v="mine">My collection</a>', '<a href="/alerts/">Card alerts</a>',
                                      '<a href="/club/">Jonin Club</a>', '<a href="/sell/">Sell your cards</a>'])
    # Each section is a closed <details>: one short row per section on the page, full lists one tap away.
    # The links stay in the HTML, so search engines still reach every page from the homepage.
    def col(h, href, hint, body):
        if not body:
            return ''
        return (f'<details class="exsec"><summary><h3>{e(h)}</h3><span class="exhint">{e(hint)}</span></summary>'
                f'<div class="exbody">{body}<a class="exmore exall" href="{href}">All {e(h.lower())} →</a></div></details>')
    return ('<!--setlinks--><nav class="setlinks" id="explore" aria-labelledby="explore-h"><h2 id="explore-h">Explore the Naruto CCG database</h2>'
            '<div class="excols">'
            + col('Sets', '/sets/', 'Every set, promo, tin and release year',
                  sets_col + row('Sealed product', ['<a href="/sealed/">Booster boxes, packs, theme decks and tins, with prices</a>']))
            + col('Characters', '/characters/', 'Card collections for every character', chars_col)
            + col('Market intelligence', '/lists/', 'Price guide, rankings and top cards', market)
            + col('Collector resources', '/articles/', 'Guides, news, the 2027 game and tools', guides)
            + '</div></nav><!--/setlinks-->')


HOME_TILES = 48   # same as PAGE in home.js: the first batch a signed-out visitor sees


def _js_num(v):
    """A number the way JavaScript's String() prints it (3, not 3.0)."""
    return str(int(v)) if float(v).is_integer() else str(v)


def _money0(v):
    return '$' + (f'{round(v):,}' if v >= 100 else _js_num(v))


def _short_date(d):
    try:
        dt = datetime.date.fromisoformat(str(d)[:10])
    except ValueError:
        return ''
    return f'{dt.strftime("%b")} {dt.day}'


def home_tiles(d):
    """The first 48 homepage tiles as plain HTML (SEO audit Dec 6, plan 3.1), so search engines and first paint get real
    cards and links before cards.json loads. Mirrors home.js tile() for a signed-out visitor on the default
    "Recently sold" sort (DEFK, rec-d): newest verified raw or graded sale first, cards with none last, ties in
    cards.json order. home.js swaps these for its own tiles on its first render, without the fade-in (#grid.ssr).
    Signed-in visitors and links with a #filter never see them (html.nossr hides them until home.js draws)."""
    cards = d['cards']
    by_id = {x['id']: x for x in d['sets']}
    bands = d.get('bands') or ['Under $10', '$10–50', '$50–200', '$200+']
    rec = lambda c: max(c.get('prd') or '', c.get('ghd') or '') or None
    dated = sorted([c for c in cards if rec(c)], key=rec, reverse=True)   # stable: ties keep cards.json order
    first = (dated + [c for c in cards if not rec(c)])[:HOME_TILES]
    foils = {'Flat foil': ('flat', 'Flat foil'), 'Full foil': ('flat', 'Flat foil'), 'Diamond foil': ('diamond', 'Diamond'),
             'Wavy foil': ('wavy', 'Wavy'), 'Prism foil': ('prism', 'Prism'), 'Spiral foil': ('spiral', 'Spiral'),
             'Diamond-checkered foil': ('prism', 'Prism'), 'Diamond-spiral foil': ('spiral', 'Spiral')}
    rname = {'C': 'Common', 'U': 'Uncommon', 'R': 'Rare', 'SR': 'Super Rare', 'ALT': 'Alt Art /20', 'UR': 'Ultra Rare',
             'P': 'Promo', 'F': 'Starter', '': 'Unknown'}
    pls = lambda n: f'{n} sale' + ('' if n == 1 else 's')

    def free_tile(txt, n, dt):
        title = ''
        if n:
            title = (' title="' + ('One verified sale' if n == 1 else 'From ' + pls(n))
                     + ((', ' if n == 1 else ', newest ') + _short_date(dt) if dt else '') + '"')
        return f'<div class="tpx{" one" if n == 1 else ""}"{title}>{e(txt)}{f"<small> · {pls(n)}</small>" if n else ""}</div>'

    def price(c):
        pr = c.get('pr')
        if pr and len(pr) == 2:
            bd = ('Last sold ~' + _money0(pr[0]) if c.get('prn') == 1 else
                  'about ' + _money0(pr[0]) if pr[0] == pr[1] else _money0(pr[0]) + '–' + _money0(pr[1]))
        else:
            bd = bands[c['pb']] if c.get('pb') is not None and 0 <= c['pb'] < len(bands) else None
        if bd:
            return free_tile(bd, c.get('prn'), c.get('prd'))
        g = c.get('gh')
        if g:
            gb = ((c.get('ghg') or 'Graded') + ' · ' + ('Last sold ~' + _money0(g[0]) if c.get('ghn') == 1 else
                  'about ' + _money0(g[0]) if g[0] == g[1] else _money0(g[0]) + '–' + _money0(g[1])))
            return free_tile(gb, c.get('ghn'), c.get('ghd'))
        return '<div class="tpx none"></div>'

    def rsym(k):
        n = {'U': 1, 'R': 2, 'SR': 3}.get(k)
        inner = '<i></i>' * n if n else e({'C': 'C', 'ALT': '/20', 'UR': 'UR', 'P': 'PR', 'F': 'ST', '': '?'}.get(k, k))
        return f'<span class="rs rs-{e(k or "X")}" title="{e(rname.get(k, k))}">{inner}</span>'

    def icon(k, v):
        if v is None or v == '':
            return ''
        if k == 'el':
            return f'<img class="tic" src="/icons/el-{e(str(v).lower())}.png" alt="" width="22" height="22">'
        if k == 'tc' and int(v) in range(10):
            return f'<img class="tic" src="/icons/tc-{int(v)}.png" alt="" width="22" height="22">'
        return f'<span class="tic dnum {k}">{e(str(v))}</span>'

    def set_tag(sid):
        st = by_id.get(sid) or {'id': sid, 'name': sid}
        sym = 'symbols/21.png' if sid == '21' else st.get('symbol')
        sym = (sym + ('&' if '?' in sym else '?') + 'v=2') if sym else ''
        img = f'<img class="ssym" src="{e(sym)}" alt="" loading="lazy">' if sym else ''
        return f'<span class="stag">{img}<span>{e(st.get("name") or sid)}</span></span>'

    out = []
    for i, c in enumerate(first):
        seen, fl2 = set(), []
        for v in c.get('v') or []:
            if v in foils and foils[v][0] not in seen:
                seen.add(foils[v][0]); fl2.append(foils[v])
        sname = (by_id.get(c['s']) or {}).get('name') or c['s']
        url = '/card/' + quote(f"{c['s']}-{c['n']}".lower(), safe="!~*'()") + '/'
        img = c.get('th') or c.get('img') or ''
        r = rec(c)
        out.append(
            f'<a class="card in" href="{e(url)}" style="--k:{min(i, 24)}" data-i="{i}" aria-label="{e(c["name"])}, {e(sname)} {e(c["n"])}, '
            f'{e(rname.get(c.get("src"), c.get("r") or ""))}{", foils: " + e(", ".join(f[1] for f in fl2)) if fl2 else ""}">'
            f'<div class="art{" sr" if c.get("src") in ("SR", "UR") else ""}">'
            + (f'<img src="{e(img)}" alt="{e(c["name"])} {e(c["n"])} Naruto CCG card, {e(sname)}" loading="lazy" decoding="async">'
               if (c.get('img') or '').startswith('https://') else '')
            + f'<span class="num">{e(c["n"])}</span><span class="ty">{e(c["t"])}</span><span class="mk"></span>'
            + ('<span class="fchips">' + ''.join(f'<span class="fx f-{x[0]}" title="{x[1]}"></span>' for x in fl2) + '</span>' if fl2 else '')
            + '</div>' + price(c) + (f'<div class="tpx-d">Sold {e(_short_date(r))}</div>' if r else '')
            + f'<div class="nm">{e(c["name"])}</div><div class="mt">{set_tag(c["s"])}</div>'
            f'<div class="mt tmeta">{e(c["n"])} · {rsym(c.get("src") or "")}{icon("el", c.get("el"))}{icon("tc", c.get("tc"))}</div></a>')
    return '<!--hometiles-->' + ''.join(out) + '<!--/hometiles-->'


def home_stats(sets, cards):
    """Short line under the homepage title, counted from cards.json at build time (no layout jump, no made-up numbers)."""
    mains = sum(1 for s in sets if s.get('kind') == 'Main')
    return (f'<!--homestats--><p class="hsub"><span class="hs1">Every card in the original Bandai Naruto CCG: search, price and collect the original Naruto trading cards. </span>'
            f'<span class="hst">Bandai · 2006–2013 · {len(cards):,} cards · {mains} main sets</span></p><!--/homestats-->')


def search_index(sets, chars, char_lists, mv_chars, list_urls, sealed, articles, news, years):
    """public/search-index.json: the small list of non-card destinations (characters, sets, sealed products, rankings,
    guides, news) the homepage search suggests next to cards. Cards themselves stay in cards.json, so there is one
    card search and one index of everything else. Short keys keep it small; the homepage loads it on first focus."""
    mv = {ch['slug'] for ch in mv_chars}
    pop = {u.split('/character/')[1].split('/')[0] for u in list_urls if '/most-popular/' in u and '/character/' in u}
    return {
        'v': 1,
        # [slug, label, [names on cards], card count, has most-valuable page, has most-popular page]
        'chars': [[ch['slug'], ch['label'], ch['names'] + list(ch.get('extra') or []), len(char_lists.get(ch['slug']) or []),
                   int(ch['slug'] in mv), int(ch['slug'] in pop)] for ch in chars if char_lists.get(ch['slug'])],
        # [id, url slug, name, code, kind, cards, year]
        'sets': [[s['id'], set_slug(s), s['name'], s.get('code') or '', s.get('kind') or '', s.get('count') or 0, set_year(s) or '']
                 for s in sets],
        # [url slug, name, set id]
        'sealed': [[p['slug'], p['name'], p.get('set') or ''] for p in sealed if p.get('slug')],
        # [url, title, kind]
        'pages': ([['/price-guide/', 'Naruto CCG price guide', 'Rankings'],
                   ['/what-are-my-naruto-cards-worth/', 'What are my Naruto cards worth?', 'Rankings'],
                   ['/lists/', 'All card lists and rankings', 'Rankings']]
                  + ([['/most-valuable/', 'Most valuable cards by character', 'Rankings']] if mv else [])
                  + ([['/most-popular/', 'Most popular Naruto CCG cards', 'Rankings']] if any(u.rstrip('/').endswith('/most-popular') and '/character/' not in u for u in list_urls) else [])
                  + [['/sealed/', 'Sealed product: boxes, packs, decks and tins', 'Sealed'], ['/sets/', 'Every Naruto CCG set', 'Sets'],
                     ['/characters/', 'Every Naruto CCG character', 'Characters']]
                  + [[f'/year/{y}/', f'Naruto CCG cards released in {y}', 'Sets'] for y in years]
                  + [[f'/articles/{a["slug"]}/', a['title'], 'Articles'] for a in articles if not a.get('draft')]
                  + [[f'/news/{a["slug"]}/', a['title'], 'News'] for a in news]),
    }


def main():
    global HEAD, FOOT
    FOOT = FOOT.replace('{fbv}', file_version('feedback.js')).replace('{wnv}', file_version('whatsnew.js'))
    HEAD = HEAD.replace('{igh}', IG_HEADER).replace('{cssv}', css_version()).replace('{premv}', file_version('prem.css')).replace('{fbv}', file_version('feedback.js')).replace('{acctv}', file_version('acct.js'))
    d = json.load(open(os.path.join(ROOT, 'cards.json'), encoding='utf-8'))
    # Small card list for /alerts/ (David, Dec 1 alerts cleanup): set names + [set, number, name, versions, editions, thumb, rarity],
    # thumbs shortened to their file name under TH_BASE. ~100 KB gzipped instead of the 250 KB cards.json.
    TH_BASE = 'https://img.jonin.cards/site/t/'
    lite = {'th': TH_BASE, 'sets': [[st['id'], st['name']] for st in d['sets']],
            'cards': [[c['s'], c['n'], c['name'], c.get('v', []), c.get('ed', []),
                       (c.get('th') or c.get('img') or '').replace(TH_BASE, ''), c.get('r', '')] for c in d['cards']]}
    write(os.path.join(ROOT, 'alerts-cards.json'), json.dumps(lite, separators=(',', ':'), ensure_ascii=False) + '\n')
    global BANDS
    BANDS = d.get('bands') or BANDS
    sets = d['sets']
    by_set = {s['id']: [] for s in sets}
    for c in d['cards']:
        if c['s'] in by_set:
            by_set[c['s']].append(c)
    chars = load_chars()
    chars_by_name = {nm: ch for ch in chars for nm in ch['names'] + ch['extra']}
    AB.setup(sys.modules[__name__])
    SP.setup(sys.modules[__name__])   # set pages show each set's sealed products
    SB.setup(sys.modules[__name__], SP)   # Sets section: /sets/, set facts, set art, set-checklist.json
    SEALED_BY_ID.clear()
    SEALED_BY_ID.update({x['id']: x for x in SP.load()})
    AB.load_sales()
    articles = AB.load_articles()
    cards_by_key = {c['s'] + ':' + c['n']: c for c in d['cards']}
    AB.set_featured(articles, cards_by_key)
    global SETS_BY_ID
    SETS_BY_ID = {x['id']: x for x in sets}
    char_lists = {ch['slug']: char_cards(ch, d['cards']) for ch in chars}
    FIRSTS.clear()
    for ch in chars:
        fc, fsr = char_firsts(char_lists[ch['slug']], SETS_BY_ID)
        for x, k in ((fc, 'both' if fc is not None and fc is fsr else 'card'), (fsr if fsr is not fc else None, 'sr')):
            if x is not None:
                FIRSTS.setdefault(x['s'] + ':' + x['n'], []).append((ch, k))
    ranked = {}
    for ch in chars:
        if MOST_VALUABLE_CHARACTERS == 'all' or ch['slug'] in MOST_VALUABLE_CHARACTERS:
            cs = char_cards(ch, d['cards'])
            ranked[ch['slug']] = most_valuable(cs)
            ch['mv'] = bool(ranked[ch['slug']]) and mv_live(cs)
    mv_chars = [ch for ch in chars if ch.get('mv')]
    mv_ranks = {}    # card key -> [(character, rank)] for the card-page badges
    for ch in mv_chars:
        for i, c in enumerate(ranked[ch['slug']]):
            mv_ranks.setdefault(c['s'] + ':' + c['n'], []).append((ch, i + 1))
    STRIP_MV.clear()
    STRIP_MV.update(mv_ranks)
    STRIP_FOIL.clear()
    for sl in STRIP_FOIL_CHARACTERS:
        STRIP_FOIL.update(card_key(c) for c in char_lists.get(sl, []))
    pop_ranks = {}   # card key -> [(character or None for overall, rank)] from collector votes
    votes = LB.load_votes()
    for ch in chars:
        for i, (c, _n) in enumerate(LB.popular_ranked(votes.get(ch['slug']), cards_by_key)):
            pop_ranks.setdefault(c['s'] + ':' + c['n'], []).append((ch, i + 1))
    for i, (c, _n) in enumerate(LB.popular_ranked(votes.get('_all'), cards_by_key, 10)):
        pop_ranks.setdefault(c['s'] + ':' + c['n'], []).insert(0, (None, i + 1))
    NAME_INDEX.clear()
    for s_ in sets:
        for x in by_set[s_['id']]:
            NAME_INDEX.setdefault(x['name'], []).append(x)
    CARD_INDEX.clear()
    for x in sets:
        CARD_INDEX['set:' + x['id']] = x
    kinds = {x['id']: x.get('kind') for x in sets}
    for x in d['cards']:
        CARD_INDEX[x['s'] + ':' + x['n']] = x
        if kinds.get(x['s']) == 'Main' and 'Alt Art /20' not in (x.get('v') or []):
            CARD_INDEX.setdefault('n:' + x['n'], x)
        if 'Alt Art /20' in (x.get('v') or []):
            CARD_INDEX['alt:' + x['n'].replace('-ALT', '')] = x
        if x['s'] == 'P' and re.search(r' promo$', x.get('note') or ''):
            CARD_INDEX['promo:' + x['n']] = x
    changed, keep_c, keep_s = 0, set(), set()
    for s in sets:
        cs = by_set[s['id']]
        for i, c in enumerate(cs):
            keep_c.add(slug(c))
            changed += write(os.path.join(ROOT, 'card', slug(c), 'index.html'),
                             card_page(c, s, cs[i - 1] if i else None, cs[i + 1] if i + 1 < len(cs) else None, chars_by_name, cs, char_lists,
                                       mv_ranks.get(c['s'] + ':' + c['n']), pop_ranks.get(c['s'] + ':' + c['n'])))
        keep_s.add(set_slug(s))
        changed += write(os.path.join(ROOT, 'set', set_slug(s), 'index.html'), set_page(s, cs, sets, chars, char_lists, by_set, votes, cards_by_key))
    changed += write(os.path.join(ROOT, 'sets', 'index.html'), SB.index_page(sets, by_set, chars))
    # Every set's printings for set-coll.js (collection progress on /sets/ and set pages): same numbers as the pages.
    changed += write(os.path.join(ROOT, 'set-checklist.json'),
                     json.dumps(SB.checklist_json(sets, by_set, d.get('version')), separators=(',', ':'), ensure_ascii=False) + '\n')
    sets_by_id = {x['id']: x for x in sets}
    notes = json.load(open(NOTES, encoding='utf-8')) if os.path.exists(NOTES) else {}
    keep_ch, counts = set(), {}
    LB.setup(sys.modules[__name__])
    lchanged, list_urls = LB.build([ch for ch in chars if char_cards(ch, d['cards'])], {c['s'] + ':' + c['n']: c for c in d['cards']}, sets_by_id, mv_chars)
    changed += lchanged
    for ch in chars:
        cs = char_cards(ch, d['cards'])
        counts[ch['slug']] = len(cs)
        mvdir = os.path.join(ROOT, 'character', ch['slug'], 'most-valuable')
        if cs:
            keep_ch.add(ch['slug'])
            changed += write(os.path.join(ROOT, 'character', ch['slug'], 'index.html'), char_page(ch, cs, sets_by_id, chars, notes))
            if ch.get('mv'):
                changed += write(os.path.join(mvdir, 'index.html'), mv_page(ch, ranked[ch['slug']], sets_by_id, mv_chars))
        if not ch.get('mv') and os.path.isdir(mvdir):
            shutil.rmtree(mvdir)
    chars = [ch for ch in chars if ch['slug'] in keep_ch]
    char_ids = {ch['slug']: [c['s'] + ':' + c['n'] for c in char_lists[ch['slug']]] for ch in chars}
    changed += write(os.path.join(ROOT, 'characters', 'index.html'), chars_index(chars, counts, char_ids, cards_by_key))
    # Card ids per character for the "Your character collections" progress (public/characters.js, character pages).
    # Fetched only by visitors who have marked cards, so the public page stays light.
    changed += write(os.path.join(ROOT, 'char-cards.json'), json.dumps(char_ids, ensure_ascii=False, separators=(',', ':')) + '\n')
    changed += write(os.path.join(ROOT, 'missions', 'index.html'), missions_page(chars))
    # Giveaway taken down for now (David, 2026-12-01): giveaway_page() is kept for the next one. /giveaway/ redirects
    # to the homepage (302 in _redirects, so it can come back).
    if os.path.exists(os.path.join(ROOT, 'giveaway', 'index.html')):
        os.remove(os.path.join(ROOT, 'giveaway', 'index.html'))
        changed += 1
    changed += write(os.path.join(ROOT, 'leaderboard', 'index.html'), leaderboard_page())
    changed += write(os.path.join(ROOT, 'my-leads', 'index.html'), my_leads_page())
    changed += write(os.path.join(ROOT, 'alerts', 'index.html'), alerts_page())
    changed += write(os.path.join(ROOT, 'slabs', 'index.html'), slabs_page())
    changed += write(os.path.join(ROOT, 'shop', 'index.html'), shop_page())
    changed += write(os.path.join(ROOT, 'discord', 'index.html'), discord_page())
    # What's new (David, Dec 6 2026): /updates/ page + the small feed public/whatsnew.js reads for the popup.
    ups = load_updates()
    changed += write(os.path.join(ROOT, 'updates', 'index.html'), updates_page(ups))
    changed += write(os.path.join(ROOT, 'updates.json'), updates_feed(ups))
    changed += write(os.path.join(ROOT, 'battle', 'index.html'), battle_page())
    changed += write(os.path.join(ROOT, '404.html'), not_found_page(chars))
    # Character list for the /welcome/ setup page (same order as the homepage sidebar).
    changed += write(os.path.join(ROOT, 'chars.json'), json.dumps([{'slug': ch['slug'], 'label': ch['label'], 'cards': counts[ch['slug']]} for ch in chars], ensure_ascii=False) + '\n')
    mvidx = os.path.join(ROOT, 'most-valuable')
    if mv_chars:
        changed += write(os.path.join(mvidx, 'index.html'), mv_index(mv_chars, ranked, sets_by_id, d['cards']))
    elif os.path.isdir(mvidx):
        shutil.rmtree(mvidx)
    T100.setup(sys.modules[__name__])   # /top-100/ (David, Dec 2 2026): graded and raw top 100
    t100_html = T100.page(d['cards'], sets_by_id)
    t100_dir = os.path.join(ROOT, T100.SLUG)
    if t100_html:
        changed += write(os.path.join(t100_dir, 'index.html'), t100_html)
    elif os.path.isdir(t100_dir):
        shutil.rmtree(t100_dir)
    changed += write(os.path.join(ROOT, 'price-guide', 'index.html'), price_guide(d['cards'], sets, sets_by_id, mv_chars))
    RP.setup(sys.modules[__name__])   # /reports/<month>/ monthly market reports (David, Dec 4 2026); drafts are noindex
    rp_changed, report_urls = RP.build({card_key(c): c for c in d['cards']}, sets_by_id, write, ROOT)
    changed += rp_changed
    SP.setup(sys.modules[__name__])
    schanged, sealed_urls = SP.build(sets_by_id)
    changed += schanged
    CG.setup(sys.modules[__name__])
    cg_changed, cg_urls = CG.build(write, ROOT)
    changed += cg_changed
    VP.setup(sys.modules[__name__])
    years = VP.years_of(sets)
    changed += write(os.path.join(ROOT, VP.GUIDE_SLUG, 'index.html'), VP.guide_page(d['cards'], years, mv_chars, sets_by_id))
    for y, ysets in years.items():
        changed += write(os.path.join(ROOT, 'year', y, 'index.html'), VP.year_page(y, ysets, d['cards'], years, chars, sets_by_id))
    ybase = os.path.join(ROOT, 'year')
    for name in sorted(os.listdir(ybase)):
        if name not in years:
            shutil.rmtree(os.path.join(ybase, name))
    for pg in load_pages():
        changed += write(os.path.join(ROOT, pg['slug'], 'index.html'), plain_page(pg))
    arts = load_news()
    keep_n = set()
    for a in arts:
        keep_n.add(a['slug'])
        changed += write(os.path.join(ROOT, 'news', a['slug'], 'index.html'), news_page(a))
    if arts:
        changed += write(os.path.join(ROOT, 'news', 'index.html'), news_index(arts))
    changed += AB.build_articles(articles, cards_by_key, sets_by_id)
    removed = 0
    for sub, keep in (('card', keep_c), ('set', keep_s), ('character', keep_ch)):
        base = os.path.join(ROOT, sub)
        for name in sorted(os.listdir(base)) if os.path.isdir(base) else []:
            if name not in keep:
                shutil.rmtree(os.path.join(base, name))
                removed += 1
    home = os.path.join(ROOT, 'index.html')
    hs = open(home, encoding='utf-8').read()
    top_cards = sorted([c for c in d['cards'] if c.get('top') and slug(c) in keep_c], key=lambda c: c['top'][0])[:HOME_TOP_CARDS]
    has_pop = any(u.rstrip('/').endswith('/most-popular') and '/character/' not in u for u in list_urls)
    links = set_links(sets, [ch for ch in chars if char_lists.get(ch['slug'])], top_cards, articles, arts, list(years), mv_chars, has_pop)
    hs2 = re.sub(r'<!--setlinks-->.*?<!--/setlinks-->', lambda m: links, hs, flags=re.S)
    if hs2 == hs and '<!--setlinks-->' not in hs:
        hs2 = hs.replace('</main>', links + '\n</main>', 1)
    hs2 = re.sub(r'<!--homestats-->.*?<!--/homestats-->', lambda m: home_stats(sets, d['cards']), hs2, flags=re.S)
    # Small banner under the search box pointing to the new 2027 game's card list (David, Dec 16 2026). PLACEHOLDER copy.
    hs2 = re.sub(r'<!--cgband-->.*?<!--/cgband-->', lambda m: CG.home_band(), hs2, flags=re.S)
    # First batch of card tiles in the HTML (SEO audit Dec 6, plan 3.1): see home_tiles().
    tiles = home_tiles(d)
    if '<!--hometiles-->' in hs2:
        hs2 = re.sub(r'<!--hometiles-->.*?<!--/hometiles-->', lambda m: tiles, hs2, flags=re.S)
    else:
        hs2 = hs2.replace('<div class="grid" id="grid"></div>', f'<div class="grid" id="grid" data-ssr="1">{tiles}</div>', 1)
    hs2 = re.sub(r'(<span class="count" id="count">)[^<]*(</span>)', lambda m: f"{m.group(1)}{len(d['cards']):,} cards{m.group(2)}", hs2, count=1)
    changed += write(os.path.join(ROOT, 'search-index.json'), json.dumps(
        search_index(sets, chars, char_lists, mv_chars, list_urls, SP.load(), articles, arts, list(years)),
        separators=(',', ':'), ensure_ascii=False) + '\n')
    # Front page strip of notable listings (plan v2 "Listings across the site"), between <!--strip-home--> markers.
    home_strip = ('<!--strip-home-->' + listing_strip(
        'home-notable', '', [cards_by_key[k] for k in sorted(STRIP_MV | STRIP_FOIL) if k in cards_by_key], order='notable',
        n=STRIP_HOME_N, heading='Notable listings', sub='Slabs, Super Rares, Alt Arts and key foils live on eBay',
        rare=True, min_price=STRIP_HOME_MIN).strip() + '<!--/strip-home-->')
    hs2 = re.sub(r'<!--strip-home-->.*?<!--/strip-home-->', lambda m: home_strip, hs2, flags=re.S)
    # Homepage app code lives in /home.js (audit fix 2026-11-27); keep its ?v= in step so browsers never run a stale copy.
    hs2 = re.sub(r'/home\.js\?v=[0-9a-f]+', '/home.js?v=' + file_version('home.js'), hs2)
    # Quick alert popup (public/quick-alert.js) for the 🔔 on grid cards; keep its ?v= in step too.
    hs2 = re.sub(r'/quick-alert\.js\?v=[0-9a-f]+', '/quick-alert.js?v=' + file_version('quick-alert.js'), hs2)
    # Featured vendor slabs carousel (public/featured-slabs.js, db/094; David Dec 5 2026) fills <section id="fslabs">.
    fsj = f'<script src="/featured-slabs.js?v={file_version("featured-slabs.js")}" defer></script>'
    hs2 = re.sub(r'<script src="/featured-slabs\.js\?v=[0-9a-f]+" defer></script>', fsj, hs2) if '/featured-slabs.js' in hs2 \
        else hs2.replace('</body>', fsj + '\n</body>', 1)
    # Bulk add window (public/bulk-add.js, Dec 5 2026): whole-set quick-add and list import for My collection.
    ba = f'<script src="/bulk-add.js?v={file_version("bulk-add.js")}" defer></script>'
    hs2 = re.sub(r'<script src="/bulk-add\.js\?v=[0-9a-f]+" defer></script>', ba, hs2) if '/bulk-add.js' in hs2 \
        else hs2.replace('</body>', ba + '\n</body>', 1)
    # Set binder (public/binder.js + checklist.css, Dec 21 2026): "Check completion" for a set in My collection.
    bd = f'<script src="/binder.js?v={file_version("binder.js")}" data-css="/checklist.css?v={file_version("checklist.css")}" defer></script>'
    hs2 = re.sub(r'<script src="/binder\.js\?v=[0-9a-f]+"[^>]*></script>', bd, hs2) if '/binder.js' in hs2 \
        else hs2.replace('</body>', bd + '\n</body>', 1)
    # Slab scanner (public/slab-scan.js, Dec 17 2026): approved vendors scan a PSA label to price or add the slab.
    ssj = f'<script src="/slab-scan.js?v={file_version("slab-scan.js")}" defer></script>'
    hs2 = re.sub(r'<script src="/slab-scan\.js\?v=[0-9a-f]+" defer></script>', ssj, hs2) if '/slab-scan.js' in hs2 \
        else hs2.replace('</body>', ssj + '\n</body>', 1)
    # Collector-guide hint under the homepage search (public/guide-search.js, reads /articles/search.json).
    gs = f'<script src="/guide-search.js?v={file_version("guide-search.js")}" defer></script>'
    hs2 = re.sub(r'<script src="/guide-search\.js\?v=[0-9a-f]+" defer></script>', gs, hs2) if '/guide-search.js' in hs2 \
        else hs2.replace('</body>', gs + '\n</body>', 1)
    # What's new popup (public/whatsnew.js, Dec 6 2026), same as every other page's footer.
    wn = f'<script src="/whatsnew.js?v={file_version("whatsnew.js")}" defer></script>'
    hs2 = re.sub(r'<script src="/whatsnew\.js\?v=[0-9a-f]+" defer></script>', wn, hs2) if '/whatsnew.js' in hs2 \
        else hs2.replace('</body>', wn + '\n</body>', 1)
    changed += write(home, hs2)
    # Sitemaps (F04, plan v2): one file per kind of page, listed in a sitemap index at /sitemap.xml, so Search Console
    # reports indexing per kind. Only built, indexable pages go in (seo_check.py enforces it).
    groups = {
        'pages': [SITE + '/', SITE + '/sets/', SITE + '/characters/', SITE + '/lists/', SITE + '/price-guide/', f'{SITE}/{VP.GUIDE_SLUG}/',
                  SITE + '/club/', SITE + '/sell/', SITE + '/missions/']
                 + [f'{SITE}/year/{y}/' for y in years] + [f"{SITE}/{pg['slug']}/" for pg in load_pages()],
        'guides': ([SITE + '/news/'] + [f"{SITE}/news/{a['slug']}/" for a in arts] if arts else []) + [SITE + '/articles/']
                  + [f'{SITE}/articles/{a["slug"]}/' for a in articles if not a['draft']] + report_urls,
        'lists': [u for u in list_urls if u != SITE + '/lists/'] + ([f'{SITE}/{T100.SLUG}/'] if t100_html else [])
                 + ([SITE + '/most-valuable/'] if mv_chars else [])
                 + [f'{SITE}/character/{ch["slug"]}/most-valuable/' for ch in mv_chars],
        'characters': [f'{SITE}/character/{ch["slug"]}/' for ch in chars],
        'sets': [f'{SITE}/set/{set_slug(s)}/' for s in sets],
        'sealed': sealed_urls,
        'cardgame': cg_urls,
        'cards': [f'{SITE}/card/{slug(c)}/' for s in sets for c in by_set[s['id']] if card_indexable(c)],
    }
    seen_u = set()
    for k in groups:   # each URL once, in the first group that lists it
        groups[k] = [u for u in groups[k] if not (u in seen_u or seen_u.add(u))]
    urls = [u for k in groups for u in groups[k]]
    # Card scans live on R2 (img.jonin.cards) since 2026-11-27; the old jonin.cards-only match dropped them all (SEO audit Dec 6).
    page_imgs = {f'{SITE}/card/{slug(c)}/': [c['img']] for c in d['cards'] if re.match(r'^https://(img\.)?jonin\.cards/', c.get('img') or '')}
    for k, rs in mv_ranks.items():          # slab photos: on the card's page and on every list it's in
        ph = sale_photo(cards_by_key[k])
        if ph:
            page_imgs.setdefault(f'{SITE}/card/{slug(cards_by_key[k])}/', []).append(ph)
            for ch, r in rs:
                page_imgs.setdefault(f'{SITE}/character/{ch["slug"]}/most-valuable/', []).append(ph)
                if r <= 3:
                    page_imgs.setdefault(f'{SITE}/most-valuable/', []).append(ph)
    img_tag = lambda u: ''.join(f'<image:image><image:loc>{e(x)}</image:loc></image:image>' for x in dict.fromkeys(page_imgs.get(u, [])))
    lm = lastmods(urls)
    changed += write(LASTMOD, json.dumps(lm, indent=0, sort_keys=True) + '\n')
    head = '<?xml version="1.0" encoding="UTF-8"?>\n'
    parts = []
    for k, us in groups.items():
        if not us:
            continue
        name = f'sitemap-{k}.xml'
        parts.append((name, max(lm[u][1] for u in us)))
        changed += write(os.path.join(ROOT, name),
                         head + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n'
                         + ''.join(f'<url><loc>{e(u)}</loc><lastmod>{lm[u][1]}</lastmod>{img_tag(u)}</url>\n' for u in us) + '</urlset>\n')
    for f in sorted(os.listdir(ROOT)):    # a group that emptied out leaves no stale file behind
        if re.match(r'^sitemap-[a-z]+\.xml$', f) and f not in {n for n, _ in parts}:
            os.remove(os.path.join(ROOT, f))
    changed += write(os.path.join(ROOT, 'sitemap.xml'),
                     head + '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                     + ''.join(f'<sitemap><loc>{SITE}/{n}</loc><lastmod>{d}</lastmod></sitemap>\n' for n, d in parts) + '</sitemapindex>\n')
    changed += write(os.path.join(ROOT, 'robots.txt'),
                     f'User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /rest/\nDisallow: /club/?\n\nSitemap: {SITE}/sitemap.xml\n')
    print(f'{len(keep_c)} card pages, {len(keep_s)} set pages, {changed} files written, {removed} stale folders removed')


if __name__ == '__main__':
    sys.exit(main())
