"""Pack checklist (/sealed/checklist/) and set binder (Dec 21 2026): what counts as a spot, and that both stay wired in."""
import json
import os
import re

import build_pages as B
import sealed_pages as SP

SETS = {'1': {'id': '1', 'name': 'The Path to Hokage', 'kind': 'Main', 'sort': 0},
        '22': {'id': '22', 'name': 'Weapons of War', 'kind': 'Main', 'sort': 23},
        '25': {'id': '25', 'name': "Kage's Summit", 'kind': 'Main', 'sort': 28},
        'P': {'id': 'P', 'name': 'Promos', 'kind': 'Promo', 'sort': 40}}


def prod(pid, kind, sid, art=''):
    return {'id': pid, 'kind': kind, 'set': sid, 'set_name': SETS[sid]['name'], 'art': art, 'name': pid, 'img': 'https://img.jonin.cards/x.webp'}


def test_every_main_set_has_a_booster_spot_and_gaps_ask_for_a_photo():
    items = SP.checklist_items([prod('1-a', 'booster_pack', '1', 'Gold'), prod('1-b', 'booster_box', '1')], SETS)
    boost = [x for x in items if x['kind'] == 'booster_pack']
    assert [x['id'] for x in boost] == ['1-a', '22-booster-pack', '25-booster-pack']
    assert [x['need'] for x in boost] == [False, True, True]
    assert [x['id'] for x in items if x['kind'] == 'blister_pack'] == ['22-blister-pack']


def test_gap_goes_away_once_an_art_is_public():
    items = SP.checklist_items([prod('22-x', 'booster_pack', '22', 'Naruto')], SETS)
    assert '22-booster-pack' not in [x['id'] for x in items]


def test_tiles_and_packs_json_agree():
    ps = SP.load()
    sets = {s['id']: s for s in json.load(open(os.path.join(B.ROOT, 'cards.json'), encoding='utf-8'))['sets']}
    packs = json.loads(SP.checklist_json(ps, sets))
    page = ''.join(SP.ck_tile(x) for x in SP.checklist_items(ps, sets))
    ids = re.findall(r'class="ck-i" data-id="([^"]+)"', page)
    assert ids == packs['booster_pack'] + packs['blister_pack'] and len(ids) == len(set(ids))


def test_binder_is_wired_into_the_homepage():
    home = open(os.path.join(B.ROOT, 'index.html'), encoding='utf-8').read()
    js = open(os.path.join(B.ROOT, 'home.js'), encoding='utf-8').read()
    assert re.search(r'<script src="/binder\.js\?v=[0-9a-f]+" data-css="/checklist\.css\?v=[0-9a-f]+" defer>', home)
    for need in ('JoninBinder.popped()', 'data-binder=', 'setHave:', 'mergeGuestSealed()'):
        assert need in js
