"""Pure helpers for sold prices: read grade / printing / edition from a listing title, and decide
what a finished listing counts as. No network here, so it is all unit-tested.

ONE COPY: this file is the price parser for both jonin-site (pipeline/prices.py) and the Sleepers
scanner (jonin/prices.py). Edit it in jonin-site, then copy it to the scanner unchanged. Both repos
run the same real cases in price_cases.json (test_price_cases.py), so a copy that drifts fails its tests."""
import re
from datetime import datetime, timezone

import settings as cfg

GRADERS = {"PSA": "PSA", "BGS": "BGS", "BECKETT": "BGS", "CGC": "CGC", "SGC": "SGC", "TAG": "TAG", "ACE": "ACE"}
GRADE_WORDS = r"GEM\s*MINT|GEM\s*MT|\bGM\b|PRISTINE|MINT|NM-?MT|NM|BLACK\s*LABEL"
GRADE_RE = re.compile(r"\b(PSA|BGS|BECKETT|CGC|SGC|TAG|ACE)\s*(?:GRADED\s*)?(?:" + GRADE_WORDS + r")?\s*"
                      r"(10|[1-9](?:\.5)?)(?![0-9.])")
# "GEM MT 10 PSA91664352": the grade written before the grader (often glued to the cert number)
GRADE_FIRST_RE = re.compile(r"\b(?:GEM\s*MINT|GEM\s*MT|PRISTINE|MINT)\s*(10|[1-9](?:\.5)?)\s*"
                            r"(PSA|BGS|BECKETT|CGC|SGC)(?=[\s\d#]|$)")
NOT_GRADED = re.compile(r"\b(PSA|BGS|CGC|SGC|TAG)\s*(READY|CANDIDATE|WORTHY|\?)|\bNOT\s+GRADED\b|\bUNGRADED\b|"
                        r"\b(PSA|BGS|CGC|SGC|TAG)\s*10\s*(READY|CANDIDATE|WORTHY|CONTENDER)")
# "PSA 10 contender" is a raw card the seller thinks could grade 10: David, 2026-11-29: count it as NM
# unless the title names another condition.
CONTENDER = re.compile(r"\b(PSA|BGS|CGC|SGC|TAG)\s*10\s*CONTENDER\b")
# Specific foil words first; "foil" alone only counts when the card has one foil kind.
# Black & Gold: an extra 1st Edition-only Super Rare printing in sets 16-17, plus the Fierce Ambitions tin cards
# (David, 2026-11-30). "Black Label" (BGS) must not match.
BLACK_GOLD = r"\bBLACK\s*(?:&|AND|\+|/|-)?\s*GOLD\b|\bGOLD\s*(?:&|AND|\+|/|-)\s*BLACK\b|\bB\s*&\s*G\b"
FOIL_WORDS = [(BLACK_GOLD, "Black & Gold foil"),
              (r"DIAMOND[\s-]*SPIRAL|\bSPIRAL\b", "Spiral foil"),
              (r"CHECKER|\bPRISM", "Prism foil"),
              (r"\bFLAT\b|\bFULL\s*FOIL\b", "Flat foil"),
              (r"\bDIAMOND\b", "Diamond foil"),
              (r"\bWAV(E|Y)\b", "Wavy foil"),
              (r"SUPER\s*RARE\s*FOIL", "Super Rare")]
NON_FOIL = re.compile(r"\bNON[\s-]?(FOIL|HOLO)\b")
UNKNOWN = "?"          # stored when a title doesn't say; such sales wait for review
ANY_FOIL = re.compile(r"\b(FOIL|HOLO|HOLOGRAPHIC|FULL\s*ART|PRISM|SHINY)\b")
# David, 2026-12-06: "Gold Text", "Rainbow Text", "Foil Name", "Rainbow Holo Foil Text" ... describe a Rare's
# shiny name, not a foil card. Sellers list it like a variant, but a real foil-text variant is mostly the platinum
# promos, and those are their own cards. So the phrase is taken out before any foil word is read, and a card
# whose title said only that defaults to Normal (David changes it from there). Another foil word elsewhere in
# the title ("Diamond Foil Name", "Foil & Gold Text") still counts.
FOIL_TEXT = re.compile(r"\b(?:(?:RAINBOW|GOLD|GOLDEN|SILVER|FOIL|FOILED|HOLO|HOLOGRAPHIC|SHINY|REFLECTIVE)[\s-]*)+"
                       r"(?:TEXT|TXT|NAME|NAMES|LETTERING|LETTERS|LETTER|WRITING|FONT)\b")


