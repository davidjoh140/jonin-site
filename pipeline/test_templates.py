"""SEO phase 3 template helpers: section headers, description fitting, set symbol sizes, shared sales wording."""
import build_pages as B


def test_sec_head_keeps_counts_out_of_the_heading():
    h = B.sec_head('Key cards', '12 cards')
    assert '<h2>Key cards</h2>' in h and '<span class="shs">12 cards</span>' in h
    assert B.sec_head('More characters') == '<div class="sh"><h2>More characters</h2></div>'


def test_desc_fit_keeps_the_lead_and_drops_what_does_not_fit():
    lead = 'x' * 150
    assert B.desc_fit([lead, 'Short one.']) == lead               # 150 + 1 + 10 > 160
    assert B.desc_fit(['Lead.', 'Two.', 'Three.']) == 'Lead. Two. Three.'
    assert B.desc_fit(['y' * 200, 'More.']) == 'y' * 200          # the lead is never cut


def test_set_symbols_get_their_real_size():
    out = B.sym_img({'symbol': 'https://jonin.cards/symbols/1.png'})
    assert 'width="512" height="512"' in out
    assert 'width=' not in B.sym_img({'symbol': 'https://example.com/nope.png'})


def test_sales_rule_does_not_claim_every_sale_is_hand_checked():
    # Card Ladder imports go in approved without a hand check (David, Dec 1).
    assert 'by hand' not in B.SALES_RULE and 'Asking prices never' in B.SALES_RULE


def test_thin_card_pages_are_noindex_until_they_have_a_sale_or_card_text(monkeypatch):
    monkeypatch.setattr(B, 'card_sales', lambda c: [])
    assert not B.card_indexable({'s': '1', 'n': 'N-001'})                          # scan only
    assert not B.card_indexable({'s': '1', 'n': 'N-001', 'tx': ['', '', '', '']})  # empty text row
    assert B.card_indexable({'s': '1', 'n': 'N-001', 'tx': ['', '', 'Effect: draw 1.', '']})
    assert B.card_indexable({'s': '1', 'n': 'N-001', 'pb': 0})
    assert B.card_indexable({'s': '1', 'n': 'N-001', 'pr': [12.5]})
    monkeypatch.setattr(B, 'card_sales', lambda c: [{'price': 10}])
    assert B.card_indexable({'s': '1', 'n': 'N-001'})
