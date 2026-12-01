"""Browser check of the signed-out card page -> sign up -> saved card journey (growth week 1, 2026-12-01). By hand only.
Mocks Supabase (auth + REST) inside the browser, so nothing touches prod or jonin-test.
Setup: (cd public && python3 -m http.server 8765 --bind 127.0.0.1) in another shell;
       npm pack @supabase/supabase-js@2.119.2 && tar xzf supabase-supabase-js-2.119.2.tgz (sets UMD below); pip install playwright
Usage: python e2e_first_save.py [oauth|email|email-other-browser]
Pass = final_url is the card page, upserted_cards has P:PR058, signup_source_rpc shows the utm tags.
"""
import json
import os
import sys
import time
from urllib.parse import urlparse, parse_qs

from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8765"
SUPA = "https://cfzpayanhvvqtkuqfgof.supabase.co"
UMD = open(os.environ.get("SUPABASE_UMD", "package/dist/umd/supabase.js"), encoding="utf-8").read()
CARD = "/card/p-pr058/"
CID = "P:PR058"
UID = "11111111-2222-3333-4444-555555555555"

log = {"authorize": [], "signup": [], "upserts": [], "profile_patch": [], "rpc": []}
state = {"signed_in": False, "user_meta": {}, "setup_done": False}


def user():
    return {"id": UID, "aud": "authenticated", "role": "authenticated", "email": "new@example.com",
            "created_at": "2026-12-01T22:00:00Z", "app_metadata": {"provider": "email"},
            "user_metadata": state["user_meta"], "identities": [{"id": "x"}]}


import base64
def _b64(o):
    return base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip("=")
JWT = _b64({"alg": "HS256", "typ": "JWT"}) + "." + _b64({"sub": UID, "exp": 9999999999, "role": "authenticated", "aud": "authenticated", "email": "new@example.com"}) + ".c2ln"
def session():
    return {"access_token": JWT,
            "token_type": "bearer", "expires_in": 3600, "expires_at": 9999999999, "refresh_token": "r", "user": user()}


def handle(route, req):
    try:
        return _handle(route, req)
    except Exception as e:
        log.setdefault('handler_errors', []).append(repr(e)[:200])
        route.fulfill(status=500, body='mock error')


def _handle(route, req):
    u = urlparse(req.url)
    p = u.path
    log.setdefault("paths", []).append(req.method + " " + p + ("?" + u.query if p.startswith("/auth") else ""))
    body = req.post_data or ""
    def ok(data, status=200):
        route.fulfill(status=status, content_type="application/json", body=json.dumps(data),
                      headers={"access-control-allow-origin": "*", "access-control-allow-headers": "*",
                               "access-control-allow-methods": "*"})
    if req.method == "OPTIONS":
        return ok({})
    if p == "/auth/v1/settings":
        return ok({"external": {"google": True, "discord": True, "email": True}})
    if p == "/auth/v1/authorize":
        log["authorize"].append({"frame_is_top": req.frame.parent_frame is None, "url": req.url})
        return route.fulfill(status=200, content_type="text/html", body="<p>provider page</p>")
    if p == "/auth/v1/signup":
        b = json.loads(body or "{}")
        log["signup"].append(b)
        state["user_meta"] = (b.get("data") or {})
        return ok({"id": UID, "email": b.get("email"), "user_metadata": state["user_meta"], "identities": [{"id": "x"}],
                   "created_at": "2026-12-01T22:00:00Z"})
    if p == "/auth/v1/user":
        if req.method == "PUT":
            b = json.loads(body or "{}")
            state["user_meta"] = {**state["user_meta"], **(b.get("data") or {})}
            log.setdefault("user_put", []).append(b)
        return ok(user())
    if p == "/auth/v1/token":
        return ok(session())
    if p.startswith("/auth/v1/logout"):
        return ok({})
    if p == "/rest/v1/profiles":
        log.setdefault("prof_req", []).append({"m": req.method, "accept": req.headers.get("accept"), "q": u.query})
        if req.method == "PATCH":
            b = json.loads(body or "{}")
            log["profile_patch"].append(b)
            if "setup_done_at" in b:
                state["setup_done"] = True
        prof = {"id": UID, "handle": "newbie", "setup_done_at": "2026-12-01T22:01:00Z" if state["setup_done"] else None,
                "sharing": False, "slabs_count_as_haves": False, "theme": None}
        if "object" in (req.headers.get("accept") or "") or req.method == "PATCH":
            return ok(prof)
        return ok([prof])
    if p == "/rest/v1/collection_items":
        if req.method == "POST":
            rows = json.loads(body or "[]")
            log["upserts"].append(rows)
            state.setdefault("rows", []).extend(rows if isinstance(rows, list) else [rows])
            return ok([], 201)
        return ok([{k: r.get(k) for k in ("card_id", "printing", "edition", "kind", "qty", "conds")} for r in state.get("rows", [])])
    if p.startswith("/rest/v1/rpc/"):
        log["rpc"].append({"fn": p.rsplit("/", 1)[1], "body": body})
        return ok(None)
    if p.startswith("/rest/v1/"):
        if "object" in (req.headers.get("accept") or ""):
            return ok(None)
        return ok([])
    if p.startswith("/functions/"):
        return ok({})
    return ok({})