def strip_foil_text(title):
    """Title with any foil-text phrase blanked out (upper case). Black & Gold is a real foil, so it's left alone."""
    t = title.upper()
    if re.search(BLACK_GOLD, t):
        return t
    return FOIL_TEXT.sub(" ", t)


def parse_grade(title):
    """('PSA', '10') for a graded card, ('Raw', '') otherwise."""
    t = title.upper()
    if NOT_GRADED.search(t):
        return "Raw", ""
    m = GRADE_RE.search(t)
    if m:
        grader, grade = GRADERS[m.group(1)], m.group(2)
    else:
        m = GRADE_FIRST_RE.search(t)
        if not m:
            return "Raw", ""
        grader, grade = GRADERS[m.group(2)], m.group(1)
    if grader == "BGS" and re.search(r"BLACK\s*LABEL", t) and grade == "10":
        return "BGS", "10 Black Label"
    # CGC Pristine 10 is its own grade, priced apart from a plain CGC 10 (David, 2026-12-05).
    # "Pristine Auction" is a sale venue, not the grade.
    if grader == "CGC" and re.search(r"\bPRISTINE\b(?!\s*AUCTION)", t) and grade == "10":
        return "CGC", "10 Pristine"
    return grader, grade


def strip_card_name(t, card):
    """The card's own name taken out of an upper-case title, so a name like "Water Shock Wave" isn't read as Wavy foil
    (Dec 22 2026). Also without its "Water Style:" style prefix, which sellers often drop."""
    name = (card.get("name") or "").upper()
    for n in (name, name.split(":")[-1].strip()):
        if len(n) > 3:
            t = re.sub(r"(?<!\w)" + re.escape(n).replace(r"\ ", r"\s+") + r"(?!\w)", " ", t)
    return t


# Special versions of a set card kept as printings of that card (David, Dec 13 2026 and Jan 1 2027): event prizes, full
# art promos and alternate art promos. Rules checked against listing photos on Jan 1 2027. PLACEHOLDER word lists.
_PRIZE = re.compile(r"\b(1ST|FIRST)\s*PLACE\b|\bWINNERS?\b|\bPRIZE\b")
_SJC = re.compile(r"\bSJC\b|\bSHONEN\s*JUMP\s*CHAMPIONSHIP\b")
_SPECIAL = re.compile(r"\bFULL\s*ART\b|\bALT(ERNATE|ERNATIVE)?\.?\s*(ART|IMAGE)\b|\bORGANI[SZ]ED\s*PLAY\b|\bSTAMPED\b"
                      r"|\bPARTICIPATION\b|\bPROMO(TIONAL)?S?\b|\bTINS?\b")
_FIRST_ED = re.compile(r"\b(1ST|FIRST)\b(?!\s*PLACE)")
# In these sets every regular foil carries a 1st Edition stamp and the full art promo has none, so a foil sold with no
# "1st" in the title is the full art (24 of 24 by photo). Set 26 has no stamp at all: there the words have to say it.
_UNSTAMPED_FOIL_IS_PROMO = {"23", "24", "25", "TP4"}


# Cards whose "Promo" is the collector tin version with different art. Sellers also write "promo" on the silver (platinum)
# reprint of the regular art (Shikamaru N-US-014), so here "promo" alone is unclear and waits for review.
ALT_ART_PROMOS = {"4:N-140", "5:N-187", "8:N-270", "6:N-US-006", "6:N-US-010", "6:N-US-012", "6:N-US-013", "6:N-US-014",
                  "6:N-US-027", "6:N-US-035"}
_ALT_WORDS = re.compile(r"\bALT(ERNATE|ERNATIVE)?\.?\s*(ART|IMAGE)\b|\bTINS?\b")


