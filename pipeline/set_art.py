"""Small copies of each set's picture for /sets/ and set pages (Sets redesign, Dec 2026).

The picture is chosen by sets_build.art_source (booster box photo, else tin / tournament pack, else booster pack, else
the set's most valuable scanned card: only photos and scans already on Jonin). This saves a 480px-wide webp at
public/img/sets/<set>.webp and records it in pipeline/set_art.json; build_pages uses the small copy only while it was
made from the set's current source, so a new box photo shows right away and gets its small copy on the next run.

Runs in the Sync workflow before the page build. Sources on jonin.cards are read from public/; others are downloaded.
A source that can't be fetched is skipped (the page then shows the full-size source).
"""
import hashlib, io, json, os, sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
PUB = os.path.join(HERE, '..', 'public')
OUT = os.path.join(PUB, 'img', 'sets')
WIDTH = 480

sys.path.insert(0, HERE)
import sets_build as SBM   # noqa: E402
import sealed_pages as SPM  # noqa: E402


class _B:   # the bits of build_pages that sets_build.art_source needs, without importing the whole page builder
    ONLY_1ST = {'Black & Gold foil'}

    @staticmethod
    def set_slug(s):
        return s['id'].lower()


def fetch(url):
    local = SBM._local(url)
    if local and os.path.exists(local):
        return open(local, 'rb').read()
    import requests
    r = requests.get(url, timeout=30, headers={'User-Agent': 'jonin-set-art/1.0'})
    r.raise_for_status()
    return r.content


def main():
    d = json.load(open(os.path.join(PUB, 'cards.json'), encoding='utf-8'))
    products = SPM.load()
    by_set = {s['id']: [] for s in d['sets']}
    for c in d['cards']:
        by_set.setdefault(c['s'], []).append(c)
    man = json.load(open(SBM.ART_MANIFEST, encoding='utf-8')) if os.path.exists(SBM.ART_MANIFEST) else {}
    os.makedirs(OUT, exist_ok=True)
    made = skipped = 0
    for s in d['sets']:
        slug = _B.set_slug(s)
        src, _what = SBM.art_source(s, by_set[s['id']], [p for p in products if p['set'] == s['id']])
        dest = os.path.join(OUT, slug + '.webp')
        if not src:
            continue
        if man.get(slug, {}).get('src') == src and os.path.exists(dest):
            continue
        try:
            im = Image.open(io.BytesIO(fetch(src)))
            im.load()
        except Exception as x:   # offline, moved, blocked: keep using the full-size source
            print(f'{s["id"]}: skipped ({x.__class__.__name__}: {str(x)[:80]})')
            skipped += 1
            continue
        im = im.convert('RGBA') if im.mode in ('P', 'LA', 'RGBA') else im.convert('RGB')
        if im.width > WIDTH:
            im = im.resize((WIDTH, round(im.height * WIDTH / im.width)), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, 'WEBP', quality=80, method=6)
        data = buf.getvalue()
        open(dest, 'wb').write(data)
        man[slug] = {'src': src, 'w': im.width, 'h': im.height, 'v': hashlib.sha1(data).hexdigest()[:8]}
        made += 1
    json.dump(dict(sorted(man.items())), open(SBM.ART_MANIFEST, 'w', encoding='utf-8'), indent=1)
    print(f'set art: {made} made, {skipped} skipped, {len(man)} in the manifest')


if __name__ == '__main__':
    main()
