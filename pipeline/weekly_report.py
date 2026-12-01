"""Weekly search and sign-up report for jonin.cards, emailed to david@jonin.cards (plan v2, Phase 1A item 3).

Replaces the Monday Claude task. Read only: changes nothing in Search Console, Umami or Supabase
(it only adds the finished report to email_outbox, which Supabase emails through Resend).
Each section is optional: if a source can't be read, the report says so and goes on.

Env: SUPABASE_URL, SUPABASE_SERVICE_KEY (always)
     GSC_SERVICE_ACCOUNT_JSON  Google service account key, added as a user on the Search Console property
     GSC_SITE                  default "sc-domain:jonin.cards" (falls back to "https://jonin.cards/")
     UMAMI_API_KEY             Umami Cloud API key;  UMAMI_WEBSITE_ID defaults to the jonin.cards site
"""
import json
import os
from datetime import datetime, timedelta, timezone

import requests

import supa

UMAMI = "https://api.umami.is/v1"
UMAMI_SITE = os.environ.get("UMAMI_WEBSITE_ID") or "8f5abd87-d29c-4e49-8544-c1ca76ff15b0"
EVENTS = ["signup", "collection-add", "vote", "vote-signup-prompt", "track-click", "signup-click", "premium-click",
          "sell-click", "alerts-click", "ebay-click", "instagram-click"]
SIGNUP_PROPS = ["first_landing", "first_source", "landing", "source"]
# eBay click details (Dec 1, David: "see what they click on"). Sent by theme.js / card-art.js / strips.js.
# card = card clicked (listing links); key = card or page from the link tag (every eBay link); spot = where on the site;
# link = listing | sold | search; grade, type (auction/bin), deal (yes/no, card-page for-sale rows), price.
EBAY_PROPS = ["spot", "card", "key", "link", "grade", "type", "deal", "price"]
EBAY_TOP = 10                               # PLACEHOLDER: rows shown per breakdown
PRICE_BANDS = [25, 100, 500]                # PLACEHOLDER: under $25, $25-100, $100-500, $500+
# PLACEHOLDER rules for "pages to tweak" (from the old task): 50+ impressions with CTR under 2%, or position 8-20.
TWEAK_MIN_IMPR, TWEAK_MAX_CTR, TWEAK_POS = 50, 0.02, (8, 20)


def pct(a, b):
    if not b:
        return "new" if a else "no change"
    d = (a - b) / b * 100
    return f"{'+' if d >= 0 else ''}{d:.0f}%"


# ---------- Google Search Console ----------
def gsc():
    raw = os.environ.get("GSC_SERVICE_ACCOUNT_JSON")
    if not raw:
        raise RuntimeError("GSC_SERVICE_ACCOUNT_JSON not set yet")
    from google.oauth2 import service_account
    from google.auth.transport.requests import AuthorizedSession
    cred = service_account.Credentials.from_service_account_info(
        json.loads(raw), scopes=["https://www.googleapis.com/auth/webmasters.readonly"])
    s = AuthorizedSession(cred)
    # Search Console data lags ~2-3 days: compare the latest 7 full days it has with the 7 before.
    end = datetime.now(timezone.utc).date() - timedelta(days=3)
    cur = (end - timedelta(days=6), end)
    prev = (cur[0] - timedelta(days=7), cur[0] - timedelta(days=1))
    sites = [os.environ.get("GSC_SITE") or "sc-domain:jonin.cards", "https://jonin.cards/"]
    last = None
    for site in sites:
        base = f"https://searchconsole.googleapis.com/webmasters/v3/sites/{requests.utils.quote(site, safe='')}"

        def q(rng, dims=None, limit=15):
            body = {"startDate": str(rng[0]), "endDate": str(rng[1]), "rowLimit": limit}
            if dims:
                body["dimensions"] = dims
            r = s.post(f"{base}/searchAnalytics/query", json=body, timeout=60)
            r.raise_for_status()
            return r.json().get("rows", [])
        try:
            tot = (q(cur) or [{}])[0]
        except Exception as e:  # wrong property form: try the next one
            last = e
            continue
        tot_p = (q(prev) or [{}])[0]
        pages = q(cur, ["page"], 250)
        out = {
            "site": site, "range": cur, "tot": tot, "tot_prev": tot_p,
            "queries": q(cur, ["query"]), "pages": sorted(pages, key=lambda r: -r["impressions"])[:15],
            "tweak": [r for r in pages if r["impressions"] >= TWEAK_MIN_IMPR and
                      (r["ctr"] < TWEAK_MAX_CTR or TWEAK_POS[0] <= r["position"] <= TWEAK_POS[1])][:10],
        }
        try:
            sm = s.get(f"{base}/sitemaps", timeout=60).json().get("sitemap", [])
            out["sitemaps"] = [{"path": m["path"], "errors": int(m.get("errors", 0)), "warnings": int(m.get("warnings", 0)),
                                "submitted": sum(int(c.get("submitted", 0)) for c in m.get("contents", []))} for m in sm]
        except Exception:
            out["sitemaps"] = None
        return out
    raise RuntimeError(f"Search Console refused both property forms: {last}")


