import json

import reports as R


def test_snapshot_counts_and_freezes(tmp_path, monkeypatch):
    rows = {'2026-11': [
        {'id': 1, 'card_id': '1:N-001', 'price': '100', 'sold_at': '2026-11-02', 'status': 'approved', 'printing': 'Normal', 'edition': 'Unlimited', 'grader': 'PSA', 'grade': '10', 'external_id': 'ebay:1'},
        {'id': 2, 'card_id': '1:N-001', 'price': '100', 'sold_at': '2026-11-02', 'status': 'approved', 'printing': 'Normal', 'edition': 'Unlimited', 'grader': 'PSA', 'grade': '10', 'external_id': 'ebay:v1|1|0'},
        {'id': 3, 'card_id': '2:N-050', 'price': '20', 'sold_at': '2026-11-05', 'status': 'approved', 'printing': 'Normal', 'edition': 'Unlimited', 'grader': None, 'external_id': 'ebay:3'},
        {'id': 4, 'card_id': '2:N-050', 'price': '30', 'sold_at': '2026-11-06', 'status': 'pending', 'printing': 'Normal', 'edition': 'Unlimited'},
        {'id': 5, 'card_id': '2:N-051', 'price': '30', 'sold_at': '2026-11-06', 'status': 'approved', 'printing': '?', 'edition': 'Unlimited'},
    ], '2026-10': []}
    monkeypatch.setattr(R, 'DIR', tmp_path)
    monkeypatch.setattr(R, 'fetch', lambda m: rows[m])
    R.snapshot('2026-11')
    s = json.loads((tmp_path / '2026-11.json').read_text())
    assert s['status'] == 'draft' and s['pending'] == 1
    assert s['totals'] == {'sales': 2, 'dollars': 120.0, 'graded': 1, 'raw': 1, 'cards': 2}   # dup eBay item counted once
    assert s['top'][0]['price'] == 100 and s['top_raw'][0]['card'] == '2:N-050'
    R.publish('2026-11')
    assert json.loads((tmp_path / '2026-11.json').read_text())['status'] == 'published'


def test_month_math():
    assert R.prev_month('2026-01') == '2025-12'
    assert R.month_name('2026-11') == 'November 2026'
