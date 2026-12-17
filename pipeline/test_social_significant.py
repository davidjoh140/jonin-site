"""Significant-sale picks for social posts (David, Dec 17 2026): $5k+, new record (card + grade), or the week's top 2."""
import social_week as S


def mk(i, c, p, d, g='10'):
    return dict(id=i, card_id=c, price=p, sold_at=d, grader='PSA', grade=g, printing='', edition='')


def test_significant_sales():
    alls = [mk(1, 'a', 900, '2026-11-01'), mk(2, 'a', 1000, '2026-12-10'), mk(3, 'b', 6000, '2026-12-09'),
            mk(4, 'c', 3000, '2026-12-11'), mk(5, 'd', 2000, '2026-12-12'), mk(6, 'e', 100, '2026-12-12'),
            mk(7, 'e', 50, '2026-10-01'), mk(8, 'c', 2500, '2026-12-12')]
    wk = sorted([x for x in alls if x['sold_at'] >= '2026-12-08'], key=lambda x: -x['price'])
    got = [(x['card_id'], x['_why']) for x in S.significant_sales(wk, alls)]
    # b is $5k+ and also a top-2 sale; a beat its own PSA 10 record; c is the 2nd biggest; tiny e record is ignored; one per card
    assert got == [('b', '$5k+'), ('a', 'record'), ('c', 'top sale')]
