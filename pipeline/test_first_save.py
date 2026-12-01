"""First save survives sign-up (growth week 1, 2026-12-01). Static checks that keep the fix in place; the full browser
journey (card page -> sign up -> card saved -> back on the card) is pipeline/e2e_first_save.py, run by hand."""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import weekly_report  # noqa: E402

PUB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')


def read(f):
    return open(os.path.join(PUB, f), encoding='utf-8').read()


def test_oauth_from_card_panel_leaves_the_frame():
    s = read('home.js')
    block = s[s.index("closest('[data-oauth]')"):][:900]
    assert 'skipBrowserRedirect:framed' in block, 'OAuth inside the card-page frame must not load the provider in the frame'
    assert 'window.top.location.href=r.data.url' in block
    assert 'nextSet()' in block


def test_email_signup_carries_marked_cards_and_return_page():
    s = read('home.js')
    m = re.search(r"sb\.auth\.signUp\(\{email,password:pw,options:\{data:\{([^}]*)\}", s)
    assert m and 'jonin_pending:pendingPayload()' in m.group(1)
    assert 'PEND_MAX_ITEMS=150' in s, 'metadata payload must stay capped'


def test_return_path_is_same_site_only():
    s = read('home.js')
    m = re.search(r"const safePath=p=>([^;]*);", s)
    assert m and r"/^\/(?!\/)" in m.group(1), 'only same-site paths may be followed (no //evil.com)'
    assert '/^\\/welcome/' in m.group(1)


def test_theme_reads_utm_but_umami_still_drops_query():
    s = read('theme.js')
    assert "q.get('utm_'+k)" in s
    assert "data-exclude-search','true'" in s


def test_scorecard_lines_show_counts_and_rates():
    rows = [{'week_start': '2026-11-30', 'registrations': 4, 'regs_by_source': {'reddit': 3, '(unknown)': 1},
             'activated_7d': 1, 'activation_complete': False, 'activated_in_week': 2, 'returned_next_week': 1,
             'return_complete': True, 'weekly_active': 5, 'actions': 9, 'approx_rows': 0}]
    out = '\n'.join(weekly_report.scorecard_lines(rows))
    assert '1/4 (25%) open' in out and '1/2 (50%)' in out and 'reddit 3' in out
    assert weekly_report.scorecard_lines([])[0].startswith('Week of')
