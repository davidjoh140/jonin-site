"""Search pages for "what are my Naruto cards worth" and "what is my 2009 Sasuke worth":
/what-are-my-naruto-cards-worth/ (guide) and /year/<yyyy>/ (every set, top cards and characters from one year).
Free-tier rules hold: only rounded price ranges (cards.json "pr") and bands show; exact prices stay Jonin Club only."""
import re

B = None   # build_pages module, set by setup()
GUIDE_SLUG = 'what-are-my-naruto-cards-worth'
YEAR_CHARS = 8          # PLACEHOLDER: characters with their own section on each year page (homepage order)
YEAR_TOP = 12           # PLACEHOLDER: top cards shown per year
YEAR_CHAR_CARDS = 8     # PLACEHOLDER: cards shown per character section


def setup(mod):
    global B
    B = mod


def e(x):
    return B.e(x)


def top_order(c):
    return (c['top'][0] if c.get('top') else 10 ** 6, B.RANK.get(c['r'], 9))


def tile_px(c, s):
    """Card tile with its free price range under it."""
    t = B.tile(c, s)
    rt = B.range_text(c)
    if not rt and c.get('pb') is not None and 0 <= c['pb'] < len(B.BANDS):
        rt = B.BANDS[c['pb']]
    return t[:-4] + (f'<span class="tn tpx">{e(rt)}</span>' if rt else '') + '</a>'


def span_of(cs):
    """Low and high free price across a group of cards, or None."""
    prs = [c['pr'] for c in cs if c.get('pr')]
    return (min(p[0] for p in prs), max(p[1] for p in prs)) if prs else None


def money_span(sp):
    a, b = sp
    return f'about {B.money(a)}' if a == b else f'{B.money(a)}–{B.money(b)}'


def years_of(sets):
    """{year: [sets released that year]} in set order (Main sets, tournament packs, tins; promos have no single year)."""
    out = {}
    for s in sets:
        y = B.set_year(s)
        if y:
            out.setdefault(y, []).append(s)
    return dict(sorted(out.items()))


def year_chips(years, current=None):
    return ''.join(f'<a class="chip{" on" if y == current else ""}" href="/year/{y}/">{y}</a>' for y in years)


