"""Articles (collector's guide): front matter, live blocks, related articles, drafts and the built pages.
Run after build_pages.py (the last group reads public/)."""
import json, os, re, textwrap
import pytest

import build_pages as BP
import articles_build as AB

PUB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')


@pytest.fixture(scope='module', autouse=True)
def wired():
    AB.setup(BP)
    d = json.load(open(os.path.join(PUB, 'cards.json'), encoding='utf-8'))
    BP.SETS_BY_ID.clear()
    BP.SETS_BY_ID.update({s['id']: s for s in d['sets']})
    cards = {c['s'] + ':' + c['n']: c for c in d['cards']}
    return cards


def art(tmp_path, slug, head, body='Text.'):
    p = tmp_path / f'{slug}.md'
    p.write_text('---\n' + textwrap.dedent(head).strip() + '\n---\n' + body, encoding='utf-8')
    return AB.parse_article(str(p))


def test_front_matter_fields(tmp_path):
    a = art(tmp_path, 'x', '''
        title: X
        category: identification
        tags: Diamond foil, Wavy foil
        essential: 2
        sets: 9, main
        tools: sets, price-guide ;; Every promo | /set/p/
        ''', '## One\n\n### Two?\n\nAnswer.')
    assert a['category'] == 'identification' and a['tags'] == ['Diamond foil', 'Wavy foil'] and a['essential'] == 2
    assert a['tools'] == ['sets', 'price-guide', 'Every promo | /set/p/']
    assert a['headings'] == ['One', 'Two?'] and a['author'] == 'David'
    ids = AB.set_ids(a)
    assert ids[0] == '9' and '28' in ids and 'TP1' not in ids


def test_old_group_maps_and_unknown_category_falls_back(tmp_path):
    assert art(tmp_path, 'a', 'title: A\ngroup: Market values')['category'] == 'market'
    assert art(tmp_path, 'b', 'title: B\ncategory: nonsense')['category'] in AB.TAXONOMY


def test_related_prefers_relationships_and_skips_drafts_and_unrelated(tmp_path):
    a = art(tmp_path, 'a', 'title: A\ncategory: identification\ntags: Foil\nrelated: c')
    b = art(tmp_path, 'b', 'title: B\ncategory: identification\ntags: Foil')
    c = art(tmp_path, 'c', 'title: C\ncategory: market')
    d = art(tmp_path, 'd', 'title: D\ncategory: identification\ntags: Foil\ndraft: true')
    e = art(tmp_path, 'e', 'title: E\ncategory: market')          # nothing in common with A
    got = [x['slug'] for x in AB.related(a, [a, b, c, d, e])]
    assert got == ['c', 'b']


def test_topsales_never_invents_a_sale(wired):
    alts = ', '.join(k for k in wired if k.startswith('20:') and k.endswith('-ALT'))
    html = AB.topsales_block(alts, wired, BP.SETS_BY_ID)
    sold = [k for k in alts.split(', ') if len(wired[k].get('top') or []) > 4 and wired[k]['top'][4]]
    assert ("doesn't have a checked sale" in html) == (not sold)
    assert 'Live from the Jonin card database' in html


def test_sets_table_matches_database(wired):
    AB.SET_COUNTS.clear()
    for c in wired.values():
        AB.SET_COUNTS[c['s']] = AB.SET_COUNTS.get(c['s'], 0) + 1
    h = AB.sets_table('main', BP.SETS_BY_ID)
    assert h.count('<tr>') == 1 + sum(1 for s in BP.SETS_BY_ID.values() if s.get('kind') == 'Main')
    assert '/set/1/' in h and 'Live from the Jonin card database' in h
    assert AB.sets_table('nope', BP.SETS_BY_ID) == ''


# ---- built pages (public/) ----
def page(path):
    return open(os.path.join(PUB, path.strip('/'), 'index.html'), encoding='utf-8').read()


def live_slugs():
    return [a['slug'] for a in AB.load_articles() if not a['draft']]


def test_directory_lists_every_published_article_once():
    h = page('/articles/')
    assert h.count('<h1') == 1 and "Naruto CCG Collector Guides" in h
    for s in live_slugs():
        # One tile per guide in the "All guides" grid (hub redesign, PR #304).
        assert len(re.findall(rf'<li class="htile"[^>]*><a href="/articles/{s}/">', h)) == 1, s
    ld = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', h).group(1))
    items = ld['@graph'][0]['mainEntity']['itemListElement']
    assert len(items) == len(live_slugs())


def test_article_pages_structure():
    for s in live_slugs():
        h = page(f'/articles/{s}/')
        assert h.count('<h1') == 1, s
        assert h.count('aria-label="In this article"') <= 1, s           # one table of contents, not two
        assert 'id="corrections"' in h and 'data-fb' in h, s
        ld = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', h).group(1))
        a = ld['@graph'][0]
        assert a['@type'] == 'Article' and a['datePublished'] and a['dateModified'] >= a['datePublished']
        assert a['author'] == {'@type': 'Person', 'name': 'David', 'url': 'https://jonin.cards/about/'}
        for rel in re.findall(r'<section class="others arel".*?</section>', h, re.S):
            for sl in re.findall(r'href="/articles/([^/"]+)/"', rel):
                assert sl in live_slugs(), (s, sl)


def test_search_index_has_only_published_articles():
    d = json.load(open(os.path.join(PUB, 'articles', 'search.json'), encoding='utf-8'))
    assert sorted(x['u'] for x in d) == sorted(f'/articles/{s}/' for s in live_slugs())


def test_draft_is_hidden_everywhere(tmp_path, wired, monkeypatch):
    for k in ('{hsearch}', '{igh}', '{cssv}', '{premv}', '{fbv}', '{acctv}'):   # as build_pages.main() fills the templates
        monkeypatch.setattr(BP, 'HEAD', BP.HEAD.replace(k, 'x'))
    monkeypatch.setattr(BP, 'FOOT', BP.FOOT.replace('{hsv}', 'x').replace('{fbv}', 'x'))
    pub = art(tmp_path, 'pub', 'title: Pub\ncategory: identification\ntags: Foil\ndate: 2026-12-01')
    dr = art(tmp_path, 'secret-draft', 'title: Secret\ncategory: identification\ntags: Foil\ndate: 2026-12-01\ndraft: true')
    AB.set_featured([pub, dr], wired)
    try:
        assert AB.guide_link('secret-draft', 'x') == '' and 'secret-draft' not in AB.search_index([pub, dr])
        assert 'secret-draft' not in AB.articles_index([pub, dr], wired)
        assert [x['slug'] for x in AB.related(pub, [pub, dr])] == []
        h = AB.article_page(dr, [pub, dr], wired, BP.SETS_BY_ID)
        assert '<meta name="robots" content="noindex">' in h and 'rel="canonical"' not in h
    finally:
        AB.set_featured(AB.load_articles(), wired)
