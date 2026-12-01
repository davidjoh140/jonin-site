"""Weekly search and sign-up report for jonin.cards, emailed to david@jonin.cards (plan v2, Phase 1A item 3).

Replaces the Monday Claude task. Read only: changes nothing in Search Console, Umami or Supabase
(it only adds the finished report to email_outbox, which Supabase emails through Resend).
Each section is optional: if a source can't be read, the report says so and goes on.

Env: SUPABASE_URL, SUPABASE_SERVICE_KEY (always)
     GSC_SERVICE_ACCOUNT_JSON  Google service account key, added as a user on the Search Console property
     GSC_SITE                  default "sc-domain:jonin.cards" (falls back to "https://jonin.cards/")
     UMAMI_API_KEY             Umami Cloud API key;  UMAMI_WEBSITE_ID defaults to the jonin.cards site
     EPN_ACCOUNT_SID, EPN_AUTH_TOKEN  eBay Partner Network API (read-only token, Reports scope)

Run "python weekly_report.py --epn-test" to check the EPN token: prints this week's earnings, sends no email.
"""
import json
import os
import sys
from collections import defaultdict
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


# ---------- eBay Partner Network (affiliate earnings) ----------
EPN = "https://api.partner.ebay.com/Mediapartners/{sid}/Reports/ebay_partner_transaction_detail.json"
EPN_TOP = 10        # PLACEHOLDER: cards shown
EPN_CAMPAIGN = "5339262225"   # the "jonin" campaign; other campaigns (e.g. the Sleepers Discord) are left out


def epn_rows(rng):
    """Transaction Detail Report rows updated in rng (dates). One row per transaction: its latest update wins."""
    sid, tok = os.environ.get("EPN_ACCOUNT_SID"), os.environ.get("EPN_AUTH_TOKEN")
    if not sid or not tok:
        raise RuntimeError("EPN_ACCOUNT_SID / EPN_AUTH_TOKEN not set yet")
    # PLACEHOLDER window: by update date, so late confirms/cancels land in the week they change.
    r = requests.get(EPN.format(sid=sid), auth=(sid, tok), headers={"Accept": "application/json"}, timeout=90,
                     params={"STATUS": "ALL", "START_DATE": str(rng[0]), "END_DATE": str(rng[1]),
                             "CAMPAIGN_EBAY": EPN_CAMPAIGN, "CHECKOUT_SITE": "0", "date_type": "update_date"})
    r.raise_for_status()
    js = r.json()
    rows = js if isinstance(js, list) else next((v for v in js.values() if isinstance(v, list)), []) if isinstance(js, dict) else []
    # The CAMPAIGN_EBAY filter is ignored by the API, so filter here too.
    rows = [x for x in rows if str(x.get("CampaignId", "")).split(".")[0] == EPN_CAMPAIGN]
    latest = {}
    for x in rows:
        k = x.get("EpnTransactionId") or x.get("EbayCheckoutTransactionId") or id(x)
        if k not in latest or str(x.get("UpdateDate", "")) >= str(latest[k].get("UpdateDate", "")):
            latest[k] = x
    return list(latest.values())


def num(v):
    try:
        return float(str(v).replace("$", "").replace(",", ""))
    except (TypeError, ValueError):
        return 0.0


def split_customid(c):
    """jonin_<spot>_<card or page> -> (spot, card or page). Older links: jonin-<spot> (before Nov 30) or no tag."""
    c = str(c or "").strip()
    if not c:
        return "no tag", ""
    p = c.split("_")
    if p[0] == "jonin" and len(p) >= 2:
        return p[1], "_".join(p[2:])
    if c.startswith("jonin-"):
        return c[6:] + " (old tag)", ""
    return c, ""


def epn():
    today = datetime.now(timezone.utc).date()
    cur = (today - timedelta(days=7), today - timedelta(days=1))
    prev = (today - timedelta(days=14), today - timedelta(days=8))
    out = {"range": cur}
    for name, rng in (("cur", cur), ("prev", prev)):
        rows = epn_rows(rng)
        spot, card = defaultdict(lambda: [0, 0.0]), defaultdict(lambda: [0, 0.0])
        for x in rows:
            e, s = num(x.get("Earnings")), num(x.get("Sales"))
            sp, cd = split_customid(x.get("CustomId"))
            spot[sp][0] += 1; spot[sp][1] += e
            if cd and cd != "site":
                card[cd][0] += 1; card[cd][1] += e
        out[name] = {"n": len(rows), "sales": sum(num(x.get("Sales")) for x in rows),
                     "earn": sum(num(x.get("Earnings")) for x in rows),
                     "pending": sum(1 for x in rows if str(x.get("Status", "")).lower() == "pending"),
                     "spot": sorted(spot.items(), key=lambda kv: -kv[1][1]),
                     "card": sorted(card.items(), key=lambda kv: -kv[1][1])[:EPN_TOP]}
    return out


