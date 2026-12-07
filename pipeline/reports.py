"""Monthly Naruto card market report: /reports/<YYYY-MM>/ (David, Dec 4 2026).

A dated page other sites can cite ("Naruto card sales hit $X in November"). Two steps:

1. Snapshot (run by hand or by the "Market report" workflow):
       python pipeline/reports.py 2026-11
   Reads the month's approved sales from Supabase and freezes the numbers in pipeline/reports/2026-11.json with
   "status": "draft". Frozen, so a published report never shifts under a link that cites it. Re-run it after David
   approves more of that month's pending sales; it refuses once the report is published.
2. David reviews the draft at https://jonin.cards/reports/2026-11/ (noindex, out of the sitemap, a DRAFT bar on top),
   then publishes:
       python pipeline/reports.py 2026-11 --publish
   Published reports go in the sitemap, the /reports/ list, and get linked from the price guide and Top 100.

Counting follows the site rules (export_cards.price_stats): approved sales of a known printing and edition, one row per
eBay item (dedupe_sales). Same rules as every other number on jonin.cards.
"""
import datetime
import json
import pathlib
import re
import statistics
import sys

DIR = pathlib.Path(__file__).resolve().parent / 'reports'
TOP_N = 10        # PLACEHOLDER (Dec 4): biggest sales shown
RAW_N = 5         # PLACEHOLDER: biggest raw sales shown
SOLD_N = 10       # PLACEHOLDER: most-sold cards shown
B = None


def setup(build_pages):
    global B
    B = build_pages


def month_range(m):
    y, mo = map(int, m.split('-'))
    a = datetime.date(y, mo, 1)
    b = datetime.date(y + (mo == 12), mo % 12 + 1, 1)
    return a, b


def prev_month(m):
    a, _ = month_range(m)
    p = a - datetime.timedelta(days=1)
    return f'{p.year}-{p.month:02d}'


# ---------- 1. snapshot

def counted(rows):
    import export_cards as X
    ok = [x for x in rows if x.get('card_id') and x.get('status') == 'approved' and float(x.get('price') or 0) > 0
          and (x.get('printing') or '') != '?' and (x.get('edition') or '') != '?']
    return X.dedupe_sales(ok)


def fetch(m):
    import supa
    a, b = month_range(m)
    sel = 'id,card_id,price,sold_at,status,printing,edition,grader,grade,url,source,external_id'
    return supa.select('sales', {'select': sel, 'and': f'(sold_at.gte.{a},sold_at.lt.{b})'})


def totals(sales):
    graded = [x for x in sales if (x.get('grader') or 'Raw') != 'Raw']
    return {'sales': len(sales), 'dollars': round(sum(float(x['price']) for x in sales), 2),
            'graded': len(graded), 'raw': len(sales) - len(graded), 'cards': len({x['card_id'] for x in sales})}


def sale_row(x):
    import export_cards as X
    return {'card': x['card_id'], 'price': float(x['price']), 'version': X.version_label(x),
            'date': str(x.get('sold_at') or '')[:10], 'url': x.get('url') or '', 'source': x.get('source') or ''}


def snapshot(m):
    path = DIR / f'{m}.json'
    if path.exists() and json.loads(path.read_text()).get('status') == 'published':
        sys.exit(f'{m} is already published; its numbers stay frozen.')
    rows = fetch(m)
    sales = counted(rows)
    prev = counted(fetch(prev_month(m)))
    by_card = {}
    for x in sales:
        by_card.setdefault(x['card_id'], []).append(float(x['price']))
    most = sorted(by_card.items(), key=lambda kv: (-len(kv[1]), -sum(kv[1])))[:SOLD_N]
    top = sorted(sales, key=lambda x: -float(x['price']))
    raw = [x for x in top if (x.get('grader') or 'Raw') == 'Raw']
    snap = {
        'month': m, 'status': 'draft', 'made': datetime.date.today().isoformat(), 'compare': False,
        'pending': sum(1 for x in rows if x.get('status') == 'pending'),
        'totals': totals(sales), 'prev': {'month': prev_month(m), **totals(prev)},
        'top': [sale_row(x) for x in top[:TOP_N]],
        'top_raw': [sale_row(x) for x in raw[:RAW_N]],
        'most_sold': [{'card': k, 'count': len(v), 'median': round(statistics.median(v), 2)} for k, v in most],
    }
    DIR.mkdir(exist_ok=True)
    path.write_text(json.dumps(snap, indent=1, ensure_ascii=False) + '\n')
    print(f"{m}: {snap['totals']['sales']} sales, ${snap['totals']['dollars']:,.0f}; {snap['pending']} still pending -> {path}")


