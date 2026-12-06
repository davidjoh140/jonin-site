"""Card Ladder sales with no usable card number in the title, matched by photo (David, Dec 1 2026; db/072).

For each `cardladder_raw` row skipped as "no single-card match" that has a photo:
  1. Slabs: read the label with tesseract and match title + label text with the same Matcher as eBay sales
     (a PSA label carries the card number, e.g. "#N1250 SASUKE UCHIHA").
  2. Otherwise: compare the photo to Jonin's card images for the cards whose name is in the title (ORB features),
     and take the best one only if it clearly beats the next.
A guess goes into `sales` as PENDING (never approved here) with the photo, so David can OK or veto it in the Buying Desk.
Confidence is capped below auto_approve_sales()'s 0.90, so a photo guess always waits for David.
No AI: tesseract + OpenCV, on GitHub Actions.

Env: SUPABASE_URL, SUPABASE_SERVICE_KEY.
"""
import io
import re
from datetime import datetime, timezone

import requests

import ebay_check
import prices
import supa
from import_cardladder import NOT_CARD_NUM, SOLD_HOUR_UTC, TYPES, external_id, platform, same_day_key
from match import GAME_PHRASES, Matcher, words
from settings import LOT_WORDS

BATCH = 300                 # PLACEHOLDER: rows per run
MAX_CONF = 0.85             # below auto_approve_sales()'s 0.90: photo guesses always wait for David
MAX_CANDIDATES = 80         # PLACEHOLDER: skip the image comparison when the title names too many cards
MIN_GOOD = 25               # PLACEHOLDER: ORB good matches the best card needs
MIN_MARGIN = 1.5            # PLACEHOLDER: best must beat second-best by this factor
NOTE = "Card Ladder photo match (needs David's OK)"
UA = {"User-Agent": "Mozilla/5.0 (jonin.cards photo match)"}


def big_photo(url):
    """eBay serves the same photo bigger: s-l400 -> s-l1600 (better for reading labels)."""
    return re.sub(r"/s-l\d+\.", "/s-l1600.", url) if "ebayimg.com" in url else url


def fetch_image(url, cache=None):
    """URL -> grayscale numpy array (or None)."""
    import numpy as np
    from PIL import Image
    if cache is not None and url in cache:
        return cache[url]
    try:
        r = requests.get(url, headers=UA, timeout=30)
        r.raise_for_status()
        im = Image.open(io.BytesIO(r.content)).convert("L")
        if max(im.size) > 1200:
            im.thumbnail((1200, 1200))
        arr = np.array(im)
    except Exception:
        arr = None
    if cache is not None:
        cache[url] = arr
    return arr