def special_printing(t, card):
    """"1st Place prize" / "Promo" / "Full Art" ... when the title points at that version of a set card, else None."""
    opts = card.get("printings") or []
    if "Normal" not in opts:
        return None
    for p in opts:
        if p == "1st Place prize" and _PRIZE.search(t) or p.startswith("Shonen Jump") and _SJC.search(t):
            return p
    p = next((x for x in opts if x in ("Promo", "Full Art")), None)
    if not p or re.search(r"\bPLATINUM\b|\bSILVER\b|\bDIAMOND\b|\bWAVY\b|\bPRISM\b|\bSPIRAL\b", t) or NON_FOIL.search(t) and "Flat foil" in opts:
        return None
    if card.get("id") in ALT_ART_PROMOS:
        return p if _ALT_WORDS.search(t) else UNKNOWN if re.search(r"\bPROMO", t) else None
    first = _FIRST_ED.search(t)
    if "FULL ART" in t or _SPECIAL.search(t) and not (first and "Flat foil" in opts):
        return p
    if set_of(card) in _UNSTAMPED_FOIL_IS_PROMO and ANY_FOIL.search(t) and not first:
        return p
    return None


def parse_printing(title, card, printing_from_matcher=""):
    """(printing, assumed). UNKNOWN when the title can't tell which version it is."""
    opts = card.get("printings") or []
    t = strip_foil_text(title)
    foil_text = t != title.upper()
    t = strip_card_name(t, card)
    special = special_printing(t, card)
    if special:
        return special, False
    if len(opts) == 1:
        # checklist says this card only comes non-foil but the title says foil: let David check it
        if opts[0] == "Normal" and ANY_FOIL.search(t) and not NON_FOIL.search(t):
            return UNKNOWN, False
        return opts[0], False
    # A promo's plain version is called "Promo" (PS004, PR007R ...): "Non-Foil" in the title means that one.
    plain = "Normal" if "Normal" in opts else "Promo" if "Promo" in opts else None
    if NON_FOIL.search(t) and plain:
        return plain, False
    for pat, p in FOIL_WORDS:
        if re.search(pat, t) and p in opts:
            return p, False
    # Black & Gold only exists in 1st Edition (David, 2026-11-30), so an Unlimited copy that doesn't say
    # Black & Gold can only be the regular Super Rare. A 1st Edition one could be either, so it waits for review.
    if "Black & Gold foil" in opts and "Super Rare" in opts and re.search(r"\bUNLIMITED\b|\bUNL\b", t):
        return "Super Rare", False
    if ANY_FOIL.search(t):
        # A promo with one foil kind: "foil" means that one (David, Dec 22 2026), unless the title names another kind.
        foils = [p for p in opts if p not in ("Normal", plain) and "Starter" not in p
                 and not (plain == "Normal" and (p in ("Promo", "Full Art") or "prize" in p))]
        if plain == "Normal" and "Promo" in opts and set_of(card) == "26":
            return UNKNOWN, False     # full art promo or regular foil: nothing printed tells them apart, photo needed
        if len(foils) == 1 and not (plain == "Promo" and any(re.search(pat, t) for pat, _ in FOIL_WORDS)):
            return foils[0], False
        return UNKNOWN, False     # "foil" but the card has several foil kinds
    if foil_text and "Normal" in opts:
        return "Normal", True     # David 2026-12-06: only "foil text" / "rainbow text" etc. = normal copy
    if printing_from_matcher in opts:
        return printing_from_matcher, False
    if "Normal" in opts and card.get("rarity") in cfg.ASSUME_NORMAL_RARITIES:
        return "Normal", True     # David 2026-11-30: no foil word on a Common/Uncommon = normal copy
    if cfg.ASSUME_NORMAL_IF_NO_FOIL and "Normal" in opts:
        return "Normal", True
    # David, 2026-12-22: a promo title that doesn't mention foil counts as the plain version. A foil word this card
    # isn't listed in ("Wavy" on a card with only Diamond) still waits for review.
    if plain == "Promo" and not any(re.search(pat, t) for pat, _ in FOIL_WORDS):
        return "Promo", True
    return UNKNOWN, False


# David, 2026-12-05: boosters for sets 13-25 were only printed 1st Edition (Unlimited copies came from tins,
# theme decks and European prints), so a title there with no edition named counts as 1st Edition.
# Sets 26-28 are Unlimited only (their cards carry just that edition). Elsewhere no-edition stays unknown.
FIRST_DEFAULT_SETS = {str(n) for n in range(13, 26)}
# "1st Hokage", "First Place" etc. are not an edition
NOT_AN_EDITION = re.compile(r"\b(?:1ST|FIRST)\s+(?:HOKAGE|PLACE|PRIZE)\b")


