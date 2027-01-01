"""Keep listings that look like one English Bandai Naruto card but match nothing in our card list (David, Jan 1 2027).

They used to be dropped, so a missing card (a full art promo, a reprint) never surfaced. Now they go to
unmatched_listings (db/164); the unmatched_cards view groups them by card number for review. Never touches prices."""
import re

import match
import prices
import settings as cfg

# PLACEHOLDER: words that say it is this game. "Naruto" alone is mostly figures and other card games.
GAME = re.compile(r"\bNARUTO\s+(SHIPPUDEN\s+)?(CCG|TCG)\b|\bBANDAI\b.*\bNARUTO\b|\bNARUTO\b.*\bBANDAI\b")
NOT_OURS = re.compile(r"\b(MIRACLE|DATA\s*CARDDASS|BANDAI\s*NAMCO|FIGURES?|FIGUARTS|GASHAPON|STICKERS?|WAFER|SHOKUGAN|POSTER|PLUSH|KEYCHAIN"
                      r"|NRSA|NREA|KONOHA\s+SHIDO|CHAKRA\s+CARD|BOOSTERS?|BOX|PACKS?\s+SEALED|SEALED\s+PACKS?|STARTER\s+SET)\b")
MAX_PER_RUN = 500        # PLACEHOLDER


def number(title):
    """'N-912', or the bare '1439', or ''. Years and grades don't count."""
    t = match.norm_packs(title.upper())
    n = match.norm_num(t)
    if n:
        return n
    for m in match.DIGIT_TOKEN.finditer(t):
        if not 1990 <= int(m.group(1)) <= 2030 and not re.search(r"(PSA|BGS|CGC|TAG|POP|MINT|MT)\s*$", t[:m.start()]):
            return m.group(1).zfill(3)
    return ""


def row(it, seen_iso):
    """An unmatched_listings row, or None when the listing isn't clearly one card of this game."""
    title = it.get("title") or ""
    t = f" {title.upper()} "
    if not GAME.search(t) or NOT_OURS.search(t) or prices.skip_title(title) or match.NOT_A_CARD.search(t) \
            or match.OTHER_LANG.search(t) or match.OTHER_GAME.search(t) or match.OTHER_GAME_CODE.search(t) \
            or any(f" {w.upper()} " in t or (" " in w and w.upper() in t) for w in cfg.LOT_WORDS):
        return None
    if len({match._fmt(m) for m in match.NUM_RE.finditer(t)}) > 1:
        return None
    num = number(title)
    if not num:
        return None                      # nothing to look the card up by
    p = it.get("currentBidPrice") or it.get("price") or {}
    return {"external_id": f"ebay:{it['itemId']}", "title": title, "num": num, "reason": "no card with this number and name",
            "price": float(p.get("value") or 0), "url": it.get("itemWebUrl"),
            "image_url": (it.get("image") or {}).get("imageUrl"), "seen_at": seen_iso}