# ---------- Umami ----------
def umami():
    key = os.environ.get("UMAMI_API_KEY")
    if not key:
        raise RuntimeError("UMAMI_API_KEY not set yet")
    h = {"x-umami-api-key": key, "Accept": "application/json"}
    now = datetime.now(timezone.utc)
    ms = lambda d: int(d.timestamp() * 1000)
    cur, prev = (now - timedelta(days=7), now), (now - timedelta(days=14), now - timedelta(days=7))

    def get(path, rng, **p):
        r = requests.get(f"{UMAMI}/websites/{UMAMI_SITE}/{path}", headers=h, timeout=60,
                         params={"startAt": ms(rng[0]), "endAt": ms(rng[1]), **p})
        r.raise_for_status()
        return r.json()

    def val(x):  # old API: {"value": n, "prev": n}; new API: plain numbers
        return x.get("value", 0) if isinstance(x, dict) else (x or 0)

    st, sp = get("stats", cur), get("stats", prev)
    out = {k: (val(st.get(k)), val(sp.get(k))) for k in ("visitors", "visits", "pageviews")}

    def metric(kind, rng=cur, limit=10):
        for t in ([kind] if kind != "path" else ["path", "url"]):
            try:
                return get("metrics", rng, type=t, limit=limit)
            except requests.HTTPError:
                continue
        return []
    out["referrers"] = metric("referrer")
    out["pages"] = metric("path")
    ev, ev_p = {r["x"]: r["y"] for r in metric("event", limit=100)}, {r["x"]: r["y"] for r in metric("event", prev, 100)}
    out["events"] = [(e, ev.get(e, 0), ev_p.get(e, 0)) for e in EVENTS]
    out["signup_props"] = {}
    for p in SIGNUP_PROPS:
        try:
            rows = get("event-data/values", cur, event="signup", propertyName=p)
            out["signup_props"][p] = [(r.get("value"), r.get("total")) for r in rows][:8]
        except Exception:
            pass
    out["ebay"] = {}
    for p in EBAY_PROPS:
        try:
            rows = get("event-data/values", cur, event="ebay-click", propertyName=p)
            out["ebay"][p] = sorted([(r.get("value"), int(r.get("total") or 0)) for r in rows], key=lambda x: -x[1])
        except Exception:
            pass
    return out


def price_bands(rows):
    """[(price, clicks)] -> [(band label, clicks)] using PRICE_BANDS."""
    labels = [f"under ${PRICE_BANDS[0]}"] + [f"${a}-{b}" for a, b in zip(PRICE_BANDS, PRICE_BANDS[1:])] + [f"${PRICE_BANDS[-1]}+"]
    tot = [0] * len(labels)
    for v, n in rows:
        try:
            x = float(v)
        except (TypeError, ValueError):
            continue
        tot[sum(x >= b for b in PRICE_BANDS)] += n
    return [(l, n) for l, n in zip(labels, tot) if n]


def ebay_lines(e):
    """Monday email section: what people click through to eBay."""
    if not e:
        return ["  no eBay click details yet (details started Dec 1, 2026)"]
    top = lambda p: ", ".join(f"{v} {n}" for v, n in e.get(p, [])[:EBAY_TOP] if v not in (None, "")) or "none yet"
    L = [f"Top cards (listing clicks): {top('card')}",
         f"Top cards/pages (all eBay links): {top('key')}",
         f"By spot on the site: {top('spot')}",
         f"By link: {top('link')}  ·  by type: {top('type')}",
         f"By grade: {top('grade')}",
         f"Below typical tag (card page for-sale list): {top('deal')}"]
    bands = price_bands(e.get("price", []))
    L.append("By price: " + (", ".join(f"{l} {n}" for l, n in bands) or "none yet"))
    return L


