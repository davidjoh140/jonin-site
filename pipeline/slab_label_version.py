"""Foil and edition of sold slabs, read from the slab label in the sale's photo (David, Dec 22 2026: "yes").

Many slab titles leave out the foil or "1st Edition", so the collectors assume Normal / Unlimited, and the sale lands on
the wrong version. The label usually says it ("1ST EDITION-DIAMOND FOIL"). For each graded sale with an eBay photo, once:
  1. Read the label in the photo with tesseract (free, on GitHub Actions, no AI, no PSA calls).
  2. Trust it only when the same reading also shows this card's number, so another card's label is never used.
  3. Set the foil / edition the label names. Only what the label SAYS counts: a label with no foil word changes nothing,
     because a blurry photo looks the same as "not a foil". A version the title itself names is never overwritten.
The old version is kept in match_reason ("slab label read (was Normal/Unlimited)"). Each sale is looked at once
(sales.label_checked_at, db/157). Runs hourly after the photo match (photo-match-cardladder.yml).

Env: SUPABASE_URL, SUPABASE_SERVICE_KEY.
"""
import io
import re
from datetime import datetime, timezone

import requests

import prices
import supa

BATCH = 60            # PLACEHOLDER: photos per run (about 5 seconds each)
UA = {"User-Agent": "Mozilla/5.0 (jonin.cards slab label)"}

# OCR mixes up 1/I/L and 0/O, so the words are matched loosely.
FOILS = [(r"D[I1L|]AM[O0Q]N[DO]", "Diamond foil"), (r"\bWAV[YV]\b", "Wavy foil"), (r"\bPR[I1L|]SM\b", "Prism foil"),
         (r"\bSP[I1L|]RAL\b", "Spiral foil"), (r"BLACK\W{0,3}(?:&|AND)?\W{0,3}G[O0]LD", "Black & Gold foil")]
ANY_FOIL = re.compile(r"\bF[O0Q][I1L|]L\b")
FIRST = re.compile(r"(?:\b|(?<=\W))[1I|L]\s?ST\s?ED(?:\b|[I1L|]T)", re.I)
UNLIMITED = re.compile(r"\bUNL[I1L|]M[I1L|]TED\b")


def digits(number):
    """The number part of a card number: 'N-US-023' -> '023'."""
    m = re.search(r"\d+", number or "")
    return m.group(0) if m else ""


def shows_number(text, number):
    d = digits(number)
    if not d:
        return False
    t = re.sub(r"(?<=[\dA-Z#])[OQ](?=\d)|(?<=\d)[OQ]", "0", text.upper())
    return bool(re.search(rf"(?<!\d)0*{d.lstrip('0') or '0'}(?!\d)", t))


def read_version(text, card):
    """(printing, edition) the label names, each None when it doesn't say or the card doesn't come that way."""
    t = re.sub(r"\s+", " ", (text or "").upper())
    if not shows_number(t, card.get("number")):
        return None, None
    prints = [p for p in card.get("printings") or [] if p]
    eds = [e for e in card.get("editions") or [] if e]
    named = {p for rx, p in FOILS if re.search(rx, t)}
    printing = None
    if len(prints) > 1:
        ok = [p for p in named if p in prints]
        if len(ok) == 1 and len(named) == 1:
            printing = ok[0]
        elif not named and ANY_FOIL.search(t):
            foils = [p for p in prints if "foil" in p.lower() and "no foil" not in p.lower()]
            printing = foils[0] if len(foils) == 1 else None      # just "FOIL": only when the card has one foil
    edition = None
    if len(eds) > 1:
        first, unl = bool(FIRST.search(t)), bool(UNLIMITED.search(t))
        if first != unl:
            edition = "1st Edition" if first else "Unlimited"
            edition = edition if edition in eds else None
    return printing, edition


def fetch(url):
    from PIL import Image
    big = re.sub(r"/s-l\d+\.", "/s-l1600.", url)
    r = requests.get(big, headers=UA, timeout=30)
    r.raise_for_status()
    return Image.open(io.BytesIO(r.content)).convert("RGB")