def set_of(card):
    return str(card.get("set_id") or (card.get("id") or "").split(":")[0])


def default_edition(card):
    """Edition to assume when a title names none: 1st Edition in sets 13-25, otherwise Unlimited if the card has it."""
    eds = [e for e in (card.get("editions") or []) if e]
    if set_of(card) in FIRST_DEFAULT_SETS and "1st Edition" in eds:
        return "1st Edition"
    return "Unlimited" if "Unlimited" in eds else ""


def parse_edition(title, card, printing=""):
    """(edition, assumed). Cards printed in only one edition (or none) get it for free."""
    eds = [e for e in (card.get("editions") or []) if e]
    if not eds:
        return "", False
    if len(eds) == 1:
        return eds[0], False
    t = NOT_AN_EDITION.sub(" ", title.upper())
    # PLACEHOLDER until editions can be stored per printing: Black & Gold is 1st Edition only (David, 2026-11-30)
    if printing == "Black & Gold foil" and "1st Edition" in eds:
        # A set 16/17 "Black & Gold ... Unlimited" can't be right as written: most likely the regular Super Rare
        # mislabeled. Hold it for David's review so it stays out of prices (David, 2026-11-30).
        if re.search(r"\bUNLIMITED\b|\bUNL\b", t):
            return UNKNOWN, False
        return "1st Edition", False
    if re.search(r"\b1ST\b|FIRST\s+ED", t) and "1st Edition" in eds:
        return "1st Edition", False
    if re.search(r"\bUNLIMITED\b|\bUNL\b", t) and "Unlimited" in eds:
        return "Unlimited", False
    if set_of(card) in FIRST_DEFAULT_SETS and "1st Edition" in eds:
        return "1st Edition", True
    if cfg.ASSUME_UNLIMITED_IF_NO_1ST and "Unlimited" in eds:
        return "Unlimited", True
    return UNKNOWN, False



# Item-detail names that can carry the edition or foil (A05, 2026-12-01). Other details (set, character, language,
# grade, cert) are left out so a word in them can't be misread as a version.
SPEC_NAMES = re.compile(r"edition|feature|finish|foil|print|variant|variety|attribute|rarity|special", re.I)


def version_from_specs(specs, card):
    """(edition, printing) read from a listing's eBay item details ({name: value}), each None when they don't say.
    Same rules as the title readers, but nothing is assumed: only a version the details actually name counts.
    PSA cert fields (Brand / Variety) can be passed the same way."""
    text = " ".join(str(v) for k, v in (specs or {}).items() if v and SPEC_NAMES.search(k or ""))
    if not text.strip():
        return None, None
    printing = None
    if len(card.get("printings") or []) > 1:
        p, assumed = parse_printing(text, card)
        if p != UNKNOWN and not assumed:
            printing = p
    edition = None
    if len([e for e in (card.get("editions") or []) if e]) > 1:
        e, assumed = parse_edition(text, card, printing or "")
        if e != UNKNOWN and not assumed:
            edition = e
    return edition, printing

def counts_as_sale_price(sale):
    """A02: does this sale's price go into estimates, ranges and price lists? Only the price bases in
    settings.SALE_PRICE_BASES count (David, 2026-11-29: final sales, accepted offers with a known amount, and sales
    David entered by hand). Asking prices ("listed") and anything unconfirmed stay out. The SQL twin is
    public.sale_price_counts() in db/049_trust_prices.sql; keep the two lists the same."""
    return (sale.get("price_basis") or "") in cfg.SALE_PRICE_BASES and (sale.get("price") or 0) > 0


def sale_key(external_id):
    """A04: one key per real eBay sale, whatever path recorded it. 'ebay:v1|123|0', 'ebay:123' and
    'ebay:v1|123' are the same listing; a multi-variation listing keeps its variation id
    ('ebay:v1|123|456'), since each variation is its own sale. None for sales with no eBay id."""
    if not external_id:
        return None
    if not external_id.startswith("ebay:"):
        return external_id
    parts = external_id[5:].split("|")
    if parts[0] == "v1":
        parts = parts[1:]
    item = parts[0] if parts else ""
    var = parts[1] if len(parts) > 1 and parts[1] not in ("", "0") else ""
    return f"ebay:{item}" + (f"|{var}" if var else "")


