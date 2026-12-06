"""Sealed Naruto CCG product matching (booster packs and boxes, theme and starter decks, tins, tournament packs).

collect_sales.py hands every eBay listing it reads to `to_listing` first. A listing that is one clear sealed
product becomes a `sealed_listings` row (and is not treated as a card); when it ends it is settled the same way
as cards and waits in `sealed_sales` for David's OK in Jonin Hub → Sealed.

Every rule below marked PLACEHOLDER is a starting guess for David to change.
"""
import re

import prices
import settings as cfg

KIND_LABEL = {"booster_pack": "Booster pack", "booster_box": "Booster box", "blister_pack": "Blister pack", "blister_3pack": "3-pack blister", "blister_box": "Blister box", "theme": "Theme deck",
              "starter": "Starter deck", "tin": "Tin", "tournament_pack": "Tournament pack"}

# A title with any of these is not one sealed item. PLACEHOLDER
SKIP = ["opened", "open box", "empty", "resealed", "re-sealed", "unsealed", "no cards", "wrapper", "wrappers",
        "box only", "tin only", "case only", "pulls", "pulled", "pack fresh", "from pack", "art card",
        "japanese", "japan", "kayou", "mythos", "boruto", "proxy", "custom", "replica", "reprint", "lot",
        "bundle", "case of", "sealed case", "deck box", "storage box", "playmat", "sleeves", "binder",
        "you pick", "choose", "booster box break", "break", "rip", "repack", "mystery",
        "art set", "artset"]          # both arts sold together: singles only (David 2026-11-27)
SKIP_RE = re.compile(r"\b(?:" + "|".join(re.escape(w) for w in SKIP) + r")\b")
# More than one of something ("3 packs", "x2", "2x") -> skip. PLACEHOLDER: multiples aren't split into a per-item price
# A box's own contents ("Booster Box 24 Packs", "Blister Box 15 Packs") aren't multiples: pack counts only count
# against packs, decks and other single items (2026-11-27).
PACK_COUNT = re.compile(r"\b(?:[2-9]|\d{2,})\s*(?:packs|boosters|blisters)\b")
MULTI = re.compile(r"\b(?:[2-9]|\d{2,})\s*(?:x\b|packs\b|boosters\b|blisters\b|boxes\b|tins\b|decks\b)|\bx\s*[2-9]\b|\b[2-9]x\b|\bset of [2-9]\b")
# A single card's number in the title means it's a card listing ("N-001", "#123", "J-12")
CARD_NUMBER = re.compile(r"\b[NJMCP]-?\s?\d{2,4}\b|#\s?\d{2,4}\b|\bPR-?\d+", re.I)


def norm(s):
    s = (s or "").lower().replace("&", " and ").replace("’", "'")
    s = re.sub(r"'s\b", "", s)                      # Kage's Summit -> kage summit
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return " " + re.sub(r"\s+", " ", s).strip() + " "


# How sellers actually write some set names (2026-11-27: "Shattered Truth" titles matched nothing)
SET_ALIASES = {"21": ["shattered truth"], "16": ["broken promise"], "25": ["kage summit", "kages summit"],
               "26": ["avengers wrath", "avenger wrath"], "10": ["lineage of legends", "lineage of the legend"],
               "28": ["ultimate ninja storm", "ninja storm 3"], "5": ["the dream legacy"], "11": ["approaching winds"]}


def set_keys(sets):
    """[(normalized set name, set id)] longest first, 'the' dropped ('The Chosen' -> 'chosen')."""
    out = []
    for s in sets:
        if s.get("kind") != "Main":
            continue
        for name in [s["name"]] + SET_ALIASES.get(str(s["id"]), []):
            n = norm(name).replace(" the ", " ").strip()
            out.append((" " + n + " ", s["id"]))
    return sorted(out, key=lambda x: -len(x[0]))


def find_set(t, keys):
    """t: norm(title) with 'the' dropped. Set by name, else 'series 12' / 'set 12' / 's12'."""
    for k, sid in keys:
        if k in t:
            return sid, "set name"
    m = re.search(r" (?:series|set|s) ?(\d{1,2}) ", t)
    if m and any(sid == m.group(1) for _, sid in keys):
        return m.group(1), "series number"
    return None, ""


