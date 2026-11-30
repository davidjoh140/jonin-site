"""D04: nothing private goes to Umami. Checks the site's analytics code, not live traffic."""
import os
import re

PUB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public")


def read(name):
    return open(os.path.join(PUB, name), encoding="utf-8").read()


def test_umami_drops_query_and_hash():
    s = read("theme.js")
    assert "data-exclude-search','true'" in s
    assert "data-exclude-hash','true'" in s


def test_no_private_fields_in_tracked_events():
    """No jtrack()/umami.track() call passes emails, tokens, user ids or collection contents."""
    bad = re.compile(r"(email|token|access_token|user_id|uid|password|cert|phone)\s*:", re.I)
    for root, _, files in os.walk(PUB):
        for f in files:
            if not f.endswith((".js", ".html")):
                continue
            s = open(os.path.join(root, f), encoding="utf-8", errors="ignore").read()
            for m in re.finditer(r"(?:jtrack|umami\.track)\(\s*['\"][\w-]+['\"]\s*,\s*\{([^}]*)\}", s):
                assert not bad.search(m.group(1)), f"{f}: private field in tracked event: {m.group(0)[:120]}"