def wire(ctx):
    ctx.route("https://cdn.jsdelivr.net/**", lambda r, q: r.fulfill(status=200, content_type="application/javascript", body=UMD))
    ctx.route(SUPA + "/**", handle)
    ctx.route("https://cloud.umami.is/**", lambda r, q: r.fulfill(status=200, content_type="application/javascript", body="window.umami={track:function(){}}"))
    for pat in ("https://img.jonin.cards/**", "https://*.ebay.com/**", "https://fonts.googleapis.com/**",
                "https://fonts.gstatic.com/**", "https://i.ebayimg.com/**"):
        ctx.route(pat, lambda r, q: r.abort())


def guest_marks(page, landing):
    page.goto(BASE + landing, wait_until="domcontentloaded")
    page.click("[data-collgo]")
    fr = page.frame_locator("#coll iframe")
    fr.locator("#mycoll [data-want]").first.wait_for(timeout=20000)
    fr.locator("#mycoll [data-want]").first.click()
    page.wait_for_timeout(int(0.6*1000))
    g = page.evaluate("localStorage.getItem('jonin_guest_v1')")
    assert g and CID in g, "guest want not saved"
    return fr


def run(mode):
    with sync_playwright() as pw:
        b = pw.chromium.launch(**({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}), args=["--no-proxy-server"])
        ctx = b.new_context(viewport={"width": 390, "height": 844})
        wire(ctx)
        page = ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("console", lambda m: errs.append("console:" + m.text[:150]) if m.type in ("error", "warning") else None)
        # A visitor who came from a tagged Weekly Market Report link.
        landing = CARD + "?utm_source=reddit&utm_medium=community&utm_campaign=wmr-2026-12-01"
        fr = guest_marks(page, landing)
        # open sign-up from inside the card-page panel (as a visitor would after marking a card)
        page.evaluate("document.querySelector('#coll iframe').contentWindow.openAuth('up')")
        page.wait_for_timeout(int(0.5*1000))
        if mode == "oauth":
            fr.locator("[data-oauth=google]").wait_for(state="visible", timeout=8000)
            fr.locator("[data-oauth=google]").click()
            page.wait_for_timeout(int(2*1000))
            res = {"authorize": log["authorize"], "top_url": page.url}
            page.goto(BASE + "/privacy/", wait_until="domcontentloaded")
            res["jnext"] = page.evaluate("localStorage.getItem('jnext')")
            page.evaluate("s=>localStorage.setItem('sb-cfzpayanhvvqtkuqfgof-auth-token', JSON.stringify(s))", session())
            page.goto(BASE + "/", wait_until="domcontentloaded")
            page.wait_for_timeout(5000)
            res["after_return_url"] = page.url
            if "/welcome/" in page.url:
                page.locator("[data-skip]").first.click(timeout=8000)
                page.wait_for_timeout(5000)
            res["final_url"] = page.url
            res["upserted_cards"] = sorted({r.get("card_id") for batch in log["upserts"] for r in (batch if isinstance(batch, list) else [batch])})
            res["signup_source_rpc"] = [r["body"] for r in log["rpc"] if r["fn"] == "record_signup_source"]
        else:
            fr.locator("input[name=handle]").fill("newbie")
            fr.locator("input[name=email]").fill("new@example.com")
            fr.locator("input[name=password]").fill("longpassword1")
            fr.locator("#authform .go").click()
            page.wait_for_timeout(1500)
            s = log["signup"][-1] if log["signup"] else {}
            redirect = s.get("gotrue_meta_security") and None
            # emailRedirectTo is sent as ?redirect_to= on the request; we captured the body only, so read it from the page
            res = {"signup_body_keys": sorted(s.keys()), "signup_data": s.get("data")}
            # Simulate clicking the email link: either in this browser or a different one (phone mail app).
            if mode == "email-other-browser":
                ctx2 = b.new_context(viewport={"width": 390, "height": 844})
                wire(ctx2)
                page = ctx2.new_page()
                page.on("pageerror", lambda e: errs.append(str(e)))
            sess = session()
            frag = "access_token={}&expires_at=9999999999&expires_in=3600&refresh_token=r&token_type=bearer&type=signup".format(sess["access_token"])
            target = res.get("redirect_to") or (BASE + "/#mine")
            # The email link's code exchange is supabase-js's job; we start from its result (a saved session) and
            # load the page the link returns to.
            rt = [x for x in log["paths"] if x.startswith("POST /auth/v1/signup")][-1].split("redirect_to=")[-1]
            from urllib.parse import unquote
            res["email_redirect_to"] = unquote(rt)
            if mode == "email-other-browser":
                page.goto(BASE + "/privacy/", wait_until="domcontentloaded")
            page.evaluate("s=>localStorage.setItem('sb-cfzpayanhvvqtkuqfgof-auth-token', JSON.stringify(s))", sess)
            page.goto(unquote(rt).split("&jonin")[0], wait_until="domcontentloaded")
            page.wait_for_timeout(5000)
            res["after_link_url"] = page.url
            try:
                res["me"] = page.evaluate("(typeof ME!=='undefined'&&ME)?ME.id:null")
                res["ls_after"] = page.evaluate("Object.keys(localStorage)")
            except Exception as e:
                res["me_err"] = str(e)[:100]
            if "/welcome/" in page.url:
                # finish the one-time setup page
                btn = page.locator("[data-skip]").first
                try:
                    btn.click(timeout=5000)
                except Exception as e:
                    res["welcome_click_err"] = str(e)[:120]
                page.wait_for_timeout(int(3*1000))
                res["after_welcome_url"] = page.url
            res["upserted_cards"] = sorted({r.get("card_id") for batch in log["upserts"] for r in (batch if isinstance(batch, list) else [batch])})
            res["profile_patches"] = log["profile_patch"]
            res["user_put"] = log.get("user_put")
            res["signup_source_rpc"] = [r["body"] for r in log["rpc"] if r["fn"] == "record_signup_source"]
            res["final_url"] = page.url
            page.wait_for_timeout(3000)
            try:
                page.click('[data-collgo]')
                page.locator("#coll iframe").wait_for(timeout=8000)
                page.frame_locator("#coll iframe").locator("#mycoll [data-want]").first.wait_for(timeout=15000)
                res["card_panel_wanted"] = page.frame_locator("#coll iframe").locator("#mycoll [data-want][aria-pressed=true]").count() if "/card/" in page.url else None
            except Exception as e:
                res["card_panel_err"] = str(e)[:80]
            res["auth_calls"] = [x for x in log["paths"] if "/auth/" in x]
        res["page_errors"] = [e for e in errs if "Failed to load" not in e][:8]
        res["handler_errors"] = log.get("handler_errors")
        res["paths_after"] = [x for x in log["paths"] if "rpc/strip" not in x and "founding" not in x][-25:]
        print(json.dumps(res, indent=1))
        b.close()


if __name__ == "__main__":
    run(sys.argv[1] if len(sys.argv) > 1 else "oauth")