def faq_ld(qas):
    return {'@type': 'FAQPage', 'mainEntity': [
        {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': re.sub(r'<[^>]+>', '', a)}} for q, a in qas]}


def faq_html(qas, heading='Questions'):
    return (f'<section class="mvlistcard faq"><h2>{e(heading)}</h2>'
            + ''.join(f'<h3>{e(q)}</h3><p>{a}</p>' for q, a in qas) + '</section>')


def year_page(y, ysets, cards, years, chars, sets_by_id):
    url = f'{B.SITE}/year/{y}/'
    ids = {s['id'] for s in ysets}
    cs = [c for c in cards if c['s'] in ids]
    priced = sorted([c for c in cs if c.get('pb') is not None], key=top_order)
    main = [s for s in ysets if s.get('kind') == 'Main']
    title = f'{y} Naruto CCG Cards: Sets, Values & Most Valuable | Jonin'
    # content pass (Dec 1): each year names its own sets and its own count of cards with recorded sales, instead of
    # one sentence shared by all eight year pages. Set names drop to a count while it runs over 160 characters.
    what = 'product' if len(ysets) == 1 else 'sets and products'
    sold = (f' {len(priced)} have recorded sales; see the most valuable.' if priced else ' No recorded sales yet.')
    for k in range(len(ysets), -1, -1):   # name as many sets as fit, then "and N more"
        listed = ', '.join(x['name'] for x in ysets[:k]) + (f' and {len(ysets) - k} more' if k < len(ysets) else '')
        desc = f'Every Bandai Naruto CCG card from {y}: {len(cs)} cards from {listed if k else f"{len(ysets)} {what}"}.{sold}'
        if len(desc) <= 160:
            break
    sp = span_of(cs)
    lede = (f'Bandai released {len(ysets)} Naruto CCG product{"s" if len(ysets) != 1 else ""} in {y}'
            + (f', including {len(main)} main set{"s" if len(main) != 1 else ""}' if main and len(main) != len(ysets) else '')
            + f': {len(cs)} cards in all. '
            + (f'{len(priced)} of them have a recorded sale on Jonin, with typical copies selling for {money_span(sp)} depending on the card.'
               if sp else 'Prices fill in as sales are recorded.'))
    setrows = ''.join(f'<a class="chip" href="/set/{B.set_slug(s)}/">{B.sym_img(s)}{e(s["name"])}'
                      f'{" · " + e(s["rel"]) if s.get("rel") else ""}</a>' for s in ysets)
    top = (f'<section class="cgroup">{B.sec_head(f"Most valuable {y} Naruto cards", "by highest recorded sale")}'
           f'<div class="grid">{"".join(tile_px(c, sets_by_id[c["s"]]) for c in priced[:YEAR_TOP])}</div></section>') if priced else ''
    sections, qas = [], []
    for ch in chars:
        if len(sections) >= YEAR_CHARS:
            break
        mine = sorted(B.char_cards(ch, cs), key=top_order)
        if not mine:
            continue
        csp = span_of(mine)
        sections.append(
            f'<section class="cgroup" id="{e(ch["slug"])}">'
            + B.sec_head(f'{y} {e(ch["name"])} cards', f'{len(mine)} card{"s" if len(mine) != 1 else ""}')
            + (f'<p class="mt">Typical copies sell for {e(money_span(csp))} depending on the card.</p>' if csp else '')
            + f'<div class="grid">{"".join(tile_px(c, sets_by_id[c["s"]]) for c in mine[:YEAR_CHAR_CARDS])}</div>'
            + f'<p class="mt"><a href="/character/{e(ch["slug"])}/">Every {e(ch["name"])} card →</a>'
            + (f' · <a href="/character/{e(ch["slug"])}/most-valuable/">Most valuable {e(ch["name"])} cards →</a>' if ch.get('mv') else '')
            + '</p></section>')
        if csp:
            best = next((c for c in mine if c.get('pr')), None)
            qas.append((f'What is my {y} {ch["label"]} card worth?',
                        f'It depends which card you have. Bandai printed {len(mine)} {e(ch["name"])} card{"s" if len(mine) != 1 else ""} in {y}, '
                        f'and a typical copy of the ones with recorded sales goes for {e(money_span(csp))}, depending on which card it is. '
                        + (f'The highest seller so far is <a href="/card/{B.slug(best)}/">{e(best["name"])} {e(best["n"])}</a> '
                           f'({e(B.range_text(best))}). ' if best else '')
                        + 'Find your exact card in the list above to see its price.'))
    qas.append((f'Are {y} Naruto cards worth anything?',
                f'Most commons and uncommons sell for a few dollars. Super Rares, promos and graded copies of popular characters '
                f'are where the value is. See <a href="/{GUIDE_SLUG}/">what your Naruto cards are worth</a> for how to check yours.'))
    body = f'''<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/{GUIDE_SLUG}/">Card values</a> › {y}</nav>
<section class="sethead"><h1>{y} Naruto CCG cards</h1>
<p class="lede">{e(lede)}</p>
<p class="mt">A free <a href="/club/">Jonin account</a> shows exact prices by edition, foil and grade, with every sold listing.</p>
<div class="chips">{setrows}</div>
<div class="chips yrs">{year_chips(years, y)}</div></section>
{top}
{"".join(sections)}
{faq_html(qas, f'{y} Naruto card questions')}
<section class="others"><h2>Naruto CCG cards by year</h2><div class="chips">{year_chips(years, y)}</div>
<p class="btns" style="margin-top:12px"><a class="primary" href="/{GUIDE_SLUG}/">What are my Naruto cards worth?</a><a class="ghostbtn" href="/price-guide/">Price guide</a><a class="ghostbtn" href="/sell/">Sell your cards</a></p></section>
'''
    img = next((c['img'] for c in priced if re.match(r'^https://', c.get('img') or '')), B.SITE + '/og.png')
    ld = B.ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'CollectionPage', 'name': title, 'description': desc, 'url': url}, faq_ld(qas),
        B.crumbs(('Naruto CCG cards', B.SITE + '/'), ('Card values', f'{B.SITE}/{GUIDE_SLUG}/'), (y, url))]})
    return B.HEAD.format(title=e(title), desc=e(desc), url=url, img=e(img), tw='summary_large_image', ld=ld) + body + B.FOOT


