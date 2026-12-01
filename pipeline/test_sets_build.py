"""Tests for the Sets section: printing counts, collection modes, the browser checklist, and set-coll.js's counting rules."""
import json, os, shutil, subprocess, sys

import pytest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_pages as B   # noqa: E402
import sealed_pages as SP  # noqa: E402
import sets_build as SB   # noqa: E402

SP.setup(B)
SB.setup(B, SP)
B.SB = SB
CARDS = json.load(open(os.path.join(HERE, '..', 'public', 'cards.json'), encoding='utf-8'))
BY_SET = {s['id']: [c for c in CARDS['cards'] if c['s'] == s['id']] for s in CARDS['sets']}


def legacy_prints(cards):
    """The master-set count set pages showed before the redesign (build_pages.set_prints, Nov 2026)."""
    def one(c):
        eds = [x for x in (c.get('ed') or []) if x]
        return sum((1 if p in {'Black & Gold foil'} and '1st Edition' in eds else max(1, len(eds))) for p in (c.get('v') or ['']))
    return sum(one(c) for c in cards)


def test_master_count_unchanged_for_every_set():
    for sid, cs in BY_SET.items():
        assert sum(len(SB.combos(c)) for c in cs) == legacy_prints(cs), sid


def test_path_to_hokage_numbers():
    t, show = SB.set_stats(next(s for s in CARDS['sets'] if s['id'] == '1'), BY_SET['1'])
    assert t['base'] == len(BY_SET['1'])
    assert t['master'] == legacy_prints(BY_SET['1'])
    # Starter-exclusive cards have one edition (David, Dec 1): their printings count toward master but not 1st/Unl.
    no_ed = sum(len(SB.combos(c)) for c in BY_SET['1'] if not any(e for e in (c.get('ed') or [])))
    assert t['first'] + t['unl'] + no_ed == t['master']
    assert 'master' in show and 'foil' in show


def test_combos_rules():
    c = {'v': ['Normal', 'Black & Gold foil'], 'ed': ['1st Edition', 'Unlimited']}
    assert ('Black & Gold foil', 'Unlimited') not in SB.combos(c)
    assert len(SB.combos(c)) == 3
    assert SB.combos({'v': [], 'ed': ['']}) == [('Normal', '')]
    assert SB.combos({'v': ['Promo'], 'ed': ['']}) == [('Promo', '')]


def test_modes_hidden_when_not_applicable():
    s = {'id': 'X', 'kind': 'Tin'}
    t, show = SB.set_stats(s, [{'n': '1', 'v': ['Normal'], 'ed': ['']}])
    assert show == ['base']        # master == base: not shown twice; no editions, no foils
    t, show = SB.set_stats(s, [])
    assert show == []


def test_checklist_matches_pages():
    cl = SB.checklist_json(CARDS['sets'], BY_SET, 1)
    for s in CARDS['sets']:
        rows = cl['sets'][s['id']]['c']
        assert len(rows) == len(BY_SET[s['id']])
        assert sum(len(r) - 1 for r in rows) == legacy_prints(BY_SET[s['id']])
    assert set(cl['alias']) == {'Full foil'}
    assert all(cl['p'][i] in SB.FOIL_PRINTINGS for i in cl['f'])


def test_art_uses_only_existing_images():
    for s in CARDS['sets']:
        src, what = SB.art_source(s, BY_SET[s['id']], SP.for_set(s['id']))
        if src:
            assert src.startswith('https://'), s['id']
            if what.startswith('card:'):
                assert any(c['n'] == what[5:] and c.get('img') == src for c in BY_SET[s['id']])
            else:
                assert any(src.split('?')[0].split('s-l')[0] in (p.get('img') or '') for p in SP.for_set(s['id']))


JS_TEST = r'''
global.window = {}; global.document = { getElementById: function () { return null; } };
global.localStorage = { length: 0, key: function () {}, getItem: function () { return null; } };
require(process.argv[2]);
var C = window.JoninColl, cl = JSON.parse(require('fs').readFileSync(process.argv[3], 'utf8'));
cl.pidx = {}; cl.p.forEach(function (p, i) { cl.pidx[p] = i; }); cl.eidx = {}; cl.e.forEach(function (x, i) { cl.eidx[x] = i; });
cl.foil = {}; cl.f.forEach(function (i) { cl.foil[i] = 1; });
var rows = JSON.parse(process.argv[4]);
var ix = C.index(cl, rows), out = {};
Object.keys(cl.sets).forEach(function (id) { var s = C.setStats(cl, ix, id, []); out[id] = { base: s.base, master: s.master, first: s.first, unl: s.unl, foil: s.foil, loose: s.loose, copies: s.copies, missBase: s.miss.base.length }; });
console.log(JSON.stringify(out));
'''


def run_js(tmp_path, rows):
    node = shutil.which('node')
    if not node:
        pytest.skip('node not installed')
    cl = SB.checklist_json(CARDS['sets'], BY_SET, 1)
    clf = tmp_path / 'cl.json'
    clf.write_text(json.dumps(cl))
    t = tmp_path / 't.js'
    t.write_text(JS_TEST)
    lib = os.path.join(HERE, '..', 'public', 'set-coll.js')
    r = subprocess.run([node, str(t), lib, str(clf), json.dumps(rows)], capture_output=True, text=True, check=True)
    return json.loads(r.stdout)


def row(c, p, ed, qty=1, kind='have'):
    return {'card_id': f"{c['s']}:{c['n']}", 'printing': p, 'edition': ed, 'kind': kind, 'qty': qty}


def test_js_counts(tmp_path):
    s1, s2 = BY_SET['1'], BY_SET['2']
    rows = []
    for c in s2:   # complete base set 2 (one printing each)
        rows.append(row(c, (c.get('v') or ['Normal'])[0], '1st Edition'))
    k = s1[0]
    rows += [row(k, 'Normal', '1st Edition', 5), row(k, 'Normal', 'Unlimited', 2),   # two printings, many copies
             row(k, 'Normal', ''),                                                    # no edition: base only
             row(k, 'Bogus foil', '1st Edition'),                                     # unknown printing
             row(s1[1], 'Normal', '1st Edition', 0),                                  # qty 0 never counts
             row(s1[2], 'Normal', '1st Edition', 1, 'want')]                          # wants never count
    flat = next(c for c in BY_SET['11'] if 'Flat foil' in (c.get('v') or []))
    rows.append(row(flat, 'Full foil', '1st Edition'))                                # old name for Flat foil
    o = run_js(tmp_path, rows)
    assert o['2']['base'] == {'own': len(s2), 'total': len(s2)} and o['2']['missBase'] == 0
    assert o['1']['base']['own'] == 1                                                 # copies don't inflate it
    assert o['1']['master']['own'] == 2 and o['1']['first']['own'] == 1 and o['1']['unl']['own'] == 1
    assert o['1']['loose'] == 1 and o['1']['copies'] == 9
    assert o['11']['base']['own'] == 1 and o['11']['foil']['own'] == 1
    for sid, x in o.items():
        for m in ('base', 'master', 'first', 'unl', 'foil'):
            assert 0 <= x[m]['own'] <= x[m]['total'], (sid, m)
        assert x['master']['total'] == legacy_prints(BY_SET[sid])


def test_js_full_master(tmp_path):
    rows = [row(c, p, ed, 3) for c in BY_SET['TP4'] for p, ed in SB.combos(c)]
    o = run_js(tmp_path, rows)
    x = o['TP4']
    assert x['master']['own'] == x['master']['total'] and x['base']['own'] == x['base']['total']
    assert o['1']['base']['own'] == 0