def to_listing(it, matcher, seen_iso, big=lambda u: u):
    """A03: an eBay Browse item summary -> a `listings` row, or None if it isn't one clear single card.
    The site's price sweep and the scanner's 1-minute feed both build rows here, so a listing saved by
    either one has the same card, version, grade and condition."""
    title = it.get("title", "")
    if skip_title(title):
        return None
    hit = matcher.match(title, cfg.LOT_WORDS, allow_bare=True)
    if not hit or hit[1] < cfg.MIN_CONFIDENCE:
        return None
    card, conf, reason, printing_m, _ = hit
    printing, ap = parse_printing(title, card, printing_m)
    edition, ae = parse_edition(title, card, printing)
    grader, grade = parse_grade(title)
    opts = it.get("buyingOptions") or []
    auction = "AUCTION" in opts
    price = (it.get("currentBidPrice") if auction else it.get("price")) or it.get("price") or {}
    if price.get("currency", "USD") != "USD":
        return None
    cond, csrc = it.get("_condition") or parse_condition(title)
    notes = [reason] + ([f"assumed {printing}"] if ap else []) + ([f"assumed {edition}"] if ae else [])
    return {"external_id": f"ebay:{it['itemId']}", "card_id": card["id"], "title": title,
            "price": float(price.get("value") or 0), "currency": "USD", "grader": grader, "grade": grade,
            "printing": printing, "edition": edition, "kind": "AUCTION" if auction else "FIXED_PRICE",
            "bids": it.get("bidCount") or 0, "best_offer": "BEST_OFFER" in opts,
            "ends_at": it.get("itemEndDate"), "source": "eBay", "url": it.get("itemWebUrl"),
            "image_url": big((it.get("image") or {}).get("imageUrl")) or None,
            "confidence": conf, "match_reason": ", ".join(notes), "seen_at": seen_iso, "state": "active",
            "condition": cond, "condition_source": csrc}


def skip_title(title):
    t = " " + title.lower() + " "
    return any(w in t for w in cfg.SALES_SKIP_WORDS)


def _dt(s):
    if isinstance(s, datetime):
        return s
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def settle(listing, ebay=None, now=None):
    """Decide what an ended listing counts as.

    listing: a listings row (kind, price, bids, ends_at, seen_at, confidence, printing, edition, best_offer)
    ebay: eBay's own record of the finished listing if we could look it up
          {"sold": bool, "price": float, "qty_sold": int, "best_offer_accepted": bool|None} or None
    Returns (state, sale) where sale is None or the fields for a sales row.
    """
    now = now or datetime.now(timezone.utc)
    ends = _dt(listing["ends_at"]) if listing.get("ends_at") else None
    sale = None
    if ebay is not None:
        if not ebay.get("sold"):
            return "unsold", None
        price, basis = ebay.get("price"), "final"
        stype = "auction" if listing.get("kind") == "AUCTION" else "buy_it_now"
        if ebay.get("best_offer_accepted"):
            stype, basis = "best_offer", "listed"   # eBay hides the accepted offer amount
        sale = {"price": price, "sale_type": stype, "price_basis": basis, "sold_at": (ends or now).isoformat()}
    elif listing.get("kind") == "AUCTION":
        if not listing.get("bids"):
            return "unsold", None
        sale = {"price": listing["price"], "sale_type": "auction", "price_basis": "last_seen_bid",
                "sold_at": (ends or now).isoformat()}
    else:
        # C04 (2026-11-29): a Buy It Now that ended or disappeared without eBay saying it sold may have been
        # pulled, relisted or ended unsold. Ended is not sold: no sale row, the listing is just marked "gone".
        return "gone", None
    ok = cfg.SALES_AUTO_APPROVE_CONFIDENCE is not None \
        and (listing.get("confidence") or 0) >= cfg.SALES_AUTO_APPROVE_CONFIDENCE \
        and UNKNOWN not in (listing.get("printing"), listing.get("edition")) \
        and sale["price_basis"] not in ("listed", "unconfirmed", "last_seen_bid")   # last seen bid: David reviews every one
    sale["status"] = "approved" if ok else "pending"
    return "sold", sale


