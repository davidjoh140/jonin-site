"""Weekly Naruto card market report: /reports/weekly/<Monday>/ (David, Dec 7 2026).

Every Monday the "Market week" workflow freezes last week's (Mon-Sun) numbers as a DRAFT and emails David:
    python pipeline/market_week.py snapshot [YYYY-MM-DD]       (Monday the week starts; blank = last week)
David looks at the draft page, picks the card to watch (1, 2 or 3 from the suggestions, or any card id) and approves:
    python pipeline/market_week.py approve YYYY-MM-DD --watch 2
Approving makes the Instagram slides + caption (/reports/weekly/<Monday>/instagram/) and posts the report to News
(pipeline/news/<slug>.html -> /news/<slug>/, in Google like every News post). No Discord post (David, Dec 7).

Sections David chose (Dec 7): top 10 sales, new records, movers, card to watch.
- New records: a sale that beat that card's best earlier sale of the same version (edition, foil, grade), a card that
  entered the Top 100 (graded or raw), or a new #1 on a character's most-valuable list.
- Movers: a card's newest sale this week vs its previous sale of the same version (any sale vs last sale).
Counting follows the site rules (reports.counted): approved sales of a known printing and edition, one row per eBay item.
The draft page and the Instagram page stay out of Google; the News post is indexed.
"""
import datetime
import json
import os
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).resolve().parent
DIR = HERE / 'reports' / 'weekly'
TOP_N = 10            # top sales shown (David, Dec 7)
RECORDS_N = 12        # PLACEHOLDER: record rows shown, most expensive first
RECORD_MIN = 50       # PLACEHOLDER: a "best sale for this version" record needs a sale of at least $50
MOVERS_N = 5          # PLACEHOLDER: biggest risers and biggest drops shown
MOVER_MIN = 20        # PLACEHOLDER: both sales must be at least $20, so $2 -> $6 commons don't show as +200%
MOVER_MIN_PCT = 10    # PLACEHOLDER: changes smaller than 10% aren't movers
WATCH_ENDING_DAYS = 7  # PLACEHOLDER: the auction suggestion must end within 7 days of the snapshot
B = None              # build_pages, set by setup() when pages are built


def setup(build_pages):
    global B
    B = build_pages


# ---------- weeks

def last_monday(today=None):
    t = today or datetime.date.today()
    return t - datetime.timedelta(days=t.weekday() + 7)


def week_range(w):
    a = datetime.date.fromisoformat(w)
    if a.weekday() != 0:
        sys.exit(f'{w} is not a Monday')
    return a, a + datetime.timedelta(days=7)


def week_name(w):
    a, b = week_range(w)
    end = b - datetime.timedelta(days=1)
    left = f'{a:%b} {a.day}' + (f', {a.year}' if a.year != end.year else '')
    return f'{left} – {end:%b} {end.day}, {end.year}'


# ---------- 1. snapshot

def day(x):
    return str(x.get('sold_at') or '')[:10]


def vkey(x):
    return (x['card_id'], x.get('edition') or '', x.get('printing') or '', x.get('grader') or 'Raw',
            str(x.get('grade') or '') if (x.get('grader') or 'Raw') != 'Raw' else '')


def order(x):
    return (day(x), x.get('id') or 0)


def fetch_all():
    import supa
    sel = 'id,card_id,price,sold_at,status,printing,edition,grader,grade,url,source,external_id,created_at'
    return supa.select('sales', {'select': sel})


def undated_private(x):
    """A private sale dated the same day it was entered: its real sale date isn't known (David, Dec 7: the private sales
    he entered Dec 5 sold at different times over the past few months). PLACEHOLDER rule: these never count as a sale
    of the week they were entered in."""
    return (x.get('source') or '') == 'Private' and day(x) and day(x) == str(x.get('created_at') or '')[:10]


def fetch_auctions():
    """Live eBay auctions on a known card with at least one bid (so a $30,000 opening ask with no bids is skipped),
    for the "auction ending soon" watch suggestion."""
    import supa
    now = datetime.datetime.now(datetime.timezone.utc)
    soon = now + datetime.timedelta(days=WATCH_ENDING_DAYS)
    return supa.select('listings', {'select': 'card_id,price,grader,grade,ends_at,url,edition,printing,bids',
                                    'kind': 'eq.AUCTION', 'state': 'eq.active', 'card_id': 'not.is.null', 'bids': 'gte.1',
                                    'and': f'(ends_at.gte.{now:%Y-%m-%dT%H:%M:%SZ},ends_at.lt.{soon:%Y-%m-%dT%H:%M:%SZ})'})


