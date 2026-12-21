"""Graded Naruto CCG listings whose title has no card number (David, Dec 21 2026).

"Bandai 2006 Naruto CCG S1 Sakura Haruno Holo PSA 9" was never saved: Set 1 has three Sakuras, so the title alone
can't say which card it is. Here the number comes from, in order:
  1. the seller's eBay item details ("Card Number"), one Browse call per listing, once;
  2. for PSA slabs, the PSA label behind the cert number in those details (psa_certs cache first, then a few new
     lookups per run out of the shared daily PSA count).
The number (and set, edition, foil) is added to the title for matching only, so the usual Matcher still decides and
the card's name must agree. The answer is kept in slab_numbers (db/151), so each listing is looked up once and the
hourly sweep keeps saving it after that.
"""
import re

import match
import prices
import settings as cfg
import supa

MAX_TRIES = 3          # PLACEHOLDER: eBay lookups that fail this many times are given up on


def _iso(t):
    return t.isoformat()


def _price(it):
    p = it.get("currentBidPrice") or it.get("price") or {}
    return float(p.get("value") or 0)


def is_candidate(it, matcher):
    """A graded English Bandai single with a known card name in the title but no card number."""
    title = it.get("title") or ""
    t = f" {title.upper()} "
    if prices.parse_grade(title)[0] == "Raw" or prices.skip_title(title):
        return False
    if not any(re.search(rf"\b{w}\b", t) for w in cfg.SLAB_NUMBER_GAME_WORDS):
        return False
    if match.NOT_A_CARD.search(t) or match.OTHER_LANG.search(t) or match.OTHER_GAME.search(t) or match.NUM_RE.search(t):
        return False
    if any(f" {w.upper()} " in t or (" " in w and w.upper() in t) for w in cfg.LOT_WORDS):
        return False
    names = getattr(matcher, "_slab_names", None)
    if names is None:
        names = {frozenset(match.words(c["name"])) for cs in matcher.by_num.values() for c in cs}
        names.discard(frozenset())
        matcher._slab_names = names
    tw = set(match.words(match.GAME_PHRASES.sub(" ", t)))
    return any(n <= tw for n in names)


def specs_text(specs):
    """'#021 Path to Hokage 1st Edition' from the seller's item details, or '' when they give no card number."""
    low = {k.lower(): str(v) for k, v in (specs or {}).items()}
    m = re.search(r"[A-Za-z]{0,4}-?(?:US-?)?\d{1,4}", low.get("card number", ""))
    if not m:
        return ""
    num = m.group(0)
    return " ".join(x for x in ("#" + num if num.isdigit() else num, low.get("set", ""), low.get("edition", ""),
                                low.get("finish", "")) if x)


def psa_text(info):
    """'N021 NARUTO CCG SERIES 1: THE PATH TO THE HOKAGE 1ST EDITION' from a PSA label."""
    if not info or not info.get("CardNumber"):
        return ""
    num = str(info["CardNumber"])
    return " ".join(x for x in ("#" + num if num.isdigit() else num, info.get("Brand"), info.get("Variety")) if x)


def build_with(it, extra, source, build):
    """The listings row for `it`, matched with `extra` added to its title. The saved title stays the seller's."""
    row = build(dict(it, title=f"{it['title']} {extra}")) if extra else None
    if row:
        row["title"] = it["title"]
        # the grade is the seller's title's, never something read out of the added text
        row["grader"], row["grade"] = prices.parse_grade(it["title"])
        row["match_reason"] = f"{row.get('match_reason') or ''}, number from {source}".lstrip(", ")
    return row


def same_grade(title, info):
    """The cert belongs to this slab only if PSA's grade is the title's (sellers paste the wrong cert)."""
    g = str(info.get("Grade") or "")
    return not g or g == prices.parse_grade(title)[1]


def run(found, tok, budget, stats, t, build, specs_of, cert_of, psa_info, psa_budget, out_of_calls):
    """found: {external_id: Browse item} seen this run. Returns {external_id: listings row} for the ones identified."""
    stats["slab_no_number"] = len(found)
    if not found:
        return {}
    saved = {r["external_id"]: r for r in supa.select("slab_numbers", {"select": "*"})}
    rows, waiting = {}, []
    stats["slab_specs_read"] = stats["slab_psa_read"] = stats["slab_identified"] = 0

    def save(ext, **v):
        rec = {"external_id": ext, "title": found[ext]["title"], "status": "retry", "extra": None, "source": None,
               "cert": None, "card_id": None, "tries": 0, "checked_at": _iso(t)}
        rec.update({k: x for k, x in (saved.get(ext) or {}).items() if k in rec and k not in ("title", "checked_at")})
        rec.update(v)
        supa.upsert("slab_numbers", [rec], "external_id")
        saved[ext] = rec

    def identified(ext, extra, source, **v):
        row = build_with(found[ext], extra, source, build)
        if row:
            rows[ext] = row
            stats["slab_identified"] += 1
            save(ext, status="found", extra=extra, source=source, card_id=row["card_id"], **v)
        return bool(row)

    todo = []
    for ext, it in found.items():
        s = saved.get(ext)
        if s and s["status"] == "found":
            row = build_with(it, s["extra"], s["source"], build)
            if row:
                rows[ext] = row
        elif s and s["status"] == "psa":
            waiting.append(ext)
        elif not s or (s["status"] == "retry" and s["tries"] < MAX_TRIES):
            todo.append(ext)
    dear_first = lambda ext: -_price(found[ext])
    for ext in sorted(todo, key=dear_first)[:cfg.SLAB_NUMBER_SPECS_PER_RUN]:
        try:
            budget.spend()
        except out_of_calls:
            break
        try:
            specs = specs_of(tok, ext, stats)
        except Exception as e:
            print("item details failed for", ext, e)
            specs = None
        if specs is None:
            save(ext, tries=((saved.get(ext) or {}).get("tries") or 0) + 1)
            continue
        stats["slab_specs_read"] += 1
        cert = cert_of({k.lower(): v for k, v in specs.items()})
        if identified(ext, specs_text(specs), "eBay item details", cert=cert):
            continue
        if cert and prices.parse_grade(found[ext]["title"])[0] == "PSA":
            save(ext, status="psa", cert=cert)
            waiting.append(ext)
        else:
            save(ext, status="unknown", cert=cert)
    psa_stats = {"psa_cached": 0}
    for ext in sorted(waiting, key=dear_first):
        try:
            info = psa_info(saved[ext]["cert"], psa_budget, None, psa_stats)
        except out_of_calls:
            break                                             # the rest wait for the next run
        if info == "retry":
            continue
        stats["slab_psa_read"] += 1
        if info and same_grade(found[ext]["title"], info) and identified(ext, psa_text(info), "PSA label"):
            continue
        save(ext, status="unknown")
    stats["slab_waiting_psa"] = sum(saved[e]["status"] == "psa" for e in found if e in saved)
    return rows
