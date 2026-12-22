"""About this card (about_card.py, Dec 22 2026): what leads, and when."""
import about_card as A
import build_pages as B
import export_cards as X

S = {'id': '1', 'name': 'The Path to Hokage', 'kind': 'Main', 'rel': 'Apr 28, 2006'}
CARD = {'s': '1', 'n': 'N-999', 'name': 'Test Ninja', 'r': 'Common', 't': 'Ninja', 'v': ['Normal', 'Diamond foil', 'Wavy foil'],
        'ed': ['1st Edition', 'Unlimited'], 'img': 'https://img.jonin.cards/x.webp'}


def setup_function(_):
    A.setup(B)
    A._ART, A._HEAD = {}, {}


def rec(**v):
    A._REC = {'1:N-999': {'n': len(v), 'v': {k.replace('_', ' '): x for k, x in v.items()}}}


def test_record_sale_leads_from_100_up():
    rec(Diamond_foil=[250, 'Unlimited', 'PSA 9', '2026-12-01'], Normal=[5, 'Unlimited', 'Raw', '2026-12-02'])
    h, pr = A.hero(CARD, S, None, None)
    assert pr == 'Diamond foil' and '<b>$250</b>' in h and 'Diamond foil, Unlimited, PSA 9' in h
    assert 'Non-foil shown' in h        # no diamond photo yet: says which one the picture is


def test_under_100_the_headline_leads():
    rec(Normal=[99.99, 'Unlimited', 'Raw', '2026-12-02'])
    h, pr = A.hero(CARD, S, None, None)
    assert 'ab-num' not in h and 'Only sale so far: $99.99' in h and pr == 'Normal'
    assert 'A common from The Path to Hokage that comes three ways' in h


def test_no_sales_says_nothing_about_price():
    A._REC = {}
    h, _ = A.hero(CARD, S, None, None)
    assert '$' not in h


def test_edition_note_follows_the_set():
    assert 'bottom edge' in A.edition_note(CARD, S)
    late = {**CARD, 'ed': ['1st Edition'], 'v': ['Normal', 'Flat foil']}
    assert 'uncommon' in A.edition_note(late, {**S, 'id': '15'}) and 'top left' in A.edition_note(late, {**S, 'id': '15'})
    assert A.edition_note({**CARD, 'r': 'Alt Art /20'}, S) == ''


def test_card_records_keeps_the_top_sale_per_printing():
    x = {'card_id': '1:N-999', 'status': 'approved', 'edition': 'Unlimited', 'grader': 'Raw', 'grade': '', 'sold_at': '2026-12-02'}
    out = X.card_records([{**x, 'id': 1, 'price': 5, 'printing': 'Normal'}, {**x, 'id': 2, 'price': 9, 'printing': 'Normal'},
                          {**x, 'id': 3, 'price': 7, 'printing': '?'}, {**x, 'id': 4, 'price': 7, 'printing': 'Wavy foil', 'status': 'pending'}])
    assert out == {'1:N-999': {'n': 2, 'v': {'Normal': [9, 'Unlimited', 'Raw', '2026-12-02']}}}


def test_a_printing_with_no_photo_shows_the_main_scan_and_says_so():
    A._REC = {}
    h = A.versions(CARD, S, 'Normal')
    assert h.count('<em>Non-foil shown</em>') == 2 and h.count(CARD['img']) == 2 and 'class=np' not in h
    assert 'class=np' in A.versions({**CARD, 'img': ''}, S, 'Normal')      # no scan at all: words only