def load_cards():
    d = json.loads((HERE.parent / 'public' / 'cards.json').read_text())
    return {c['s'] + ':' + c['n']: c for c in d['cards']}


def load_chars():
    import build_pages
    return build_pages.load_chars(), build_pages.char_cards


def sale_row(x):
    import reports
    r = reports.sale_row(x)
    r['id'] = x.get('id')
    return r


def compute(rows, w, auctions=(), cards=None, chars=None):
    """Everything in a weekly snapshot, from the sales table rows. Pure (no network), so it can be tested."""
    import reports
    import export_cards as X
    a, b = (str(d) for d in week_range(w))
    ok = reports.counted(rows)
    left_out = [x for x in ok if a <= day(x) < b and undated_private(x)]
    ok = [x for x in ok if not (a <= day(x) < b and undated_private(x))]
    week = [x for x in ok if a <= day(x) < b]
    before = [x for x in ok if day(x) < a]
    upto = [x for x in ok if day(x) < b]
    top = sorted(week, key=lambda x: (-float(x['price']), order(x)))

    # --- records: one row per sale, with every reason it's a record
    tags = {}

    def tag(x, t):
        tags.setdefault(x['id'], (x, []))[1].append(t)

    best_before = {}
    for x in before:
        k = vkey(x)
        best_before[k] = max(best_before.get(k, 0), float(x['price']))
    week_best = {}
    for x in week:
        k = vkey(x)
        if k not in week_best or float(x['price']) > float(week_best[k]['price']):
            week_best[k] = x
    for k, x in week_best.items():
        p = float(x['price'])
        if k in best_before and p > best_before[k] and p >= RECORD_MIN:
            tag(x, f'Best sale for this version (was {money(best_before[k])})')

    t_before, t_after = X.top100_lists(before), X.top100_lists(upto)
    for kind, label in (('g', 'graded'), ('r', 'raw')):
        was = {x['card_id'] for x in t_before[kind]}
        for i, x in enumerate(t_after[kind]):
            if a <= day(x) < b and x['card_id'] not in was:
                tag(x, f'Enters the Top 100 {label} at #{i + 1}')

    if cards is not None and chars:
        char_list, char_cards = chars
        bb, ba = X.best_sales(before), X.best_sales(upto)
        for ch in char_list:
            keys = [c['s'] + ':' + c['n'] for c in char_cards(ch, list(cards.values()))]
            if sum(1 for k in keys if k in ba) < 5:   # same rule as the site: a list goes live at 5 cards with a sale
                continue
            top_a = max((ba[k] for k in keys if k in ba), key=lambda x: float(x['price']))
            top_b = max((bb[k] for k in keys if k in bb), key=lambda x: float(x['price']), default=None)
            if a <= day(top_a) < b and (top_b is None or float(top_a['price']) > float(top_b['price'])):
                tag(top_a, f'New #1 most valuable {ch["label"]} card')

    records = []
    for x, ts in sorted(tags.values(), key=lambda v: -float(v[0]['price']))[:RECORDS_N]:
        records.append({**sale_row(x), 'tags': ts})

    # --- movers: newest sale this week vs the sale before it, same card and version
    hist = {}
    for x in sorted(upto, key=order):
        hist.setdefault(vkey(x), []).append(x)
    moves = []
    for k, xs in hist.items():
        if not (a <= day(xs[-1]) < b) or len(xs) < 2:
            continue
        new, old = xs[-1], xs[-2]
        pn, po = float(new['price']), float(old['price'])
        if min(pn, po) < MOVER_MIN:
            continue
        pct = (pn - po) / po * 100
        if abs(pct) < MOVER_MIN_PCT:
            continue
        moves.append({**sale_row(new), 'prev': po, 'prev_date': day(old), 'pct': round(pct, 1)})
    up = sorted([m for m in moves if m['pct'] > 0], key=lambda m: -m['pct'])[:MOVERS_N]
    down = sorted([m for m in moves if m['pct'] < 0], key=lambda m: m['pct'])[:MOVERS_N]

    # --- card to watch: three suggestions, David picks one when he approves
    cands, seen = [], set()

    def cand(card, why, url=''):
        if card and card not in seen:
            seen.add(card)
            cands.append({'card': card, 'why': why, 'url': url})

    counts = {}
    for x in week:
        n, s = counts.get(x['card_id'], (0, 0.0))
        counts[x['card_id']] = (n + 1, s + float(x['price']))
    hot = max(((k, v[0], v[1]) for k, v in counts.items()), key=lambda t: (t[1], t[2]), default=None)
    if hot and hot[1] >= 2:
        cand(hot[0], f'Sold {hot[1]} times this week, more than any other card')
    if up:
        cand(up[0]['card'], f'Last sale up {up[0]["pct"]:.0f}%: {money(up[0]["prev"])} → {money(up[0]["price"])} ({up[0]["version"]})')
    for l in sorted(auctions, key=lambda l: -float(l.get('price') or 0)):
        if l.get('card_id') in seen:
            continue
        g = 'Raw' if (l.get('grader') or 'Raw') == 'Raw' else f'{l["grader"]} {l.get("grade") or ""}'.strip()
        end = datetime.datetime.fromisoformat(str(l['ends_at']).replace('Z', '+00:00'))
        bids = int(l.get('bids') or 0)
        cand(l['card_id'], f'{g} auction at {money(l["price"])} with {bids} bid{"" if bids == 1 else "s"}, ends {end:%b} {end.day}',
             (l.get('url') or '').split('?')[0])
        break
    for x in top:
        if len(cands) >= 3:
            break
        cand(x['card_id'], f'Top sale of the week: {money(x["price"])} ({X.version_label(x)})')

    return {
        'week': w, 'end': str(week_range(w)[1] - datetime.timedelta(days=1)), 'status': 'draft',
        'made': datetime.date.today().isoformat(),
        'pending': sum(1 for x in rows if x.get('status') == 'pending' and a <= day(x) < b),
        'left_out': {'count': len(left_out), 'dollars': round(sum(float(x['price']) for x in left_out), 2)},
        'totals': reports.totals(week),
        'top': [sale_row(x) for x in top[:TOP_N]],
        'records': records, 'movers': {'up': up, 'down': down},
        'watch_candidates': cands[:3], 'watch': None,
    }


