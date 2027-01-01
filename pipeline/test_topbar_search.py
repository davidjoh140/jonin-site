"""Top bar search (Dec 26 2026): the small card file, the box on built pages, and what gets logged."""
import json
import os

import build_pages as B

PUB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public")


def test_search_cards_price_text():
    base = {'s': '1', 'n': 'N-001', 'name': 'X', 'src': 'R', 'th': 'https://img.jonin.cards/site/t/abc.webp'}
    d = {'sets': [{'id': '1', 'name': 'The Path to Hokage'}], 'cards': [
        {**base, 'pr': [1700, 2500], 'prn': 10}, {**base, 'pr': [40, 40], 'prn': 1}, {**base, 'pr': [40, 40], 'prn': 3},
        {**base, 'gh': [340, 340], 'ghg': 'PSA 9', 'ghn': 1}, base]}
    out = B.search_cards(d)
    assert [c[5] for c in out['cards']] == ['$1,700–$2,500', 'Last sold ~$40', 'about $40', 'PSA 9 · Last sold ~$340', '']
    assert out['cards'][0][4] == 'abc.webp' and out['cards'][0][6] == 2500
    assert out['cards'][3][6] == 0      # graded-only prices never rank as raw value


def test_every_card_is_in_the_file():
    d = json.load(open(os.path.join(PUB, 'cards.json'), encoding='utf-8'))
    assert len(B.search_cards(d)['cards']) == len(d['cards'])


def test_header_template_has_box_and_script():
    assert '{hsearch}' in B.HEAD and 'class="hsh"' in B.HEAD and '/search.js?v={hsv}' in B.FOOT
    assert '{' not in B.HEADER_SEARCH   # HEAD goes through str.format()


def test_homepage_keeps_its_own_box_only():
    s = open(os.path.join(PUB, 'index.html'), encoding='utf-8').read()
    assert 'id="hs"' not in s and 'id="q"' in s


def test_logged_search_sends_path_only():
    s = open(os.path.join(PUB, 'search.js'), encoding='utf-8').read()
    line = s[s.index("kind: 'search'"):][:120]
    assert 'page: location.pathname' in line and 'location.search' not in line and 'href' not in line
