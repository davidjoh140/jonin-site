"""Find the card's 4 corners in each photo waiting to be cut, so the Hub cutter opens already lined up (db/088).

The Hub can't load images from other sites, so it can't do this itself. Here we know which card each photo is
(sale_scan_queue.card_id) and have a clean scan of it (scans table). We match the photo to the scan (ORB
features + RANSAC homography, SIFT if ORB is unsure) and map the scan's corners into the photo. This beats edge
finding because Naruto cards have a printed frame just inside the edge that edge finders mistake for the card.

    python pipeline/autocut_match.py            # up to PER_RUN waiting photos
    python pipeline/autocut_match.py --all      # every waiting photo (backfill)

Stores corners as fractions of the photo's width/height. No match -> auto_quad null, the cutter uses its own
edge finder. No AI, no Claude usage.
"""
import base64
import sys

import cv2
import numpy as np
import requests

import supa

PER_RUN = 150          # PLACEHOLDER
MIN_INLIERS = 40       # PLACEHOLDER: fewer agreeing points than this = not trusted
REF_H = 700            # scan is matched at this height
PHOTO_MAX = 1000       # photo is matched at most this size


def decode(buf):
    return cv2.imdecode(np.frombuffer(buf, np.uint8), cv2.IMREAD_COLOR)


def _prep(img, max_side=None, height=None):
    h, w = img.shape[:2]
    k = height / h if height else min(1.0, max_side / max(h, w))
    g = cv2.cvtColor(cv2.resize(img, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
    return cv2.createCLAHE(2.0, (8, 8)).apply(g), k


def _shape_ok(q, w, h):
    """card-shaped (63x88, mild perspective), convex, inside the photo and not tiny"""
    q = np.asarray(q, np.float64)
    if not cv2.isContourConvex(q.astype(np.float32).reshape(-1, 1, 2)):
        return False
    side = [np.linalg.norm(q[(i + 1) % 4] - q[i]) for i in range(4)]
    if min(side) < 20:
        return False
    wd, ht = (side[0] + side[2]) / 2, (side[1] + side[3]) / 2
    ar = wd / ht if ht else 0
    par = min(side[0], side[2]) / max(side[0], side[2]) * min(side[1], side[3]) / max(side[1], side[3])
    inside = all(-.08 * w <= x <= 1.08 * w and -.08 * h <= y <= 1.08 * h for x, y in q)
    area = cv2.contourArea(q.astype(np.float32)) / (w * h)
    return .6 < ar < .85 and par > .7 and inside and area > .02


def match_quad(photo, ref):
    """-> (corners in photo pixels TL,TR,BR,BL or None, inliers)"""
    p, k = _prep(photo, max_side=PHOTO_MAX)
    r, _ = _prep(ref, height=REF_H)
    best = (None, 0)
    for make, norm in ((lambda: cv2.ORB_create(4000, 1.2, 8, fastThreshold=10), cv2.NORM_HAMMING),
                       (lambda: cv2.SIFT_create(4000), cv2.NORM_L2)):
        det = make()
        kr, dr = det.detectAndCompute(r, None)
        kp, dp = det.detectAndCompute(p, None)
        if dr is None or dp is None or len(kr) < 10 or len(kp) < 10:
            continue
        pairs = cv2.BFMatcher(norm).knnMatch(dr, dp, k=2)
        good = [a for a, b in (x for x in pairs if len(x) == 2) if a.distance < .8 * b.distance]
        if len(good) < 12:
            continue
        src = np.float32([kr[m.queryIdx].pt for m in good])
        dst = np.float32([kp[m.trainIdx].pt for m in good])
        H, mask = cv2.findHomography(src, dst, cv2.RANSAC, 4.0, maxIters=5000, confidence=.999)
        if H is None:
            continue
        inl = int(mask.sum())
        rw, rh = r.shape[1], r.shape[0]
        q = cv2.perspectiveTransform(np.float32([[[0, 0]], [[rw, 0]], [[rw, rh]], [[0, rh]]]), H).reshape(4, 2) / k
        if inl >= MIN_INLIERS and _shape_ok(q, photo.shape[1], photo.shape[0]):
            return q.tolist(), inl
        best = (None, max(best[1], inl))
    return best


def scan_url(u):
    if u.startswith("storage:"):
        bucket, _, path = u[len("storage:"):].partition("/")
        return supa.public_url(bucket, path)
    return u


def ref_scans(card_ids):
    """card_id -> list of scan urls to try, best first (the card's own Normal scan, then any public scan)"""
    out, rows, card_ids = {}, [], list(card_ids)
    for i in range(0, len(card_ids), 80):
        ids = ",".join(f'"{c}"' for c in card_ids[i:i + 80])
        rows += supa.select("scans", {"select": "card_id,printing,image_url,source,public,created_at",
                                      "card_id": f"in.({ids})", "public": "eq.true"})

    def rank(s):
        u = s["image_url"] or ""
        return (s["printing"] != "Normal", not u.startswith("storage:scans/ci/"), "img.jonin.cards" not in u)
    for s in sorted(rows, key=lambda s: (rank(s), s["created_at"] or ""), reverse=False):
        if s["image_url"] and (s["image_url"].startswith("storage:") or s["image_url"].startswith("https://")):
            out.setdefault(s["card_id"], [])
            if scan_url(s["image_url"]) not in out[s["card_id"]]:
                out[s["card_id"]].append(scan_url(s["image_url"]))
    return out


def get(url):
    r = requests.get(url, headers={"User-Agent": "jonin-cards/1.0"}, timeout=30)
    r.raise_for_status()
    return r.content


def main(all_rows=False):
    with supa.Run("autocut_match") as run:
        todo = supa.select("sale_scan_queue", {"select": "sale_id,card_id", "status": "eq.fetched",
                                               "auto_quad_at": "is.null", "order": "created_at"})
        if not all_rows:
            todo = todo[:PER_RUN]
        refs = ref_scans(sorted({t["card_id"] for t in todo})) if todo else {}
        cache, matched, missed, noref = {}, 0, 0, 0
        for t in todo:
            q, inl = None, 0
            try:
                row = supa.select("sale_scan_queue", {"select": "photo_b64", "sale_id": f"eq.{t['sale_id']}"})
                photo = decode(base64.b64decode((row[0] or {}).get("photo_b64") or "")) if row else None
                if photo is None:
                    raise ValueError("no photo")
                urls = refs.get(t["card_id"], [])
                if not urls:
                    noref += 1
                for u in urls[:2]:
                    if u not in cache:
                        try:
                            cache[u] = decode(get(u))
                        except Exception as e:
                            print("scan fetch failed", u, e)
                            cache[u] = None
                    if cache[u] is None:
                        continue
                    q, n = match_quad(photo, cache[u])
                    inl = max(inl, n)
                    if q:
                        break
            except Exception as e:
                print(t["sale_id"], "error", e)
            h, w = (photo.shape[:2] if photo is not None else (1, 1))
            norm = [[round(x / w, 5), round(y / h, 5)] for x, y in q] if q else None
            supa.update("sale_scan_queue", {"sale_id": t["sale_id"]},
                        {"auto_quad": norm, "auto_quad_inliers": inl, "auto_quad_at": "now()"})
            matched += bool(q)
            missed += not q
            print(t["sale_id"], t["card_id"], "matched" if q else "no match", inl)
        run.stats.update(rows=len(todo), matched=matched, missed=missed, no_scan=noref)
        print(run.stats)


if __name__ == "__main__":
    main("--all" in sys.argv)