def guide_page(cards, years, mv_chars, sets_by_id):
    url = f'{B.SITE}/{GUIDE_SLUG}/'
    priced = sorted([c for c in cards if c.get('pb') is not None and 0 <= c['pb'] < len(B.BANDS)], key=top_order)
    upd = B.latest_sale(priced)
    # Dec 10 2026 (David, ranking drop review): "value" belongs to /price-guide/ (seo_targets.json), so this title
    # no longer says it and the two pages stop competing for "naruto card value".
    title = "What Are My Naruto Cards Worth? How to Check Yours | Jonin"
    desc = ('Find out what your original Bandai Naruto cards (2006–2013) are worth: read the card, match the exact '
            'version and compare real sold prices.')
    qas = [
        ('What are my Naruto cards worth?',
         'Most sell for a few dollars. Super Rares, promos, 1st Editions, foils and graded cards of popular characters '
         'are worth the most. Look up your card to see its price.'),
        ('Are Naruto cards worth anything?',   # Dec 7 2026 (David): exact search seen in Search Console
         'Yes, some are. Most original Bandai Naruto cards sell for a few dollars, but Super Rares, promos, 1st Edition foils '
         'and graded copies of popular characters can sell for hundreds or thousands. Look up your card, or browse the '
         '<a href="/price-guide/">Naruto card price guide</a>.'),
        ('What is the most valuable Naruto card?',
         'See <a href="/top-100/">the most expensive Naruto cards ever sold</a>, ranked by real sales, or '
         '<a href="/most-valuable/">the most valuable cards by character</a>.'),
        ('Is my Sasuke card worth money?',
         'It depends which one. Find it in <a href="/character/sasuke/">all Sasuke cards</a>, or see '
         '<a href="/character/sasuke/most-valuable/">the most valuable Sasuke cards</a>.'),
        ('Are Kayou Naruto cards covered?',
         'No. Jonin covers the original Bandai Naruto cards from 2006–2013. Kayou cards are a different game. '
         '<a href="/articles/bandai-naruto-ccg-vs-kayou-vs-mythos/">How to tell Bandai, Kayou and Mythos cards apart</a>.'),
        ('Can I sell my Naruto cards to Jonin?',
         'Yes. Sell to Jonin or a trusted buyer: <a href="/sell/">get an offer</a> for single cards, slabs, sealed or a whole collection.'),
    ]
    sets_n = {}
    for c in cards:
        sets_n[c['s']] = sets_n.get(c['s'], 0) + 1
    ytiles = ''.join(
        f'<a class="ytile" href="/year/{y}/"><b>{y}</b><span>{len(ms)} main set{"s" if len(ms) != 1 else ""}</span></a>'
        for y, ss in years.items() for ms in [[x for x in ss if x.get('kind') == 'Main']])
    # 1. Read your card: a real card (Naruto N-085, Curse of the Sand, Super Rare) with numbered pins
    pin = lambda n, x, y: f'<span class="pin" style="left:{x}%;top:{y}%">{n}</span>'
    read = f"""<section class="vsec"><p class="eyebrow">Step 1</p><h2>Read your card</h2>
<p class="sub">Here's where to look, on a real card.</p>
<div class="anat">
<figure class="sample">
<div class="shot"><img src="/img/guide/naruto-n-085-sample.webp" width="500" height="700" alt="Naruto Uzumaki N-085 Naruto CCG card, Curse of the Sand, Super Rare, with its parts labeled">
{pin(1, 27, 5)}{pin(5, 72, 28)}</div>
<div class="strip"><img src="/img/guide/naruto-n-085-strip.webp" width="1000" height="104" alt="Close-up of the bottom of the card: card number 085, set symbol, copyright line and three rarity dots">
{pin(2, 16.5, 50)}{pin(3, 25.8, 50)}{pin(4, 89.5, 50)}</div>
<figcaption>Bottom of the card, zoomed in</figcaption>
</figure>
<ol class="checks">
<li><b>Card type</b><span>Top left: Ninja, Jutsu or Mission. It's the N, J or M in the card number.</span></li>
<li><b>Card number</b><span>Bottom left. This one is 085, so it's N-085.</span></li>
<li><b>Set symbol</b><span>Right after the number. Each set has its own. This gourd means Curse of the Sand.</span></li>
<li><b>Rarity dots</b><span>After the copyright line. <a href="/articles/naruto-ccg-rarity-symbols/">Rarity symbols, explained</a>.</span><span class="rar"><em><span class="rs rs-C">C</span>Common</em><em><span class="rs"><i></i></span>Uncommon</em><em><span class="rs"><i></i><i></i></span>Rare</em><em><span class="rs rs-SR"><i></i><i></i><i></i></span>Super Rare</em></span></li>
<li><b>Foil</b><span>Does it shine? Foils sell for more than normal copies. <a href="/articles/naruto-ccg-foil-types/">Tell the foil types apart</a>.</span><span class="rar"><em><span class="fx f-flat"></span>Flat foil</em><em><span class="fx f-diamond"></span>Diamond</em><em><span class="fx f-wavy"></span>Wavy</em><em><span class="fx f-spiral"></span>Spiral</em><em><span class="fx f-prism"></span>Prism</em></span></li>
</ol></div>
<div class="also"><div><b>Edition</b><span>1st Edition or Unlimited. Each card page shows which editions it came in. <a href="/articles/naruto-ccg-1st-edition-vs-unlimited/">Where to find the stamp</a>.</span></div>
<div><b>Condition</b><span>Raw (not graded) or graded, like PSA 10. High grades sell for much more.</span></div></div>
</section>"""
    # 2. How to comp: search -> match the version -> compare sold prices
    comp = """<section class="vsec"><p class="eyebrow">Step 2</p><h2>How to price it</h2>
<p class="sub">Only compare with sales of the exact same version.</p>
<div class="flow">
<div class="fstep"><span class="no">1</span><h3>Find the card</h3>
<div class="mock msearch"><span class="mag"></span>Sasuke N-934<span class="caret"></span></div>
<p>Search the name or number.</p></div>
<span class="farr" aria-hidden="true">→</span>
<div class="fstep"><span class="no">2</span><h3>Match your version</h3>
<div class="mock mchips"><span class="on">1st Edition</span><span>Unlimited</span><span class="on">Foil</span><span>Normal</span><span class="on">Raw · NM</span><span>PSA 10</span></div>
<p>Pick the same edition, foil and grade as yours.</p></div>
<span class="farr" aria-hidden="true">→</span>
<div class="fstep"><span class="no">3</span><h3>Check sold prices</h3>
<div class="mock msold"><div><span>Sold · 1st Ed · Foil · Raw</span><b>$•••</b></div><div><span>Sold · 1st Ed · Foil · Raw</span><b>$•••</b></div><div class="x"><span>Listed · PSA 10</span><b>skip</b></div></div>
<p>Look at what it sold for, not what people are asking. Newer sales count most. <a href="/help/#which-sales">Which sales count</a>.</p></div>
</div>
<p class="btns"><a class="primary" href="/">Look up your card</a></p></section>"""
    faq = ('<section class="vsec"><p class="eyebrow">Questions</p><h2>Naruto card values, answered</h2><div class="faqs">'
           + ''.join(f'<details><summary>{e(q)}</summary><p>{a}</p></details>' for q, a in qas) + '</div></section>')
    body = f"""<div class="vg">
<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › Card values</nav>
<section class="vhero"><p class="eyebrow">Naruto CCG card values</p><h1>What are my Naruto cards worth?</h1>
{B.updated_html(upd)}
<p class="lede">Most Naruto cards sell for a few dollars. Rare cards, foils, 1st Editions and graded cards can be worth a lot more. Here's how to check yours.</p>
{B.not_kayou()}</section>
{read}
{comp}
<section class="vsec"><p class="eyebrow">Browse</p><h2>Find your card by year</h2><div class="ytiles">{ytiles}</div></section>
<section class="vsec"><p class="eyebrow">For reference</p><h2>The most valuable Naruto cards</h2>
<div class="grid">{"".join(tile_px(c, sets_by_id[c["s"]]) for c in priced[:6])}</div>
<p class="more"><a href="/top-100/">See the Top 100 →</a><a href="/price-guide/">Price guide →</a></p></section>
{faq}
<section class="vsell"><h2>Have Naruto cards to sell?</h2><p>Get an offer from Jonin or a trusted buyer, from a few slabs to a whole collection.</p><p class="btns"><a class="primary" href="/sell/">Get an offer</a></p></section>
</div>
"""
    img = next((c['img'] for c in priced if re.match(r'^https://', c.get('img') or '')), B.SITE + '/og.png')
    ld = B.ld_json({'@context': 'https://schema.org', '@graph': [
        dict({'@type': 'WebPage', 'name': title, 'description': desc, 'url': url}, **({'dateModified': upd} if upd else {})), faq_ld(qas),
        B.crumbs(('Naruto CCG cards', B.SITE + '/'), ('Card values', url))]})
    return B.HEAD.format(title=e(title), desc=e(desc), url=url, img=e(img), tw='summary_large_image', ld=ld) + body + B.FOOT