def label_text(gray):
    """Tesseract text of the photo, mostly for slab labels: whole photo plus its top third, enlarged."""
    import cv2
    import pytesseract
    out = []
    h = gray.shape[0]
    for part in (gray, gray[: max(1, h // 3)]):
        big = cv2.resize(part, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
        big = cv2.threshold(big, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]
        out.append(pytesseract.image_to_string(big, config="--psm 6"))
    return " ".join(out)


def match_by_label(title, ocr, matcher):
    """Title + label text through the Matcher. The card number must come from the label (the title had none)."""
    text = NOT_CARD_NUM.sub(" ", (title + " " + re.sub(r"[^\w#&:/.' -]+", " ", ocr)).upper())
    hit = matcher.match(text, LOT_WORDS, allow_bare=False)
    if not hit or hit[1] < 0.75:
        return None
    return hit[0], f"photo: label read {hit[0]['number']} ({hit[2]})", hit[1]


def candidates(title, cards):
    """Cards whose whole name is in the title ("Kakashi Hatake" -> every Kakashi Hatake card)."""
    tw = set(words(GAME_PHRASES.sub(" ", " " + title.upper() + " ")))
    return [c for c in cards if (nw := words(c["name"])) and all(w in tw for w in nw)]


def orb_features(gray):
    import cv2
    orb = cv2.ORB_create(nfeatures=1000)
    return orb.detectAndCompute(gray, None)[1]


def good_matches(d1, d2):
    import cv2
    if d1 is None or d2 is None or len(d1) < 2 or len(d2) < 2:
        return 0
    bf = cv2.BFMatcher(cv2.NORM_HAMMING)
    pairs = bf.knnMatch(d1, d2, k=2)
    return sum(1 for p in pairs if len(p) == 2 and p[0].distance < 0.75 * p[1].distance)


def match_by_picture(gray, cands, card_img, img_cache, feat_cache):
    """Best-looking candidate, only if it clearly beats the next one."""
    d = orb_features(gray)
    scores = []
    for c in cands:
        url = card_img.get(c["id"])
        if not url:
            continue
        if c["id"] not in feat_cache:
            ref = fetch_image(url, img_cache)
            feat_cache[c["id"]] = orb_features(ref) if ref is not None else None
        scores.append((good_matches(d, feat_cache[c["id"]]), c))
    if not scores:
        return None
    scores.sort(key=lambda x: x[0], reverse=True)
    best, card = scores[0]
    second = scores[1][0] if len(scores) > 1 else 0
    if best < MIN_GOOD or best < MIN_MARGIN * max(second, 1):
        return None
    conf = min(MAX_CONF, 0.5 + best / 400)
    return card, f"photo: looks like {card['number']} ({best} matching points vs {second} for the next card)", conf


def to_pending_sale(raw, card, reason, conf, ocr, cards_by_id):
    title = raw["title"]
    text = title + " " + (ocr or "")
    printing, _ = prices.parse_printing(title, card, "")
    edition, _ = prices.parse_edition(title, card, printing)
    if edition in ("", "?") and prices.default_edition(card):
        edition = prices.default_edition(card)   # no edition named: 1st in sets 13-25, else Unlimited (David)
    grader, grade = prices.parse_grade(title)
    if grader == "Raw" and ocr:
        grader, grade = prices.parse_grade(text)   # the slab label can carry the grade the title left out
    st, basis = TYPES.get(raw.get("sale_type") or "", ("buy_it_now", "final"))
    sold = datetime.fromisoformat(raw["sold_on"]).replace(hour=SOLD_HOUR_UTC, tzinfo=timezone.utc)
    ebay = raw["item_id"].isdigit()
    return {"external_id": external_id(raw), "card_id": card["id"], "title": title, "price": float(raw["price"]),
            "currency": "USD", "grader": grader, "grade": grade, "printing": printing or "?", "edition": edition or "?",
            "sold_at": sold.isoformat(), "source": "eBay" if ebay else platform(raw.get("source")),
            "url": f"https://www.ebay.com/itm/{raw['item_id']}" if ebay else None, "image_url": big_photo(raw["image_url"]),
            "sale_type": st, "price_basis": basis, "confidence": round(min(conf, MAX_CONF), 2),
            "match_reason": reason + ", via Card Ladder", "status": "pending", "review_note": NOTE}


def main():
    with supa.Run("photo_match_cardladder") as run:
        stats = run.stats = {"todo": 0, "label": 0, "picture": 0, "no_match": 0, "no_photo": 0, "duplicate": 0}
        todo = supa.select("cardladder_raw", {"select": "*", "result": "eq.skipped: no single-card match",
                                              "image_url": "not.is.null", "photo_checked_at": "is.null",
                                              "order": "sold_on.desc", "limit": str(BATCH)})
        stats["todo"] = len(todo)
        if not todo:
            return
        import json
        from pathlib import Path
        pub = json.loads((Path(__file__).resolve().parent.parent / "public" / "cards.json").read_text())
        card_img = {f"{c['s']}:{c['n']}": c.get("img") for c in pub["cards"]}
        cards = supa.select("cards")
        by_id = {c["id"]: c for c in cards}
        matcher = Matcher(cards, supa.select("sets"))
        existing = supa.select("sales", {"select": "external_id,card_id,printing,edition,grader,grade,price,sold_at,status"})
        known = {prices.sale_key(r.get("external_id")) for r in existing}
        same_day = {same_day_key(r) for r in existing if r.get("status") != "rejected"}
        img_cache, feat_cache = {}, {}
        now = datetime.now(timezone.utc).isoformat()
        utok = ebay_check.user_token_or_none()
        for raw in todo:
            result, title = None, raw["title"]
            if prices.skip_title(title) or any(f" {w} " in f" {title.lower()} " for w in LOT_WORDS):
                result = "skipped: lot or not a card"
            elif prices.sale_key(external_id(raw)) in known:
                result = "duplicate"
                stats["duplicate"] += 1
            else:
                gray = fetch_image(big_photo(raw["image_url"]))
                if gray is None:
                    result = "no photo"
                    stats["no_photo"] += 1
                else:
                    ocr, hit, how = "", None, ""
                    slab = prices.parse_grade(title)[0] != "Raw" or re.search(r"\b(PSA|BGS|CGC|SLAB|GRADED)\b", title.upper())
                    if slab:
                        ocr = label_text(gray)
                        hit, how = match_by_label(title, ocr, matcher), "label"
                    if not hit:
                        cands = candidates(title, cards)
                        if 0 < len(cands) <= MAX_CANDIDATES:
                            hit, how = match_by_picture(gray, cands, card_img, img_cache, feat_cache), "picture"
                    if not hit:
                        result = "no match"
                        stats["no_match"] += 1
                    else:
                        card, reason, conf = hit
                        sale = to_pending_sale(raw, card, reason, conf, ocr, by_id)
                        gate = None
                        if same_day_key(sale) in same_day:
                            result = "duplicate (same card, version, price and day)"
                            stats["duplicate"] += 1
                        elif sale["source"] == "eBay" and (gate := ebay_check.card_ladder_gate(
                                utok, sale["external_id"], raw["sold_on"], sale=sale)):
                            if gate == "retry":                # eBay didn't answer: look again next run
                                stats["ebay_retry"] = stats.get("ebay_retry", 0) + 1
                                continue
                            result = gate
                            stats["ebay_not_sold"] = stats.get("ebay_not_sold", 0) + 1
                        else:
                            if sale["source"] == "eBay":
                                sale["ebay_check"], sale["ebay_checked_at"] = "sold", now
                            try:
                                got = supa.insert("sales", [sale], ignore_duplicates=True)
                            except requests.HTTPError as e:
                                if e.response is None or e.response.status_code != 409:
                                    raise
                                got = []
                            if got:
                                result = f"pending #{got[0]['id']}: {reason}"[:300]
                                stats[how] += 1
                                known.add(prices.sale_key(sale["external_id"]))
                                same_day.add(same_day_key(sale))
                            else:
                                result = "duplicate"
                                stats["duplicate"] += 1
            supa.update("cardladder_raw", {"item_id": raw["item_id"]}, {"photo_checked_at": now, "photo_result": result})


if __name__ == "__main__":
    main()
