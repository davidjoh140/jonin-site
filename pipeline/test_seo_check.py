"""seo_check.py must pass the real site and catch each kind of problem on a small broken one."""
import json
import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CHECK = str(HERE / 'seo_check.py')


def run(root=None, targets=None):
    env = dict(os.environ)
    if root:
        env['SEO_ROOT'] = str(root)
    if targets:
        env['SEO_TARGETS'] = str(targets)
    r = subprocess.run([sys.executable, CHECK], capture_output=True, text=True, env=env)
    return r.returncode, r.stdout


def page(title, canon, extra=''):
    c = f'<link rel="canonical" href="{canon}">' if canon else ''
    return (f'<!DOCTYPE html><html><head><title>{title}</title><meta name="description" content="d {title}">{c}{extra}</head>'
            f'<body><main>x</main></body></html>')


def test_real_site_passes():
    code, out = run()
    assert code == 0, out


def test_broken_site_is_caught(tmp_path):
    p = tmp_path
    (p / 'cards.json').write_text(json.dumps({'sets': [{'id': '1'}], 'cards': [{'s': '1', 'n': 'N-1'}, {'s': '1', 'n': 'n-1'}]}))
    (p / 'index.html').write_text(page('Home', 'https://jonin.cards/'))
    (p / 'a').mkdir()
    (p / 'a' / 'index.html').write_text(page('Same', 'https://jonin.cards/'))                      # wrong canonical
    (p / 'b').mkdir()
    (p / 'b' / 'index.html').write_text(page('Same', 'https://jonin.cards/b/',                     # duplicate title
                                             '<script type="application/ld+json">{"@type":"Product","offers":{"@type":"Offer","price":5}}</script>')
                                        .replace('<main>x', '<main><img src="https://img.jonin.cards/site/x.webp" alt=""><a href="/nope/">x</a>'))
    (p / 'c').mkdir()
    (p / 'c' / 'index.html').write_text(page('C', 'https://jonin.cards/c/', '<meta name="robots" content="noindex">'))
    (p / '_redirects').write_text('/x /y 301\n/y /c/ 301\n')
    (p / 'sitemap.xml').write_text('<urlset><url><loc>https://jonin.cards/</loc></url><url><loc>https://jonin.cards/c/</loc></url>'
                                   '<url><loc>https://jonin.cards/gone/</loc></url></urlset>')
    code, out = run(p)
    assert code == 1
    for want in ('used by two cards', 'canonical points to', 'duplicate title', 'offer or price', 'empty or number-only alt',
                 'link to missing page /nope/', 'noindex page has a canonical', 'is a chain', 'sitemap: https://jonin.cards/c/ is noindex',
                 'gone/ has no page'):
        assert want in out, (want, out)


def test_heading_and_length_warnings(tmp_path):
    """SEO plan 1.4: grouped warnings (never errors) for H1 problems and long titles / descriptions."""
    p = tmp_path
    (p / 'cards.json').write_text(json.dumps({'sets': [{'id': '1'}], 'cards': [{'s': '1', 'n': 'N-1'}]}))
    sm = ('<?xml version="1.0"?><urlset>' + ''.join(f'<url><loc>https://jonin.cards/{x}</loc></url>' for x in ('', 'a/', 'b/', 'c/'))
          + '</urlset>')
    (p / 'sitemap.xml').write_text(sm)
    (p / 'index.html').write_text(page('Home', 'https://jonin.cards/').replace('<main>x', '<main><h1>Home</h1>'))
    for d, body in (('a', '<h1>One</h1><h1>Two</h1>'), ('b', '<h4>Menu</h4><h1>Late</h1>'),
                    ('c', '<h1>Fine</h1><script>x="<h1>not on the page</h1>"</script>')):
        (p / d).mkdir()
        title = 'T ' + d + ('x' * 80 if d == 'c' else '')
        (p / d / 'index.html').write_text(page(title, f'https://jonin.cards/{d}/').replace('<main>x', f'<main>{body}'))
    code, out = run(p)
    assert code == 0, out
    assert '1 pages with 2 <h1> tags (need exactly 1) (/a/)' in out
    assert '1 pages with a heading before the <h1> (/b/)' in out
    assert '1 titles over 70 characters (/c/)' in out
    assert '/c/' not in out.split('heading before')[1].split('\n')[0]   # an <h1> inside a script doesn't count


def test_keyword_owner_clash_is_caught(tmp_path):
    """seo_targets.json: a second page using an owned phrase in its title or h1 fails; the owner and allowed pages don't."""
    p = tmp_path
    (p / 'cards.json').write_text(json.dumps({'sets': [], 'cards': []}))
    h1 = lambda s: f'<h1>{s}</h1>'
    pages = {'': ('Home', ''), 'rarest': ('Rarest Naruto Cards', ''), 'alt': ('Alt Art /20', h1('The 20 rarest cards')),
             'ok': ('Rare things', h1('Rarities explained'))}
    locs = ''
    for d, (title, body) in pages.items():
        (p / d).mkdir(exist_ok=True)
        url = f'https://jonin.cards/{d + "/" if d else ""}'
        (p / d / 'index.html').write_text(page(title, url).replace('<main>x', f'<main>{body or h1(title)}'))
        locs += f'<url><loc>{url}</loc></url>'
    (p / 'sitemap.xml').write_text(f'<urlset>{locs}</urlset>')
    tg = p / 'targets.json'
    tg.write_text(json.dumps({'targets': [{'search': 'rarest', 'phrase': r'\brarest\b', 'owner': '/rarest/', 'min_links': 1}]}))
    code, out = run(p, tg)
    assert code == 1, out
    assert 'compete with /rarest/' in out and '/alt/ (h1)' in out and '/ok/' not in out.split('compete')[1]
    assert 'only 0 pages link to /rarest/' in out


def test_shared_notes_and_ranks_do_not_move_page_dates():
    """Dec 18 2026: a one-word change to the sell note re-dated all 4,330 card pages in the sitemap."""
    import build_pages as B
    page = ('<title>T</title><meta name="description" content="D"><main><h1>Gaara</h1><p class="price">$5</p>'
            '<p class=ab-rk><a href="/most-popular/"><b>#4 </b> most popular card overall</a></p>'
            '<div class="ab-sell"><div><p class="ab-sh">Have this slab?</p></div><a class="cp-btn" href="/sell/">Get an offer</a></div>'
            '<div class="ab-foot"><div class="ab-links"><div><h4>More cards</h4><a href="/character/gaara/">All 43 Gaara cards</a></div>'
            '<div><h4>Guides</h4><a href="/x/">Guide</a></div></div><p>Facts.</p></div></main>')
    same = page.replace('slab?', 'card?').replace('43', '44').replace('#4 ', '#5 ')
    assert B.content_fingerprint(page) == B.content_fingerprint(same)
    assert B.content_fingerprint(page) != B.content_fingerprint(page.replace('$5', '$6'))
    assert 'Facts.' in B.content_fingerprint(page)      # the skip stops at the links, the card's facts still count
