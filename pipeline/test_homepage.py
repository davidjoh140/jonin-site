"""Homepage checks (2026-12-01 search refresh): search comes before secondary content, one H1, the Explore directory
and the search index only point at real pages, and the header numbers come from cards.json."""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_pages as B  # noqa: E402

PUB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')


def home():
    return open(os.path.join(PUB, 'index.html'), encoding='utf-8').read()


def test_one_h1_and_canonical():
    s = home()
    assert len(re.findall(r'<h1[\s>]', s.split('<section id="v-sets"')[0])) == 1
    assert '<link rel="canonical" href="https://jonin.cards/">' in s
    assert re.search(r'<title>[^<]+</title>', s)


def test_search_comes_before_secondary_content():
    s = home()
    q = s.index('id="q"')
    # (#ctaband stays early in the DOM so its inline script can find it; CSS order puts it after the filters.)
    for marker in ('<!--strip-home-->', '<!--setlinks-->'):
        assert s.index(marker) > q, marker
    assert s.index('id="grid"') < s.index('<!--strip-home-->'), 'listings strip must sit below the card grid'


def test_search_box_is_an_accessible_combobox():
    s = home()
    inp = re.search(r'<input id="q"[^>]*>', s).group(0)
    for attr in ('role="combobox"', 'aria-controls="qsug"', 'aria-expanded="false"', 'aria-label='):
        assert attr in inp, attr
    assert 'id="qsug"' in s and 'role="listbox"' in s


def test_markers_present():
    s = home()
    for m in ('homestats', 'setlinks', 'strip-home'):
        assert f'<!--{m}-->' in s and f'<!--/{m}-->' in s, m


SETS = [{'id': '1', 'name': 'The Path to Hokage', 'code': 'PTH', 'kind': 'Main', 'count': 2, 'rel': 'Apr 28, 2006'},
        {'id': 'TP1', 'name': 'Tournament Pack 1', 'code': 'TP1', 'kind': 'Tournament pack', 'count': 1, 'rel': '2009'},
        {'id': 'P', 'name': 'Promos', 'code': 'PR', 'kind': 'Promo', 'count': 1, 'rel': '2006–2013'}]
CARDS = [{'s': '1', 'n': 'N-001', 'name': 'Naruto Uzumaki'}, {'s': '1', 'n': 'N-002', 'name': 'Sasuke Uchiha'},
         {'s': 'TP1', 'n': 'N-US-1', 'name': 'Itachi Uchiha'}, {'s': 'P', 'n': 'PR001', 'name': 'Kakashi Hatake'}]
CHARS = [{'slug': 'naruto', 'label': 'Naruto', 'names': ['Naruto Uzumaki'], 'extra': []},
         {'slug': 'madara', 'label': 'Madara', 'names': ['Madara Uchiha'], 'extra': []}]
ARTS = [{'slug': 'live-guide', 'title': 'Live guide', 'draft': False}, {'slug': 'draft-guide', 'title': 'Draft', 'draft': True}]


def test_home_stats_counts_from_data():
    h = B.home_stats(SETS, CARDS)
    assert '4 cards' in h and '1 main sets' in h and '2006–2013' in h
    assert h.startswith('<!--homestats-->') and h.endswith('<!--/homestats-->')


def test_explore_directory_links_every_set_and_skips_drafts():
    html = B.set_links(SETS, CHARS[:1], [], ARTS, [], ['2006'], [], False)
    for s in SETS:
        assert f'href="/set/{B.set_slug(s)}/"' in html
    assert 'href="/character/naruto/"' in html and 'href="/sets/"' in html and 'href="/year/2006/"' in html
    assert '/articles/live-guide/' in html and 'draft-guide' not in html
    assert '/most-valuable/' not in html and '/most-popular/' not in html   # no links to rankings that don't exist
    assert 'Explore the Naruto CCG database' in html


def test_search_index_shape():
    idx = B.search_index(SETS, CHARS, {'naruto': CARDS[:1], 'madara': []}, [CHARS[0]], ['https://jonin.cards/character/naruto/most-popular/'],
                         [{'slug': 'pth-box', 'name': 'The Path to Hokage booster box', 'set': '1'}], ARTS, [], ['2006'])
    assert idx['v'] == 1
    assert [c[0] for c in idx['chars']] == ['naruto']            # characters with no cards are left out
    assert idx['chars'][0][3:] == [1, 1, 1]                        # cards, most valuable, most popular
    assert idx['sets'][0][:4] == ['1', '1', 'The Path to Hokage', 'PTH']
    urls = [p[0] for p in idx['pages']]
    assert '/articles/live-guide/' in urls and '/articles/draft-guide/' not in urls
    assert '/most-popular/' not in urls                            # only the character list exists in this data


def test_built_search_index_points_at_real_pages():
    """After a build, every destination in search-index.json is a page that exists (no links to empty pages)."""
    p = os.path.join(PUB, 'search-index.json')
    if not os.path.exists(p):
        return
    idx = json.load(open(p, encoding='utf-8'))
    exists = lambda u: os.path.isfile(os.path.join(PUB, u.strip('/'), 'index.html'))
    for u, _t, _k in idx['pages']:
        assert exists(u), u
    for sl, _l, _n, cards, mv, pop in idx['chars']:
        assert exists(f'/character/{sl}/') and cards > 0, sl
        assert not mv or exists(f'/character/{sl}/most-valuable/'), sl
        assert not pop or exists(f'/character/{sl}/most-popular/'), sl
    for s in idx['sets']:
        assert exists(f'/set/{s[1]}/'), s
    for sl, _n, _s in idx['sealed']:
        assert exists(f'/sealed/{sl}/'), sl