def find_kind(t):
    """(kind, inferred?) from the title words. PLACEHOLDER: a bare 'box' is a booster box; a bare 'booster' is a pack."""
    if " tournament pack " in t:
        return "tournament_pack", False
    if re.search(r" tins? ", t):
        return "tin", False
    if " theme deck " in t:
        return "theme", False
    if " starter deck " in t or " starter " in t:
        return "starter", False
    if " blister " in t or " blisters " in t:                 # one pack in a retail blister, a 3-pack blister, or a box of them
        if re.search(r" (?:box|display|case) ", t):
            return "blister_box", False
        if re.search(r" (?:3|three|triple) ?(?:pack|packs|booster|boosters) ", t):
            return "blister_3pack", False
        return "blister_pack", False
    if " booster box " in t or " display " in t:
        return "booster_box", False
    if " booster pack " in t:
        return "booster_pack", False
    if " box " in t:
        return "booster_box", True
    if " pack " in t or " booster " in t:
        return "booster_pack", True
    if " deck " in t:
        return "deck", True
    return None, False


def edition(title):
    """'1st Edition', 'Unlimited' or '' (title doesn't say). PLACEHOLDER: not assumed Unlimited like cards are."""
    t = " " + title.lower() + " "
    if re.search(r"\b(1st|first)\s*(ed\b|edition|ed\.)|\b1st\b", t):
        return "1st Edition"
    if "unlimited" in t:
        return "Unlimited"
    return ""


# For photos only (find_sealed_images.py): an opened or empty box still shows the right box art. PLACEHOLDER
PHOTO_SKIP_RE = re.compile(r"\b(?:japanese|japan|kayou|mythos|boruto|proxy|custom|replica|reprint|lot|bundle|break|"
                           r"mystery|repack|you pick|choose|pulls|pulled|wrapper|wrappers|binder|playmat|sleeves)\b")


# Strict mode (listings and sales, David 2026-11-27: "only pass through if they match that exact item"):
STRICT_SKIP_RE = re.compile(
    r"\b(?:french|fr|ita|italian|italiano|panini|bustina|german|deutsch|spanish|espanol|español|portuguese|korean|chinese|"
    r"smriti|mayou|chapter jin|little dino|doujin|hy-?\d{3,4}|collector box|promo box|one piece|yu-?gi-?oh|pokemon|dragon ball|"
    r"incomplete|only|not included|missing|damaged|display stand|card display|stand only|"
    r"promo|foil|holo|holographic|super rare|uncommon|common|rare card|psa|cgc|bgs|beckett|graded|gem mint|"
    r"nm|lp|mp|hp|near mint|lightly played|played)\b")
PLURAL_ITEMS = {"booster_pack": r" (?:packs|boosters) ", "blister_pack": r" (?:packs|boosters|blisters) ",
                "theme": r" decks ", "starter": r" decks ", "booster_box": r" boxes ", "blister_box": r" boxes ",
                "tin": r" tins "}


# Tin line names sellers write differently from the catalog (2026-12-06: "Untouchable Series 7 Tin",
# "Fierce Ambition Naruto Tin" matched nothing at line level). PLACEHOLDER list.
TIN_LINE_ALIASES = {
    "t1-tin": ["fierce ambition", "series 6 tin", "tin series 6"],
    "t2-tin": ["untouchable", "untouchables tin", "series 7 tin", "tin series 7"],
    "t3-tin": ["ultimate battles", "ultimate battle chibi", "chibi tin", "series 8 tin", "tin series 8"],
    "t4-tin": ["series 9 tin", "tin series 9"],
    "t5-tin": ["unstoppable forces"],
    "t6-tin": ["guardians of the village", "guardian of village", "guardians village"],
    "t7-tin": ["unbound powers"],
    "t8-tin": ["ultimate ninja ways"],
}