def publish(m):
    path = DIR / f'{m}.json'
    snap = json.loads(path.read_text())
    snap['status'] = 'published'
    snap['published'] = datetime.date.today().isoformat()
    path.write_text(json.dumps(snap, indent=1, ensure_ascii=False) + '\n')
    print(f'{m} published')


# ---------- 2. pages (called by build_pages.py)

def load():
    out = []
    for f in sorted(DIR.glob('*.json'), reverse=True) if DIR.exists() else []:
        if re.fullmatch(r'\d{4}-\d{2}', f.stem):
            out.append(json.loads(f.read_text()))
    return out


def month_name(m):
    a, _ = month_range(m)
    return f'{a:%B} {a.year}'


def pct(a, b):
    if not b:
        return ''
    d = (a - b) / b * 100
    return f'{"up" if d >= 0 else "down"} {abs(d):.0f}%'


def report_page(r, cards_by_key, sets_by_id):
    e, SITE, money = B.e, B.SITE, B.money
    m, t, p = r['month'], r['totals'], r['prev']
    name, pname = month_name(m), month_name(p['month'])
    draft = r.get('status') != 'published'
    url = f'{SITE}/reports/{m}/'
    lead = r['top'][0] if r['top'] else None
    lc = cards_by_key.get(lead['card']) if lead else None

    def card_link(key):
        c = cards_by_key.get(key)
        if not c:
            return e(key)
        return f'<a href="/card/{B.slug(c)}/">{e(c["name"])} <span class="mt">{e(c["n"])}</span></a>'

    def set_name(key):
        c = cards_by_key.get(key)
        return e(sets_by_id[c['s']]['name']) if c and c['s'] in sets_by_id else ''

    def sale_rows(xs):
        out = ''
        for i, x in enumerate(xs):
            src = B.AB.sale_link(x['url'], x['source'], x['card']).removeprefix(' · ')
            out += (f'<tr><td>{i + 1}</td><td>{card_link(x["card"])}<br><span class="mt">{set_name(x["card"])}</span></td>'
                    f'<td>{e(x["version"])}</td><td><b>{money(x["price"])}</b></td><td>{e(B.sale_day(x["date"]))}</td><td>{src}</td></tr>')
        return out

    # Month-over-month change only once Jonin's sale coverage is steady (PLACEHOLDER, Dec 4): November's count jumped
    # mostly because Jonin started tracking more sales (Card Ladder import, scanner), not because the market tripled.
    vs_n, vs_d = (pct(t['sales'], p['sales']), pct(t['dollars'], p['dollars'])) if r.get('compare') else ('', '')
    summary = (f"Jonin counted {t['sales']:,} Naruto CCG sales in {name}, worth {money(t['dollars'])} in total"
               + (f" ({vs_d} from {pname})" if vs_d else '') + '.')
    if lead and lc:
        summary += (f" The biggest was {lc['name']} {lc['n']} ({lead['version']}) at {money(lead['price'])}.")
    title = f'Naruto Card Market Report: {name} | Jonin'
    desc = (f"{name} Naruto card sales: {t['sales']:,} sales, {money(t['dollars'])} total"
            + (f", top sale {money(lead['price'])}" if lead else '') + '. Biggest sales and most-sold cards, from real sold listings.')
    tiles = ''.join(f'<li><b>{v}</b><span>{k}</span></li>' for k, v in (
        ('sales counted', f"{t['sales']:,}" + (f' <small>({vs_n})</small>' if vs_n else '')),
        ('total sold', money(t['dollars'])),
        ('graded / raw', f"{t['graded']:,} / {t['raw']:,}"),
        ('different cards sold', f"{t['cards']:,}")))
    most = ''.join(f'<tr><td>{i + 1}</td><td>{card_link(x["card"])}<br><span class="mt">{set_name(x["card"])}</span></td>'
                   f'<td>{x["count"]}</td><td>{money(x["median"])}</td></tr>' for i, x in enumerate(r['most_sold']))
    th = lambda *cols: '<thead><tr>' + ''.join(f'<th>{c}</th>' for c in cols) + '</tr></thead>'
    bar = ('<p class="rpdraft">DRAFT: not public yet. David reviews the month\'s pending sales, then publishes. '
           f'{r.get("pending", 0)} sales were still pending at this snapshot ({e(r.get("made", ""))}).</p>\n') if draft else ''
    hub = 'Market reports' if draft else '<a href="/reports/">Market reports</a>'   # /reports/ exists once one is published
    body = (bar + f'<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › {hub} › '
            f'{e(name)}</nav>\n<section class="sethead"><p class="eyebrow">Monthly market report</p>'
            f'<h1>Naruto card market report: {e(name)}</h1>\n<p class="lede"><b>{e(summary)}</b></p>\n'
            f'<ul class="rptiles">{tiles}</ul>\n'
            f'<p class="mt">Original Bandai Naruto CCG (2006–2013) only. {B.SALES_RULE}{B.HOW_SALES}. '
            f'Numbers frozen {e(B.sale_day(r.get("published") or r.get("made", "")))}.</p>' + B.AD_P + '</section>\n'
            + B.sec_head(f'The {len(r["top"])} biggest Naruto card sales of {e(name)}')
            + f'<div class="rptw"><table class="rpt">{th("#", "Card", "Version", "Price", "Sold", "Where")}<tbody>{sale_rows(r["top"])}</tbody></table></div>\n'
            + (B.sec_head(f'Biggest raw sales of {e(name)}', 'Ungraded cards')
               + f'<div class="rptw"><table class="rpt">{th("#", "Card", "Version", "Price", "Sold", "Where")}<tbody>{sale_rows(r["top_raw"])}</tbody></table></div>\n'
               if r.get('top_raw') else '')
            + B.sec_head(f'Most-sold Naruto cards in {e(name)}', 'Every version counted together')
            + f'<div class="rptw"><table class="rpt">{th("#", "Card", "Sales", "Middle price")}<tbody>{most}</tbody></table></div>\n'
            + '<p class="mt" style="margin-top:22px"><a href="/top-100/">Most expensive Naruto cards ever sold: Top 100</a> · '
            '<a href="/price-guide/">Naruto card price guide</a> · <a href="' + B.WORTH_GUIDE + '">What are my cards worth?</a>'
            + ('' if draft else ' · <a href="/reports/">All market reports</a>') + '</p>\n'
            '<p class="lsnote">' + B.AD + '</p>\n')
    img = (lc.get('img') if lc and re.match(r'^https://', lc.get('img') or '') else '') or SITE + '/og.png'
    if draft:
        page = B.HEAD.format(title=e(title), desc=e(desc), url=url, img=e(img), tw='summary_large_image',
                             ld='<meta name="robots" content="noindex">') + STYLE + body + B.FOOT
        return B.drop_canonical(page)
    ld = B.ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'Article', 'headline': f'Naruto card market report: {name}', 'description': desc, 'url': url,
         'datePublished': r.get('published'), 'dateModified': r.get('published'), 'author': B.AUTHOR,
         'publisher': {'@type': 'Organization', 'name': 'Jonin', 'url': SITE + '/'}, 'image': img},
        B.crumbs(('Naruto CCG cards', SITE + '/'), ('Market reports', SITE + '/reports/'), (name, url))]})
    return B.HEAD.format(title=e(title), desc=e(desc), url=url, img=e(img), tw='summary_large_image', ld=ld) + STYLE + body + B.FOOT


