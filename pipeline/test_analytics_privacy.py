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


def test_site_events_page_view_sends_path_only():
    """theme.js logs one site_events "view" per page with location.pathname only (no ? or #), skips "/" and /admin/."""
    s = read("theme.js")
    i = s.index("kind:'view'")
    block = s[s.rfind("(function(){", 0, i):i + 200]
    assert "location.pathname" in block
    assert "location.search" not in block and "location.hash" not in block and "location.href" not in block
    assert "p==='/'" in block and "admin" in block


def test_ebay_click_logs_item_number_only():
    """Dec 16: eBay clicks save "itm:<item number>" in ref so untagged phone sales (eBay app drops customid) can be
    matched to the card clicked. Only the public listing number goes in: no visitor, user or full URL."""
    s = read("theme.js")
    i = s.index("kind:'ebay'")
    line = s[i - 40:i + 260]
    assert "ref:p.item?('itm:'+p.item).slice(0,80):null" in line
    assert "location.href" not in line and "user" not in line
    m = re.search(r"var it=/(.+?)/\.exec\(h\|\|''\);if\(it\)o\.item=it\[1\];", s)
    assert m, "ebayInfo must read the item number from /itm/ links"
    rx = re.compile(m.group(1).replace("\\/", "/"))
    assert rx.search("https://www.ebay.com/itm/407388820657?mkevt=1&customid=jonin_card-shop_x").group(1) == "407388820657"
    assert rx.search("https://www.ebay.com/itm/Some-Title/227643791137?x=1").group(1) == "227643791137"
    assert rx.search("https://www.ebay.com/sch/i.html?_nkw=naruto") is None
