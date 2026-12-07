"""Week 1 "trust stops" (2026-12-01 comprehensive analysis, David approved Dec 1): asking prices and duplicate eBay rows
stay out of public prices, one-sale values read "last sold", one count of cards with a recorded sale, sort labels match
what tiles show, and listing rows carry shipping and seller feedback."""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_pages as B          # noqa: E402
import export_cards as X         # noqa: E402
import collect_sales as CS       # noqa: E402
import prices                    # noqa: E402


def sale(i, price, ext=None, basis='final', ed='Unlimited', pr='Normal', gr='Raw', grade='', d='2026-11-14', card='1:N-001'):
    return {'id': i, 'card_id': card, 'price': price, 'sold_at': d + 'T00:00:00Z', 'status': 'approved', 'printing': pr,
            'edition': ed, 'grader': gr, 'grade': grade, 'price_basis': basis, 'external_id': ext}


# ---------------------------------------------------------------- 1. listed-basis + duplicates stay out
def test_listed_basis_never_reaches_public_prices():
    rows = [sale(1, 10), sale(2, 99999, basis='listed'), sale(3, 50000, basis='unconfirmed'), sale(4, 40000, basis='last_seen_bid')]
    counted = X.dedupe_sales([s for s in rows if prices.counts_as_sale_price(s)])
    assert [s['id'] for s in counted] == [1]
    pr = X.price_range(counted)
    assert pr[0] == [10, 10]
    assert X.top_sales(counted)['1:N-001'][1] == 1          # band of $10, not $99,999


def test_one_ebay_item_counts_once_in_the_export():
    rows = [sale(5, 20, 'ebay:v1|123|0'), sale(9, 20, 'ebay:123'), sale(7, 30, 'ebay:v1|456|0'), sale(8, 25)]
    kept = X.dedupe_sales(rows)
    assert sorted(s['id'] for s in kept) == [5, 7, 8]          # oldest row wins, like public.sales_for_prices
    assert X.range_basis(kept, 'raw', ('Normal', 'Unlimited'))[0] == 3


# ---------------------------------------------------------------- 3. one count definition
def test_price_stats_is_cards_with_a_known_version_sale():
    rows = [sale(1, 10), sale(2, 12), sale(3, 5, card='2:N-100'), sale(4, 7, ed='?', card='3:N-200'),
            sale(5, 7, pr='?', card='4:N-300')]
    assert X.price_stats(rows) == {'sales': 3, 'cards': 2}


def test_cards_json_carries_stats_matching_the_cards_it_prices():
    sets = [{'id': '1', 'name': 'Path to Hokage', 'kind': 'Main', 'sort': 1}]
    cards = [{'id': '1:N-001', 'set_id': '1', 'number': 'N-001', 'name': 'Naruto', 'sort': 1},
             {'id': '1:N-002', 'set_id': '1', 'number': 'N-002', 'name': 'Sasuke', 'sort': 2}]
    rows = [sale(1, 10), sale(2, 30, card='1:N-002'), sale(3, 30, ed='?', card='1:N-002')]
    ranges = [{'card_id': '1:N-001', 'printing': 'Normal', 'edition': 'Unlimited', 'grader': 'Raw', 'grade': '', 'low': 10, 'high': 10,
               'sales_count': 1, 'last_sold_at': '2026-11-14'},
              {'card_id': '1:N-002', 'printing': 'Normal', 'edition': 'Unlimited', 'grader': 'Raw', 'grade': '', 'low': 30, 'high': 30,
               'sales_count': 1, 'last_sold_at': '2026-11-14'}]
    out = X.build(sets, cards, ranges=ranges, sales=rows)
    assert out['stats'] == {'sales': 2, 'cards': 2}
    assert out['stats']['cards'] == sum(1 for c in out['cards'] if c.get('pb') is not None)


# ---------------------------------------------------------------- 2. one sale reads "last sold"
ONE = {'s': '1', 'n': 'N-001', 'name': 'Naruto', 'pr': [12, 12], 'prn': 1, 'prd': '2026-11-14', 'prv': 'Normal · Unlimited',
       'ed': ['Unlimited'], 'v': ['Normal'], 'r': 'Common', 't': 'Ninja', 'pb': 1}
FEW = dict(ONE, pr=[1000, 2300], prn=2)
MANY = dict(ONE, pr=[40, 90], prn=9)


def test_one_sale_is_never_a_range_or_typical_value():
    assert B.one_sale(ONE) and not B.one_sale(FEW)
    assert B.range_text(ONE) == 'last sold about $12'
    assert B.basis_text(ONE) == 'only 1 recorded sale'
    assert B.tile_price(ONE) == 'Last sold ~$12'
    html = B.ed_value(ONE, 'Unlimited')
    assert 'Last sold' in html and 'only 1 sale' in html and 'Typical value' not in html and 'Nov 14, 2026' in html


def test_two_or_three_sales_say_limited_data():
    assert B.basis_text(FEW).startswith('from 2 sales') and 'limited data' in B.basis_text(FEW)
    assert 'limited data' not in B.basis_text(MANY)
    assert B.tile_price(FEW) == '$1,000–$2,300'