# ---------------------------------------------------------------- condition (raw cards)
CONDITIONS = ["NM", "LP", "MP", "HP", "DMG"]          # best to worst
COND_RE = [  # PLACEHOLDER mapping for David to check: VLP / Excellent count as LP, Poor as HP
    ("DMG", r"\bDMG\b|\bDAMAGED?\b|\bCREASED?\b"),
    ("HP", r"\bHP\b|HEAVILY?\s*PLAYED|\bHEAVY\s*PLAY|\bPOOR\b"),
    ("MP", r"\bMP\b|MODERATELY?\s*PLAYED|\bMODERATE\s*PLAY|\bVERY\s*GOOD\b"),
    ("LP", r"\bV?LP\b|\bSP\b|LIGHTLY?\s*PLAYED|\bLIGHT\s*PLAY|SLIGHTLY\s*PLAYED|\bEXCELLENT\b|\bEX\b"),
    ("NM", r"\bNM(\s*/\s*M|-?MT)?\b|NEAR\s*MINT|\bMINT\b|\bM/NM\b|PACK\s*FRESH"),
]
# eBay condition descriptor 40001 (ungraded card condition) value ids
EBAY_COND = {"400010": "NM", "400011": "LP", "400015": "LP", "400012": "MP", "400016": "MP",
             "400013": "HP", "400017": "HP"}


def conditions_in(text):
    t = (text or "").upper()
    return [c for c, pat in COND_RE if re.search(pat, t)]


def parse_condition(title, ebay_value_id=None, description=""):
    """(condition, source) for a raw card. Title first (seller wrote it for this card), then the
    seller's eBay condition field, then the description only if it names exactly one condition.
    Several conditions in one place ("LP-NM") count as the worst of them."""
    if parse_grade(title)[0] != "Raw":
        return "", "graded"
    found = conditions_in(re.sub(r"\b(PSA|BGS|CGC|SGC|TAG)\s*(GEM\s*)?MINT\b", " ", title.upper()))
    if found:
        return found[0] if len(found) == 1 else max(found, key=CONDITIONS.index), "title"
    if CONTENDER.search(title.upper()):
        return "NM", "title"
    if ebay_value_id in EBAY_COND:
        return EBAY_COND[ebay_value_id], "ebay"
    found = conditions_in(description)
    if len(found) == 1:
        return found[0], "description"
    return UNKNOWN, ""


KEEP_COND = ("david", "hub")      # David's own picks are never overwritten


def condition_scan(sale, got):
    """Fill a raw sale's condition from eBay's lookup (GetItem summary) and flag a title/eBay disagreement.
    David (Dec 6 2026): every listing has eBay's Condition field, so a raw sale should never need a hand entry.
    The title still beats the field, but when they disagree the sale gets a note so he can check it.
    Returns the changes for the sale row ({} when nothing changes). Pure, so it can be tested."""
    s = (got or {}).get("summary") or {}
    if "_ebay_cond" not in s:
        return {}                                     # no eBay answer: leave it for another run
    upd = {"ebay_cond": s["_ebay_cond"]}
    if (sale.get("grader") or "") not in ("", "Raw") or sale.get("condition_source") == "graded":
        return upd                                    # slabs have a grade, not a condition
    cond, src = sale.get("condition"), sale.get("condition_source") or ""
    new = s.get("_condition")
    if src not in KEEP_COND and cond in (None, "", UNKNOWN) and new and new[0] not in ("", UNKNOWN):
        cond, src = new
        upd["condition"], upd["condition_source"] = cond, src
    eb = s["_ebay_cond"]
    if eb and cond and cond != UNKNOWN and src not in ("ebay",) and cond != eb:
        who = {"title": "Title", "description": "Description", "david": "Your pick", "hub": "Your pick"}.get(src, "Condition")
        note = f"condition check: {who} says {cond}, eBay's condition field says {eb}"
        if note not in (sale.get("match_reason") or ""):
            upd["match_reason"] = " · ".join(x for x in (sale.get("match_reason"), note) if x)
    return upd
