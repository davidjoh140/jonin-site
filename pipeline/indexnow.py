"""Tell Bing (and the other IndexNow search engines: Yandex, Seznam, Naver) which jonin.cards pages changed.

David, Dec 4 2026. Sync runs this right after it pushes a commit. It reads the pages that commit changed, keeps the ones
in our sitemaps (so noindex pages are never sent), and posts them to https://api.indexnow.org/indexnow. Bing feeds
ChatGPT search and Copilot, so new card pages reach them faster. Google doesn't use IndexNow; it reads the sitemaps.

The key file is public/9fab402be6b5869ebfb76b1dee339a8a.txt (it must stay at the site root and hold only the key). Free, no account.
Never fails Sync: any error just prints and exits 0.
"""
import pathlib
import re
import subprocess
import sys

import requests

SITE = 'https://jonin.cards'
KEY = '9fab402be6b5869ebfb76b1dee339a8a'
MAX_URLS = 1000   # PLACEHOLDER (Dec 4): most URLs sent per Sync run; IndexNow allows 10,000, Sync runs every 15 min
ROOT = pathlib.Path(__file__).resolve().parent.parent


def sitemap_urls():
    urls = set()
    for f in (ROOT / 'public').glob('sitemap*.xml'):
        urls.update(re.findall(r'<loc>([^<]+)</loc>', f.read_text(encoding='utf-8')))
    return urls


def changed_pages(rev='HEAD'):
    out = subprocess.run(['git', 'diff', '--name-only', f'{rev}~1', rev, '--', 'public'], cwd=ROOT,
                         capture_output=True, text=True, check=True).stdout.split()
    urls = []
    for p in out:
        if p.endswith('/index.html'):
            path = p.removeprefix('public').removesuffix('index.html')
            urls.append(SITE + path)
    return urls


def main(argv):
    try:
        known = sitemap_urls()
        urls = [u for u in (argv[1:] or changed_pages()) if u in known][:MAX_URLS]
        if not urls:
            print('IndexNow: no indexable pages changed')
            return 0
        r = requests.post('https://api.indexnow.org/indexnow', timeout=30, json={
            'host': 'jonin.cards', 'key': KEY, 'keyLocation': f'{SITE}/{KEY}.txt', 'urlList': urls})
        print(f'IndexNow: sent {len(urls)} pages, HTTP {r.status_code}')
    except Exception as ex:   # never block Sync
        print(f'IndexNow skipped: {ex}')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