# ---------------------------------------------------------------- 5. sort credibility: ranked field is visible
def test_top_sale_caption_names_what_was_ranked():
    B.BANDS = ['Under $10', '$10–50', '$50–200', '$200+']
    c = dict(ONE, top=[1, 3, '1st Edition · Normal · PSA 10', '2026-11-30'])
    assert B.top_caption(c) == 'Top sale $200+ · PSA 10 · Nov 2026'
    c2 = dict(c, top=c['top'] + [2275, '', 'eBay', ''])        # most-valuable pages already reveal this exact price
    assert B.top_caption(c2).startswith('Top sale $2,275')
    assert B.top_caption(c2, 1, exact=False) == '#1 · Top sale $200+ · PSA 10 · Nov 2026'   # set highlights: bands only


def test_set_highlights_rank_by_top_sale_and_say_so():
    import sealed_pages as SP
    import sets_build as SB
    SP.setup(B)
    SB.setup(B, SP)
    B.BANDS = ['Under $10', '$10–50', '$50–200', '$200+']
    s = {'id': '1', 'name': 'Path to Hokage', 'kind': 'Main'}
    B.SETS_BY_ID['1'] = s
    cheap_typical = dict(ONE, n='N-001', top=[1, 3, 'Unlimited · Normal · PSA 10', '2026-11-30'])   # "about $12" raw, PSA 10 top sale
    pricey = dict(MANY, n='N-050', top=[2, 2, 'Unlimited · Normal · Raw', '2026-11-01'])
    out = SB.highlights_block(s, [pricey, cheap_typical], {}, {})
    assert out.index('N-001') < out.index('N-050')
    # Dec 7 redesign: rank tag on the card, #1 alone in the accent (r1), TOP SALE + price, grade chip; no typical raw price.
    assert '<a class="hlt r1"' in out and '<span class="hlrank">#2</span>' in out and out.count(' r1"') == 1
    assert '<span class="hlp">$200+</span>' in out and '<span class="hlg g10">PSA 10</span>Nov 2026' in out and 'Last sold ~$12' not in out
    exact = dict(cheap_typical, top=cheap_typical['top'] + [4500, '', 'eBay', ''])   # revealed by export (SET_PAGE_TOP)
    assert '<span class="hlp">$4,500</span>' in SB.highlights_block(s, [pricey, exact], {}, {})


def test_set_favorites_need_votes_and_enough_cards():
    import sealed_pages as SP
    import sets_build as SB
    SP.setup(B)
    SB.setup(B, SP)
    s = {'id': '1', 'name': 'Path to Hokage', 'kind': 'Main'}
    B.SETS_BY_ID['1'] = s
    top = dict(MANY, n='N-050', top=[1, 3, '1st Edition · Normal · PSA 10', '2026-11-01'])
    others = [dict(ONE, n=f'N-00{i}') for i in range(1, 5)]
    by_key = {c['s'] + ':' + c['n']: c for c in [top] + others}
    few = {'_all': {'cards': [['1:N-050', 20], ['1:N-001', 9], ['1:N-003', 4]]}}
    out = SB.highlights_block(s, [top] + others, few, by_key)
    assert 'Collector favorites' not in out                    # only 2 cards with 5+ votes: row left out
    more = {'_all': {'cards': few['_all']['cards'] + [['1:N-004', 6]]}}
    out = SB.highlights_block(s, [top] + others, more, by_key)
    assert 'Collector favorites' in out and '20<small>votes' in out and '9<small>votes' in out and '4<small>votes' not in out


def test_unpriced_set_tiles_say_so():
    s = {'id': '1', 'name': 'Path to Hokage', 'kind': 'Main'}
    c = {k: v for k, v in ONE.items() if k not in ('pr', 'prn', 'prd', 'pb')}
    assert 'No recorded sale yet' in B.set_tile(c, s)


# ---------------------------------------------------------------- 6. listing rows: shipping + seller
def test_shipping_and_seller_from_browse_summary():
    it = {'shippingOptions': [{'shippingCostType': 'FIXED', 'shippingCost': {'value': '4.50', 'currency': 'USD'}},
                              {'shippingCostType': 'FIXED', 'shippingCost': {'value': '1.25', 'currency': 'USD'}}],
          'seller': {'username': 'x', 'feedbackPercentage': '99.8', 'feedbackScore': 1234}}
    assert CS.shipping_of(it) == (1.25, 'FIXED')
    assert CS.seller_of(it) == (99.8, 1234)
    assert CS.shipping_of({}) == (None, None)                 # unknown stays unknown, never $0
    assert CS.seller_of({'seller': {'feedbackPercentage': ''}}) == (None, None)
    free = {'shippingOptions': [{'shippingCostType': 'FIXED', 'shippingCost': {'value': '0.00', 'currency': 'USD'}}]}
    assert CS.shipping_of(free) == (0.0, 'FIXED')


def test_listing_rows_skip_extras_without_the_columns():
    CS._EXTRAS_OK = False
    try:
        class M:
            def match(self, *a, **k):
                return None
        assert CS.to_listing({'title': 'x'}, M(), __import__('datetime').datetime(2026, 12, 1)) is None
    finally:
        CS._EXTRAS_OK = None