def main():
    with supa.Run("weekly_report") as run:
        sections, problems, head = [], [], []
        db = supa.rpc("weekly_report_stats", {})

        try:
            g = gsc()
        except Exception as e:
            g = None
            problems.append(f"Search Console couldn't be read: {e}")
        try:
            u = umami()
        except Exception as e:
            u = None
            problems.append(f"Umami couldn't be read: {e}")

        clicks = int(g["tot"].get("clicks", 0)) if g else None
        # Headline (rule based): biggest change, best page, top page to tweak.
        changes = []
        if g:
            changes += [("Google clicks", g["tot"].get("clicks", 0), g["tot_prev"].get("clicks", 0)),
                        ("Google impressions", g["tot"].get("impressions", 0), g["tot_prev"].get("impressions", 0))]
        if u:
            changes.append(("Visitors", *u["visitors"]))
        changes.append(("New members", db["new_accounts"], db["new_accounts_prev"]))
        big = max(changes, key=lambda c: abs(c[1] - c[2]) / max(c[2], 1))
        head.append(f"Biggest change: {big[0]} {big[1]:.0f} vs {big[2]:.0f} last week ({pct(big[1], big[2])}).")
        if g and g["pages"]:
            best = max(g["pages"], key=lambda r: r["clicks"])
            head.append(f"Best page in Google: {best['keys'][0]} ({best['clicks']:.0f} clicks).")
        if g and g["tweak"]:
            t = max(g["tweak"], key=lambda r: r["impressions"])
            head.append(f"Worth a look next (suggestion): {t['keys'][0]} has {t['impressions']:.0f} impressions but {t['ctr']*100:.1f}% CTR. Try a clearer title.")
        sections.append(("Headline", ["- " + h for h in head]))

        if g:
            T, P = g["tot"], g["tot_prev"]
            L = [f"{g['range'][0]} to {g['range'][1]} vs the 7 days before (Google data runs ~3 days behind):",
                 f"Clicks {T.get('clicks',0):.0f} ({pct(T.get('clicks',0), P.get('clicks',0))}), impressions {T.get('impressions',0):.0f} ({pct(T.get('impressions',0), P.get('impressions',0))}), "
                 f"CTR {T.get('ctr',0)*100:.1f}% (was {P.get('ctr',0)*100:.1f}%), position {T.get('position',0):.1f} (was {P.get('position',0):.1f})", "", "Top searches:"]
            L += [f"  {r['keys'][0]} — {r['impressions']:.0f} impr, {r['clicks']:.0f} clicks, {r['ctr']*100:.1f}% CTR, pos {r['position']:.1f}" for r in g["queries"]] or ["  none yet"]
            L += ["", "Top pages:"] + [f"  {r['keys'][0]} — {r['impressions']:.0f} impr, {r['clicks']:.0f} clicks, pos {r['position']:.1f}" for r in g["pages"]]
            sections.append(("Google search", L))
            sections.append(("Pages to tweak (50+ impressions with CTR under 2%, or position 8–20)",
                             [f"  {r['keys'][0]} — {r['impressions']:.0f} impr, {r['ctr']*100:.1f}% CTR, pos {r['position']:.1f}" for r in g["tweak"]] or ["  none this week"]))
            if g.get("sitemaps") is not None:
                for m in g["sitemaps"]:
                    if m["errors"] or m["warnings"]:
                        problems.append(f"Sitemap {m['path']}: {m['errors']} errors, {m['warnings']} warnings")
            problems.append("Indexed vs not indexed: Google doesn't offer this to scripts; check Search Console > Pages when needed.")

        L = []
        if u:
            L.append("Visitors {} ({}), visits {} ({}), pageviews {} ({})".format(
                u["visitors"][0], pct(*u["visitors"]), u["visits"][0], pct(*u["visits"]), u["pageviews"][0], pct(*u["pageviews"])))
            L += ["Top referrers: " + ", ".join(f"{r['x'] or 'direct'} {r['y']}" for r in u["referrers"][:8])]
            L += ["Top pages: " + ", ".join(f"{r['x']} {r['y']}" for r in u["pages"][:8])]
            L += ["", "Events (this week, last week):"] + [f"  {e}: {a} ({b})" for e, a, b in u["events"]]
            for p, rows in u["signup_props"].items():
                if rows:
                    L.append(f"Sign-ups by {p}: " + ", ".join(f"{v} {n}" for v, n in rows))
        L += ["", f"New accounts: {db['new_accounts']} (last week {db['new_accounts_prev']}), all time {db['accounts_total']}"]
        sections.append(("Members and sign-ups", L))
        if u:
            sections.append(("What people click through to eBay (this week)", ebay_lines(u.get("ebay"))))
        sections.append(("Waitlist and founding spots",
                         [f"Club waitlist: {db['waitlist_total']} people ({db['waitlist_week']} joined this week)",
                          f"Founding spots left: {db['founding_left']}"]))
        sections.append(("Problems", ["- " + p for p in problems] or ["none"]))

        body = "\n\n".join(t.upper() + "\n" + "\n".join(L) for t, L in sections)
        subject = f"Jonin weekly: {clicks if clicks is not None else '?'} Google clicks, {db['new_accounts']} new members"
        supa.insert("email_outbox", [{"subject": subject, "body_text": body}], returning=False)
        run.stats.update({"clicks": clicks, "new_members": db["new_accounts"], "gsc": bool(g), "umami": bool(u)})
        print(subject)


if __name__ == "__main__":
    main()