def money(v):
    v = float(v)
    return f'${v:,.0f}' if v >= 100 or v == int(v) else f'${v:,.2f}'


def path_of(w):
    return DIR / f'{w}.json'


def snapshot(w):
    p = path_of(w)
    if p.exists() and json.loads(p.read_text()).get('status') == 'approved':
        sys.exit(f'{w} is already approved; its numbers stay frozen.')
    try:
        auctions = fetch_auctions()
    except Exception as e:   # the auction suggestion is optional
        print('auctions skipped:', e)
        auctions = []
    snap = compute(fetch_all(), w, auctions, load_cards(), load_chars())
    DIR.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(snap, indent=1, ensure_ascii=False) + '\n')
    t = snap['totals']
    print(f"{w}: {t['sales']} sales, {money(t['dollars'])}; {snap['pending']} pending; "
          f"{len(snap['records'])} records; {len(snap['movers']['up'])}+{len(snap['movers']['down'])} movers -> {p}")
    return snap


def notify(snap):
    """Email David that a draft is waiting on him (email_outbox -> Resend, same as the Monday search report)."""
    import supa
    w = snap['week']
    t = snap['totals']
    cards = load_cards()
    lines = [f"Last week's market report is ready for you to check: https://jonin.cards/reports/weekly/{w}/",
             f"{t['sales']} sales, {money(t['dollars'])} total. {snap['pending']} sales from that week are still pending in the Hub "
             "(approve them first if you want them in; then run Refresh below)."]
    lo = snap.get('left_out') or {}
    if lo.get('count'):
        lines.append(f"Left out: {lo['count']} private sales ({money(lo['dollars'])}) dated the day they were entered (real sale date unknown).")
    lines += ['',
             'Pick the card to watch:']
    for i, c in enumerate(snap['watch_candidates']):
        cd = cards.get(c['card'], {})
        lines.append(f"  {i + 1}. {cd.get('name', c['card'])} {cd.get('n', '')}: {c['why']}")
    lines += ['', 'To approve:',
              '1. Open https://github.com/davidjoh140/jonin-site/actions/workflows/market-week.yml',
              '2. Click "Run workflow" (right side), set "action" to approve, type the number of your pick in "watch", click the green "Run workflow".',
              '   That posts it to News on jonin.cards and makes the Instagram slides + caption at '
              f'https://jonin.cards/reports/weekly/{w}/instagram/ (about 15 minutes later).',
              '', 'Refresh (after approving more pending sales): same page, "action" = snapshot.']
    supa.insert('email_outbox', [{'subject': f'Jonin weekly market report ready: {week_name(w)}',
                                  'body_text': '\n'.join(lines)}], returning=False)


