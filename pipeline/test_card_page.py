"""Card page redesign (.cp5, Dec 22 2026): what the built page carries before card-shop.js runs."""
import json, os, re
from html import unescape

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')
import build_pages as B


def page(monkeypatch, sales, **kw):
    s = {'id': '1', 'name': 'The Path to Hokage', 'kind': 'Main', 'rel': 'Apr 28, 2006'}
    c = {'s': '1', 'n': 'N-999', 'name': 'Test Ninja', 'r': 'Common', 't': 'Ninja', 'v': ['Normal', 'Diamond foil'], 'ed': ['1st Edition', 'Unlimited'], **kw}
    monkeypatch.setattr(B, 'card_sales', lambda c: sales)
    monkeypatch.setattr(B, 'ed_grade_ranges', lambda c: {'Unlimited': {'Raw': [20, 40, 3]}} if sales else {})
    return B.sales_section(c) + B.shop_section(c)


SALE = [28.0, 'Unlimited · Diamond foil · Raw', '2026-12-18', 'https://www.ebay.com/itm/257893895218', 'eBay']


def test_sales_are_in_the_page_with_affiliate_links(monkeypatch):
    h = page(monkeypatch, [SALE] * 5)
    assert h.count('class="cp-srow"') == 5
    assert 'Last 5 sales' in h and 'Diamond foil' in h and '$28' in h
    for a in re.findall(r'<a class="cp-srow"[^>]*>', h):
        assert 'campid=5339262225' in a and 'sponsored' in a


def test_version_data_for_the_script(monkeypatch):
    h = page(monkeypatch, [SALE])
    assert json.loads(unescape(re.search(r'data-prints="([^"]*)"', h).group(1))) == [['Normal', 'Non-foil'], ['Diamond foil', 'Diamond foil']]
    assert json.loads(unescape(re.search(r'data-eds="([^"]*)"', h).group(1))) == ['1st Edition', 'Unlimited']


def test_no_sales_and_disclosure(monkeypatch):
    h = page(monkeypatch, [])
    assert 'No recorded sales yet' in h and 'cp-srow' not in h
    assert 'As an eBay Partner' in h and 'id="buy"' in h