def match_tin(t, tins):
    """t: norm(title) with 'the' dropped. The tin line first (by its own name), then one tin inside that line.

    2026-12-06 fix: words like 'naruto', 'kakashi' or 'tin 1 of 3' are shared by tins of different lines,
    so they only pick a tin *within* the line the title names. No line named -> no match. A title that names
    no tin of the line (or more than one) gets the line itself.
    """
    nw = lambda w: norm(w).replace(" the ", " ")
    lines = [p for p in tins if not p.get("parent_id")]
    t_line = t.replace(" revenge and rebirth ", " ")   # set 4's name isn't the Rebirth tin line
    hits = []
    for p in lines:
        for w in (p.get("match_words") or []) + TIN_LINE_ALIASES.get(p["id"], []):
            if nw(w) in t_line:
                hits.append((p, w))
                break
    if len(hits) != 1:
        return None                                 # no line, or two lines named: not one clear tin
    line, lw = hits[0]
    bare = t.replace(" naruto ", " ", 1)            # the brand word isn't the Naruto tin's name
    said = lambda w: nw(w) in (bare if nw(w).strip() in ("naruto", "naruto tin") else t)
    kids = [p for p in tins if p.get("parent_id") == line["id"]]
    named = [p for p in kids if any(said(w) for w in p.get("match_words") or [])]
    if len(named) == 1:
        w = next(w for w in named[0]["match_words"] if said(w))
        return named[0], 0.9, f"tin line '{lw}', tin '{w}'"
    return line, 0.9, f"tin line '{lw}'" + (", tin not stated" if not named else ", several tins named")


def match(title, products, sets, photo=False):
    """One sealed product for a listing title -> (product, confidence, reason) or None.
    photo=True: looser rules for finding a product photo (opened/empty items allowed)."""
    low = " " + (title or "").lower() + " "
    if not re.search(r"naruto", low):
        return None
    if photo:
        if PHOTO_SKIP_RE.search(low):
            return None
    elif SKIP_RE.search(low) or any(w in low for w in cfg.SALES_SKIP_WORDS):
        return None
    if CARD_NUMBER.search(title or ""):
        return None
    strict = not photo
    if strict and STRICT_SKIP_RE.search(low):
        return None
    t = norm(title).replace(" the ", " ")
    if strict and re.search(r" tournament (?:series|set) (\d) ", t):     # "Chibi Tournament Series 3" = Tournament Pack 3
        t = re.sub(r" tournament (?:series|set) (\d) ", r" tournament pack \1 ", t)
    kind, inferred = find_kind(t)
    if not kind:
        return None
    if strict and kind in PLURAL_ITEMS and re.search(PLURAL_ITEMS[kind], t) and not (
            kind in ("booster_box", "blister_box") and False):
        # a pack listing that says "packs" (or decks/boxes/tins) is several items, e.g. "10 Factory-Sealed Booster Packs";
        # a box's own contents ("Booster Box (24 Packs)") are fine
        if kind not in ("booster_box", "blister_box"):
            return None
    multi = MULTI.search(low)
    own_count = kind in ("booster_box", "blister_box") or (kind == "blister_3pack" and multi and multi.group(0).strip().startswith("3"))
    if multi and not (own_count and PACK_COUNT.fullmatch(multi.group(0).strip())):
        return None
    # hidden entries (template slots not on the site yet) still collect sales, so a sale shows David the item exists
    by_kind = lambda k: [p for p in products if p["kind"] == k]
    if strict and kind in ("tin", "tournament_pack") and not re.search(r"\bsealed\b", low):
        return None                                 # single promo cards from tins / tournament packs name them too
    if kind == "tin":
        return match_tin(t, by_kind("tin"))
    if kind == "tournament_pack":
        if strict and re.search(r" (?:booster )?box(?:es)? ", t):
            return None                             # a box of tournament packs: no catalog entry for that
        m = re.search(r" (?:tp|tournament pack) ?(\d) ", t)
        p = next((p for p in by_kind("tournament_pack") if m and p["set_id"] == f"TP{m.group(1)}"), None)
        return (p, 0.9, f"tournament pack {m.group(1)}") if p else None
    sid, how = find_set(t, set_keys(sets))
    if not sid or (strict and how != "set name"):
        return None
    if kind == "deck":
        decks = [p for p in products if p["set_id"] == sid and p["kind"] in ("theme", "starter")]
        kinds = {p["kind"] for p in decks}
        if len(kinds) != 1:
            return None
        kind = kinds.pop()
    in_set = [p for p in by_kind(kind) if p["set_id"] == sid]
    if not in_set and kind in ("theme", "starter"):  # sellers call theme decks "starter decks" and vice versa
        other = "starter" if kind == "theme" else "theme"
        if [p for p in by_kind(other) if p["set_id"] == sid]:
            kind = other
            in_set = [p for p in by_kind(kind) if p["set_id"] == sid]
    cands = [p for p in in_set if not p.get("parent_id")]          # set-level entries (and decks without a parent)
    bare = t.replace(" naruto ", " ", 1)            # the brand word isn't the Naruto deck's/art's name
    # a bare "naruto" (the Naruto theme deck) must survive the brand word; "naruto art" etc. can be looked up as is
    nw = lambda w: norm(w).replace(" the ", " ")    # same "the" rule as the title ("spiral of the fury")
    said = lambda w: nw(w) in (bare if nw(w) == " naruto " else t)
    named = lambda ps: [p for p in ps if any(said(w) for w in p.get("match_words") or [])]
    if len(cands) > 1:                              # several decks in one set: the deck's own name decides
        hit = named(cands)
        if len(hit) != 1:
            return None
        cands = hit
        how += f", deck name '{hit[0]['match_words'][0]}'"
    if not cands:
        return None
    if strict and kind in ("booster_pack", "blister_pack") and (re.search(r" set (?!\d|of )", t + " ")
                                                               or re.search(r" (?:naruto and sasuke|sasuke and naruto|both) ", t)):
        return None                                 # an art set / both arts: singles only
    kids = [p for p in in_set if p.get("parent_id") == cands[0]["id"]]
    if kids:                                        # pack arts / decks under a set-level entry
        hit = named(kids)
        if strict and kind in ("booster_pack", "blister_pack") and len(hit) > 1:
            return None                             # both arts named: a pair, singles only
        if len(hit) == 1:                           # the title names exactly one: that art or deck
            how += f", {'art' if hit[0].get('art') and kind != 'starter' else 'deck'} '{hit[0].get('art') or hit[0]['name']}'"
            cands = hit
        else:                                       # names none (or several): the set-level entry (David 2026-11-27)
            how += ", art not stated" if kind in ("booster_pack", "blister_pack") else ", deck not stated"
    conf = 0.75 if inferred else 0.9
    sealed_word = re.search(r"\b(sealed|factory sealed|new)\b", low)
    if strict and not sealed_word:
        return None                                 # strict: the title has to say sealed (or new)
    if not sealed_word:
        conf -= 0.1
    reason = f"{how}, {KIND_LABEL.get(kind, kind).lower()}" + ("" if not inferred else " (guessed from 'box'/'pack')") \
        + ("" if sealed_word else ", title doesn't say sealed")
    return cands[0], round(conf, 2), reason