def label_texts(im):
    """Readings of the label area, best guess first: the top of the photo, enlarged, in plain and high-contrast grey."""
    import cv2
    import numpy as np
    import pytesseract
    a = np.array(im)
    h, w = a.shape[:2]
    for frac in (0.34, 0.55):
        part = cv2.cvtColor(a[: int(h * frac)], cv2.COLOR_RGB2GRAY)
        k = max(1.0, 2000 / w)
        part = cv2.resize(part, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
        yield pytesseract.image_to_string(part, config="--psm 11")
        yield pytesseract.image_to_string(cv2.createCLAHE(3.0, (8, 8)).apply(part), config="--psm 6")


def read_photo(url, card):
    """Every reading that shows the card's number is put together; readings that disagree count as unreadable."""
    ps, es, seen = set(), set(), False
    for text in label_texts(fetch(url)):
        if not shows_number(text, card.get("number")):
            continue
        seen = True
        p, e = read_version(text, card)
        ps |= {p} - {None}
        es |= {e} - {None}
    return (ps.pop() if len(ps) == 1 else None, es.pop() if len(es) == 1 else None, seen)


TITLE_FOIL = re.compile(r"\b(FOIL|HOLO|HOLOGRAPHIC|DIAMOND|WAV[EY]|PRISM|SPIRAL|CHECKERED|FLAT)\b|BLACK\W*(AND\W*)?GOLD")
TITLE_EDITION = re.compile(r"\bUNL(IMITED)?\b|\b1ST\s*(ED|PRINT)|\bFIRST\s*ED")


def change(sale, card, printing, edition):
    """What to update. A foil or edition the title itself names is never overwritten (the seller may be pointing out a
    label error); the card's own name doesn't count ("Water Shock Wave" is not a wavy foil)."""
    title = prices.strip_card_name((sale.get("title") or "").upper(), card)
    upd = {}
    if printing and printing != sale.get("printing") and not TITLE_FOIL.search(title):
        upd["printing"] = printing
    if edition and edition != sale.get("edition") and not TITLE_EDITION.search(title):
        upd["edition"] = edition
    if upd:
        was = f"{sale.get('printing') or '?'}/{sale.get('edition') or '?'}"
        upd["match_reason"] = f"{sale.get('match_reason') or ''}, slab label read (was {was})".lstrip(", ")
    return upd


def main():
    with supa.Run("slab_label_version") as run:
        stats = run.stats = {"todo": 0, "read": 0, "changed": 0, "unreadable": 0, "photo_failed": 0}
        cards = {c["id"]: c for c in supa.select("cards", {"select": "id,name,number,printings,editions"})}
        todo = supa.select("sales", {"select": "id,card_id,title,printing,edition,match_reason,image_url",
                                     "status": "in.(approved,pending)", "grader": "in.(PSA,BGS,CGC,SGC)",
                                     "label_checked_at": "is.null", "card_id": "not.is.null",
                                     "image_url": "like.https://i.ebayimg.com/*",
                                     "order": "created_at.desc"})
        # Cards that come one way only have nothing to read.
        todo = [s for s in todo if (c := cards.get(s["card_id"])) and (len(c.get("printings") or []) > 1 or len(c.get("editions") or []) > 1)][:BATCH]
        stats["todo"] = len(todo)
        for s in todo:
            upd = {"label_checked_at": datetime.now(timezone.utc).isoformat()}
            try:
                p, e, seen = read_photo(s["image_url"], cards[s["card_id"]])
            except (requests.RequestException, OSError) as err:
                print("photo failed", s["id"], err)
                stats["photo_failed"] += 1
                p = e = seen = None
            else:
                stats["read" if seen else "unreadable"] += 1
            ch = change(s, cards[s["card_id"]], p, e)
            if ch:
                stats["changed"] += 1
                print(s["id"], s["card_id"], s["printing"], s["edition"], "->", ch)
            supa.update("sales", {"id": s["id"]}, {**upd, **ch})
        if stats["changed"]:
            stats["ranges"] = supa.rpc("refresh_price_ranges")


if __name__ == "__main__":
    main()