# ---------- 2. approve: card to watch, Instagram slides + caption, News post

def news_slug(w):
    a = datetime.date.fromisoformat(w)
    return f'naruto-card-market-report-week-of-{a:%b}-{a.day}-{a.year}'.lower()


def approve(w, watch):
    p = path_of(w)
    if not p.exists():
        sys.exit(f'No draft for {w}; run the snapshot first.')
    snap = json.loads(p.read_text())
    cards = load_cards()
    if re.fullmatch(r'[1-3]', watch or ''):
        i = int(watch) - 1
        if i >= len(snap['watch_candidates']):
            sys.exit(f'There is no suggestion {watch}.')
        snap['watch'] = snap['watch_candidates'][i]
    elif watch in cards:
        snap['watch'] = next((c for c in snap['watch_candidates'] if c['card'] == watch), {'card': watch, 'why': '', 'url': ''})
    else:
        sys.exit(f'"watch" must be 1, 2, 3 or a card id like 9:N-US-066 (got "{watch}").')
    snap['status'] = 'approved'
    snap['approved'] = snap.get('approved') or datetime.date.today().isoformat()
    snap['news'] = news_slug(w)
    import market_week_slides as S
    out = HERE.parent / 'public' / 'reports' / 'weekly' / w / 'instagram'
    slides = S.render(snap, cards, out)
    snap['slides'] = [s.name for s in slides]
    snap['caption'] = caption(snap, cards)
    p.write_text(json.dumps(snap, indent=1, ensure_ascii=False) + '\n')
    news = write_news(snap)
    print(f'{w} approved; {len(slides)} slides in {out}; News post {news}')


def card_name(cards, key):
    c = cards.get(key)
    return f'{c["name"]} {c["n"]}' if c else key


def caption(snap, cards):
    t = snap['totals']
    lines = [f"Naruto card market, week of {week_name(snap['week'])} 📈", '',
             f"{t['sales']:,} sales · {money(t['dollars'])} total", '']
    if snap['top']:
        lines.append('Top sales:')
        lines += [f"{i + 1}. {card_name(cards, x['card'])} ({x['version']}): {money(x['price'])}" for i, x in enumerate(snap['top'][:3])]
        lines.append('')
    if snap.get('watch'):
        lines += [f"Card to watch: {card_name(cards, snap['watch']['card'])}", '']
    lines += ['Full report, every sale and prices: link in bio (jonin.cards)', '',
              '#narutoccg #narutocards #bandai #narutocardgame #tcgcollector #psa']   # PLACEHOLDER hashtags
    return '\n'.join(lines)


def write_news(snap):
    """The approved report as a News post: pipeline/news/<slug>.html (meta + body), built and indexed like every
    other News article (sitemap, NewsArticle markup). Frozen once written, like the numbers."""
    import build_pages
    setup(build_pages)
    build_pages.AB.setup(build_pages)
    cards = load_cards()
    d = json.loads((HERE.parent / 'public' / 'cards.json').read_text())
    sets_by_id = {x['id']: x for x in d['sets']} if isinstance(d['sets'], list) else d['sets']
    w, t = snap['week'], snap['totals']
    name = week_name(w)
    lead = snap['top'][0] if snap['top'] else None
    lc = cards.get(lead['card']) if lead else None
    img = (lc.get('img') if lc and re.match(r'^https://', lc.get('img') or '') else '') or 'https://jonin.cards/og.png'
    meta = {'slug': snap['news'], 'title': f'Naruto Card Market Report: Week of {name}',
            'short': f'Market report: {name}',
            'description': (f"Naruto card sales for the week of {name}: {t['sales']:,} sales, {money(t['dollars'])} total"
                            + (f", top sale {money(lead['price'])} ({card_name(cards, lead['card'])})" if lead else '') + '.'),
            'published': snap['approved'], 'image': img, 'category': 'Market'}
    body = (f'<p class="lede"><b>{B.e(summary(snap, cards))}</b></p>\n' + sections(snap, cards, sets_by_id))
    out = HERE / 'news' / f"{snap['news']}.html"
    out.write_text('<!--meta\n' + json.dumps(meta, indent=1, ensure_ascii=False) + '\n-->\n' + STYLE + body)
    return out