def epn_lines(o):
    c, p = o["cur"], o["prev"]
    L = [f"{o['range'][0]} to {o['range'][1]} (by date eBay last updated the sale):",
         f"Earnings ${c['earn']:.2f} ({pct(c['earn'], p['earn'])}), sales ${c['sales']:.2f}, {c['n']} transactions "
         f"({c['pending']} still pending)  ·  last week ${p['earn']:.2f} from {p['n']}"]
    L.append("By spot on the site: " + (", ".join(f"{k} ${v[1]:.2f} ({v[0]})" for k, v in c["spot"]) or "none yet"))
    L.append("Top cards/pages: " + (", ".join(f"{k} ${v[1]:.2f} ({v[0]})" for k, v in c["card"]) or "none yet"))
    return L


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


SCORE_WEEKS = 4   # PLACEHOLDER: weeks shown in the collector scorecard


def scorecard_lines(rows):
    """Growth week 1 (2026-12-01): growth_scorecard() rows as a small table, counts with rates.
    Definitions are PLACEHOLDERS (see db/075_collector_activity.sql). "open" = the window hasn't closed yet."""
    def rate(a, b):
        return f"{a}/{b} ({a / b * 100:.0f}%)" if b else f"{a}/0"
    out = ["Week of     Regs  Saved in 7d       Returned next week  Weekly active  (sources)"]
    total = 0
    for r in rows or []:
        total += r["registrations"]
        act = rate(r["activated_7d"], r["registrations"]) + ("" if r["activation_complete"] else " open")
        ret = rate(r["returned_next_week"], r["activated_in_week"]) + ("" if r["return_complete"] else " open")
        src = ", ".join(f"{k} {v}" for k, v in sorted((r["regs_by_source"] or {}).items(), key=lambda x: -x[1]))
        approx = " ~" if r["approx_rows"] else ""
        out.append(f"{r['week_start']}  {r['registrations']:>4}  {act:<17} {ret:<19} {r['weekly_active']:>5}{approx:<9} {src}")
    out += ["", f"Registrations in these {len(rows or [])} weeks: {total}. Weekly active collectors: 150 is the 90-day target.",
            "~ = includes backfilled rows (times before Dec 2026 tracking are upper bounds)."]
    return out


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

        try:
            ep = epn()
        except Exception as e:
            ep = None
            problems.append(f"eBay Partner Network couldn't be read: {e}")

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
        if ep:
            sections.append(("eBay earnings (Partner Network)", epn_lines(ep)))
        try:
            sections.append(("Collector scorecard (targets: 500 registrations, 150 weekly active collectors)",
                             scorecard_lines(supa.rpc("growth_scorecard", {"p_weeks": SCORE_WEEKS}))))
        except Exception as e:
            problems.append(f"Collector scorecard couldn't be read (db/075 applied?): {e}")
        sections.append(("Waitlist and founding spots",
                         [f"Club waitlist: {db['waitlist_total']} people ({db['waitlist_week']} joined this week)",
                          f"Founding spots left: {db['founding_left']}"]))
        sections.append(("Problems", ["- " + p for p in problems] or ["none"]))

        body = "\n\n".join(t.upper() + "\n" + "\n".join(L) for t, L in sections)
        subject = f"Jonin weekly: {clicks if clicks is not None else '?'} Google clicks, {db['new_accounts']} new members"
        supa.insert("email_outbox", [{"subject": subject, "body_text": body}], returning=False)
        run.stats.update({"clicks": clicks, "new_members": db["new_accounts"], "gsc": bool(g), "umami": bool(u)})
        print(subject)


def epn_test():
    """Check the EPN token without sending anything. Prints totals only (no item titles)."""
    o = epn()
    print("\n".join(epn_lines(o)))
    today = datetime.now(timezone.utc).date()
    rows = epn_rows((today - timedelta(days=7), today - timedelta(days=1)))
    for f in ("CustomId", "CampaignName", "CampaignId"):
        c = defaultdict(int)
        for x in rows:
            c[str(x.get(f))] += 1
        print(f"{f}:", dict(sorted(c.items(), key=lambda kv: -kv[1])[:15]))


if __name__ == "__main__":
    epn_test() if "--epn-test" in sys.argv else main()