def index_page(pub):
    e, SITE, money = B.e, B.SITE, B.money
    url = f'{SITE}/reports/'
    title = 'Naruto Card Market Reports – Monthly Sales Data | Jonin'
    desc = 'Monthly Naruto CCG market reports: total sales, the biggest sales and the most-sold cards each month, from real sold listings.'
    rows = ''.join(f'<li><a href="/reports/{r["month"]}/"><b>{e(month_name(r["month"]))}</b></a> '
                   f'<span class="mt">{r["totals"]["sales"]:,} sales · {money(r["totals"]["dollars"])} total'
                   + (f' · top sale {money(r["top"][0]["price"])}' if r['top'] else '') + '</span></li>' for r in pub)
    body = ('<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a> › Market reports</nav>\n'
            '<section class="sethead"><h1>Naruto card market reports</h1>\n'
            '<p class="lede">Every month, the Naruto CCG market in numbers: how many cards sold, for how much, and which cards led. '
            f'Built from the same verified sales as the rest of Jonin.{B.HOW_SALES}</p></section>\n'
            f'<ul class="rplist">{rows}</ul>\n')
    ld = B.ld_json({'@context': 'https://schema.org', '@graph': [
        {'@type': 'ItemList', 'name': 'Naruto card market reports', 'url': url, 'numberOfItems': len(pub),
         'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': f'Naruto card market report: {month_name(r["month"])}',
                              'url': f'{SITE}/reports/{r["month"]}/'} for i, r in enumerate(pub)]},
        B.crumbs(('Naruto CCG cards', SITE + '/'), ('Market reports', url))]})
    return B.HEAD.format(title=e(title), desc=e(desc), url=url, img=e(SITE + '/og.png'), tw='summary', ld=ld) + STYLE + body + B.FOOT