# ---------- 3. pages

def load():
    out = []
    for f in sorted(DIR.glob('*.json'), reverse=True) if DIR.exists() else []:
        if re.fullmatch(r'\d{4}-\d{2}-\d{2}', f.stem):
            out.append(json.loads(f.read_text()))
    return out


def page_head(title, desc, url, img):
    page = B.HEAD.format(title=B.e(title), desc=B.e(desc), url=url, img=B.e(img), tw='summary_large_image',
                         ld='<meta name="robots" content="noindex">')
    return B.drop_canonical(page)


def summary(r, cards_by_key):
    t, name = r['totals'], week_name(r['week'])
    lead = r['top'][0] if r['top'] else None
    lc = cards_by_key.get(lead['card']) if lead else None
    s = f"Jonin counted {t['sales']:,} Naruto CCG sales in the week of {name}, worth {money(t['dollars'])} in total."
    if lead and lc:
        s += f" The biggest was {lc['name']} {lc['n']} ({lead['version']}) at {money(lead['price'])}."
    return s


def sections(r, cards_by_key, sets_by_id):
    """The report itself (stat tiles, top sales, records, movers, card to watch): shared by the draft page and the
    News post."""
    e, t = B.e, r['totals']

    def card_link(key):
        c = cards_by_key.get(key)
        if not c:
            return e(key)
        return f'<a href="/card/{B.slug(c)}/">{e(c["name"])} <span class="mt">{e(c["n"])}</span></a>'

    def set_name(key):
        c = cards_by_key.get(key)
        return e(sets_by_id[c['s']]['name']) if c and c['s'] in sets_by_id else ''

    def where(x):
        return B.AB.sale_link(x['url'], x['source'], x['card']).removeprefix(' · ')

    th = lambda *cols: '<thead><tr>' + ''.join(f'<th>{c}</th>' for c in cols) + '</tr></thead>'
    tw = lambda head, rows: f'<div class="rptw"><table class="rpt">{head}<tbody>{rows}</tbody></table></div>\n'
    cardcell = lambda k: f'<td>{card_link(k)}<br><span class="mt">{set_name(k)}</span></td>'
    h2 = lambda title, sub='': f'<h2>{title}</h2>' + (f'<p class="mt">{sub}</p>' if sub else '') + '\n'

    top = ''.join(f'<tr><td>{i + 1}</td>{cardcell(x["card"])}<td>{e(x["version"])}</td><td><b>{money(x["price"])}</b></td>'
                  f'<td>{e(B.sale_day(x["date"]))}</td><td>{where(x)}</td></tr>' for i, x in enumerate(r['top']))
    recs = ''.join(f'<tr>{cardcell(x["card"])}<td>{e(x["version"])}</td><td><b>{money(x["price"])}</b></td>'
                   f'<td>{"<br>".join(e(t) for t in x["tags"])}</td><td>{where(x)}</td></tr>' for x in r['records'])

    def mover_rows(xs):
        return ''.join(f'<tr>{cardcell(m["card"])}<td>{e(m["version"])}</td>'
                       f'<td>{money(m["prev"])} <span class="mt">({e(B.sale_day(m["prev_date"]))})</span> → <b>{money(m["price"])}</b></td>'
                       f'<td class="{"wkup" if m["pct"] > 0 else "wkdn"}">{"+" if m["pct"] > 0 else "−"}{abs(m["pct"]):.0f}%</td>'
                       f'<td>{where(m)}</td></tr>' for m in xs)

    up, down = r['movers']['up'], r['movers']['down']
    mhead = th('Card', 'Version', 'Last sale → this week', 'Change', 'Where')
    watch = ''
    if r.get('watch'):
        wc = cards_by_key.get(r['watch']['card'])
        img = f'<img src="{e(wc["img"])}" alt="{e(wc["name"])}" width="160" loading="lazy">' if wc and wc.get('img') else ''
        watch = (h2('Card to watch') + f'<div class="wkwatch">{img}<div><p class="wkwn">{card_link(r["watch"]["card"])}</p>'
                 f'<p class="mt">{set_name(r["watch"]["card"])}</p><p>{e(r["watch"].get("why") or "")}</p></div></div>\n')
    elif r.get('status') != 'approved':
        items = ''.join(f'<li><b>{i + 1}.</b> {card_link(c["card"])}: {e(c["why"])}</li>' for i, c in enumerate(r['watch_candidates']))
        watch = h2('Card to watch: pick one', 'Suggestions; David picks one when he approves') + f'<ol class="wkcands">{items}</ol>\n'
    tiles = ''.join(f'<li><b>{v}</b><span>{k}</span></li>' for k, v in (
        ('sales counted', f"{t['sales']:,}"), ('total sold', money(t['dollars'])),
        ('graded / raw', f"{t['graded']:,} / {t['raw']:,}"), ('different cards sold', f"{t['cards']:,}")))
    return (f'<ul class="rptiles">{tiles}</ul>\n'
            f'<p class="mt">Original Bandai Naruto CCG (2006–2013) only, {e(week_name(r["week"]))}. {B.SALES_RULE}{B.HOW_SALES}.</p>'
            + B.AD_P + '\n'
            + h2(f'Top {len(r["top"])} Naruto card sales of the week') + tw(th('#', 'Card', 'Version', 'Price', 'Sold', 'Where'), top)
            + (h2('New records', 'Best sale for that version, new Top 100 entries and new #1 cards by character')
               + tw(th('Card', 'Version', 'Price', 'Record', 'Where'), recs) if r['records'] else '')
            + (h2('Movers', 'Each card’s newest sale vs its previous sale of the same version') if up or down else '')
            + ('<h3 class="wkh">Up</h3>' + tw(mhead, mover_rows(up)) if up else '')
            + ('<h3 class="wkh">Down</h3>' + tw(mhead, mover_rows(down)) if down else '')
            + watch
            + '<p class="mt" style="margin-top:22px"><a href="/top-100/">Most expensive Naruto cards: Top 100</a> · '
            '<a href="/price-guide/">Naruto card price guide</a> · <a href="/news/">More Naruto card news</a></p>\n')