def to_listing(it, products, sets, iso_now):
    """A Browse item summary -> a sealed_listings row, or None if it isn't one clear sealed product."""
    title = it.get("title", "")
    hit = match(title, products, sets)
    if not hit or hit[1] < cfg.SEALED_MIN_CONFIDENCE:
        return None
    p, conf, reason = hit
    opts = it.get("buyingOptions") or []
    auction = "AUCTION" in opts
    price = (it.get("currentBidPrice") if auction else it.get("price")) or it.get("price") or {}
    if price.get("currency", "USD") != "USD":
        return None
    ed = edition(title)
    return {"external_id": f"ebay:{it['itemId']}", "product_id": p["id"], "title": title,
            "price": float(price.get("value") or 0), "currency": "USD", "edition": ed,
            "kind": "AUCTION" if auction else "FIXED_PRICE", "bids": it.get("bidCount") or 0,
            "best_offer": "BEST_OFFER" in opts, "ends_at": it.get("itemEndDate"), "source": "eBay",
            "url": it.get("itemWebUrl"), "image_url": ((it.get("image") or {}).get("imageUrl")) or None,
            "confidence": conf, "match_reason": reason + ("" if ed else ", edition not stated"),
            "seen_at": iso_now, "state": "active"}


def settle(li, rec, t):
    """prices.settle for a sealed listing (no printing to check). -> (state, sale row or None)."""
    state, sale = prices.settle(dict(li, printing="", edition=li.get("edition") or ""), rec, t)
    if not sale:
        return state, None
    row = {k: li.get(k) for k in ("product_id", "title", "currency", "edition", "bids", "url", "image_url",
                                   "confidence", "match_reason", "external_id")}
    row.update(sale, source="eBay")
    row["status"] = "pending"                      # David OKs every sealed sale (no auto-approve)
    return state, row