STYLE = """<style>
.rpdraft{background:#b3261e;color:#fff;padding:10px 14px;border-radius:8px;font-weight:600;margin:12px 0}
.rptiles{list-style:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;padding:0;margin:16px 0}
.rptiles li{border:1px solid var(--line,#ddd);border-radius:10px;padding:12px}
.rptiles b{display:block;font-size:1.4rem}.rptiles small{font-weight:400;font-size:.8rem}
.rptiles span{font-size:.85rem;opacity:.75}
.rptw{overflow-x:auto;margin:8px 0 22px}
.rpt{width:100%;border-collapse:collapse;font-size:.92rem}
.rpt th,.rpt td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line,#ddd);vertical-align:top}
.rpt th{font-size:.8rem;text-transform:uppercase;letter-spacing:.04em;opacity:.7}
.rplist{list-style:none;padding:0}.rplist li{padding:12px 0;border-bottom:1px solid var(--line,#ddd)}
.rplist .mt{display:block}
</style>
"""


def build(cards_by_key, sets_by_id, write, root):
    """Write every report page; returns (pages changed, published URLs for the sitemap)."""
    import os
    import shutil
    reps = load()
    changed, keep = 0, set()
    for r in reps:
        keep.add(r['month'])
        changed += write(os.path.join(root, 'reports', r['month'], 'index.html'), report_page(r, cards_by_key, sets_by_id))
    pub = [r for r in reps if r.get('status') == 'published']
    base = os.path.join(root, 'reports')
    idx = os.path.join(base, 'index.html')
    if pub:
        changed += write(idx, index_page(pub))
    elif os.path.exists(idx):
        os.remove(idx)
    import market_week as MW   # /reports/weekly/<Monday>/ weekly reports (David, Dec 7 2026), never in the sitemap
    MW.setup(B)
    changed += MW.build(cards_by_key, sets_by_id, write, root, STYLE)
    keep.add('weekly')
    for name in sorted(os.listdir(base)) if os.path.isdir(base) else []:
        if os.path.isdir(os.path.join(base, name)) and name not in keep:
            shutil.rmtree(os.path.join(base, name))
    urls = ([f'{B.SITE}/reports/'] + [f'{B.SITE}/reports/{r["month"]}/' for r in pub]) if pub else []
    return changed, urls


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not args or not re.fullmatch(r'\d{4}-\d{2}', args[0]):
        sys.exit('usage: python pipeline/reports.py YYYY-MM [--publish]')
    sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
    publish(args[0]) if '--publish' in sys.argv else snapshot(args[0])