def draft_page(r, cards_by_key, sets_by_id, style):
    """/reports/weekly/<w>/: the draft David checks before approving (noindex). Approved weeks live in News instead."""
    e, w = B.e, r['week']
    name = week_name(w)
    bar = ('<p class="rpdraft">DRAFT: not posted yet. David picks the card to watch and approves it '
           '(GitHub → Actions → Market week → Run workflow → action: approve, watch: 1, 2 or 3). Approving posts it to News. '
           f'{r.get("pending", 0)} sale{"" if r.get("pending") == 1 else "s"} from this week still pending in the Hub at this snapshot ({e(r.get("made", ""))}).'
           + (f' Left out: {r["left_out"]["count"]} private sale{"" if r["left_out"]["count"] == 1 else "s"} ({money(r["left_out"]["dollars"])}) '
              'dated the day they were entered, so their real sale date is unknown.' if (r.get('left_out') or {}).get('count') else '')
           + '</p>\n')
    body = (bar + f'<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › News › {e(name)} (draft)</nav>\n'
            f'<article class="news"><h1>Naruto Card Market Report: Week of {e(name)}</h1>\n'
            f'<p class="lede"><b>{e(summary(r, cards_by_key))}</b></p>\n' + sections(r, cards_by_key, sets_by_id) + '</article>\n')
    return page_head(f'DRAFT market report: {name} | Jonin', 'Draft weekly market report', f'{B.SITE}/reports/weekly/{w}/',
                     B.SITE + '/og.png') + style + STYLE + body + B.FOOT


def ig_page(r, style):
    """/reports/weekly/<w>/instagram/: the slides to download and the caption to copy (for David; unlinked, noindex)."""
    e, w = B.e, r['week']
    imgs = ''.join(f'<a href="{e(s)}" download><img src="{e(s)}" alt="Slide {i + 1}" width="270" loading="lazy"></a>'
                   for i, s in enumerate(r.get('slides') or []))
    news = f'<p><a href="/news/{e(r["news"])}/">The News post</a></p>\n' if r.get('news') else ''
    body = (f'<section class="sethead"><p class="eyebrow">Instagram carousel</p><h1>Weekly market report: {e(week_name(w))}</h1>'
            '<p class="lede">Tap a slide to download it, post them in order, then paste the caption.</p></section>\n'
            f'<div class="wkslides">{imgs}</div>\n<h2>Caption</h2><textarea class="wkcap" readonly rows="16" onclick="this.select()">'
            f'{e(r.get("caption") or "")}</textarea>\n' + news)
    return page_head(f'Instagram: {week_name(w)} | Jonin', 'Weekly report slides', f'{B.SITE}/reports/weekly/{w}/instagram/',
                     B.SITE + '/og.png') + style + STYLE + body + B.FOOT


STYLE = """<style>
.rptiles{list-style:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;padding:0;margin:16px 0}
.rptiles li{border:1px solid var(--line,#ddd);border-radius:10px;padding:12px}
.rptiles b{display:block;font-size:1.4rem}.rptiles span{font-size:.85rem;opacity:.75}
.rptw{overflow-x:auto;margin:8px 0 22px}
.rpt{width:100%;border-collapse:collapse;font-size:.92rem}
.rpt th,.rpt td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line,#ddd);vertical-align:top}
.rpt th{font-size:.8rem;text-transform:uppercase;letter-spacing:.04em;opacity:.7}
.wkup{color:#5fbf77;font-weight:700}.wkdn{color:#e0603f;font-weight:700}
.wkh{margin:10px 0 0;font-size:1rem}
.wkwatch{display:flex;gap:16px;align-items:flex-start;margin:8px 0 22px}.wkwatch img{border-radius:8px;height:auto}
.wkwn{font-size:1.15rem;font-weight:700;margin:0}
.wkcands li{margin:6px 0}
.wkslides{display:flex;flex-wrap:wrap;gap:12px;margin:12px 0 24px}.wkslides img{border-radius:8px;display:block;height:auto}
.wkcap{width:100%;box-sizing:border-box;background:var(--panel);color:var(--ink);border:1px solid var(--edge);border-radius:8px;padding:12px;font:14px/1.5 Inter,sans-serif}
</style>
"""


def build(cards_by_key, sets_by_id, write, root, style):
    """public/reports/weekly/<w>/: the draft page for weeks waiting on David, the Instagram page for approved ones.
    Neither goes in the sitemap; the approved report itself is a News post (pipeline/news/)."""
    import shutil
    reps = load()
    base = os.path.join(root, 'reports', 'weekly')
    changed, keep = 0, set()
    for r in reps:
        keep.add(r['week'])
        page = os.path.join(base, r['week'], 'index.html')
        if r.get('status') == 'approved':
            if os.path.exists(page):
                os.remove(page)
            changed += write(os.path.join(base, r['week'], 'instagram', 'index.html'), ig_page(r, style))
        else:
            changed += write(page, draft_page(r, cards_by_key, sets_by_id, style))
    for name in sorted(os.listdir(base)) if os.path.isdir(base) else []:
        if os.path.isdir(os.path.join(base, name)) and name not in keep:
            shutil.rmtree(os.path.join(base, name))
    return changed


def latest_approved():
    return next((r for r in load() if r.get('status') == 'approved' and r.get('news')), None)


if __name__ == '__main__':
    sys.path.insert(0, str(HERE))
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not args or args[0] not in ('snapshot', 'approve'):
        sys.exit('usage: market_week.py snapshot [YYYY-MM-DD] [--notify] | approve YYYY-MM-DD --watch N')
    w = args[1] if len(args) > 1 and args[1] else str(last_monday())
    if args[0] == 'snapshot':
        s = snapshot(w)
        if '--notify' in sys.argv:
            notify(s)
    else:
        i = sys.argv.index('--watch') if '--watch' in sys.argv else -1
        approve(w, sys.argv[i + 1] if 0 <= i < len(sys.argv) - 1 else '')
