"""Find the card's 4 corners in each photo waiting to be cut, so the Hub cutter opens already lined up (db/088).

The Hub can't load images from other sites, so it can't do this itself. Here we know which card each photo is
(sale_scan_queue.card_id) and have a clean scan of it (scans table). We match the photo to the scan (ORB
features + RANSAC homography, SIFT if ORB is unsure) and map the scan's corners into the photo. This beats edge
finding because Naruto cards have a printed frame just inside the edge that edge finders mistake for the card.

    python pipeline/autocut_match.py            # up to PER_RUN waiting photos
    python pipeline/autocut_match.py --all      # every waiting photo (backfill)

Stores corners as fractions of the photo's width/height. No match -> auto_quad null, the cutter uses its own
edge finder. Photos that are just the flat stock picture of the card (near pixel-identical to its Normal scan, so
no foil information) are skipped like David skips them: status skipped, error "auto-skip: stock image ...", so
they show in the Hub's Recent decisions and can be undone. No AI, no Claude usage.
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


# ---- edge finding, learned from David's own cuts (Dec 19: 626 Hub cuts recovered by matching each published scan
# back into its raw photo). David cuts at the card's real outer edge, then a hair inside it so no background shows.
# Everything below works in a flat "card frame": the photo warped so the matched card is 500x700 with a margin.
FRAME_M, FRAME_W, FRAME_H = 70, 500, 700
INNER_FRAME = {"L": 16, "R": 14, "T": 19, "B": None}  # printed frame line this far inside the edge (card px)
SEARCH = (-12, 10)      # look this far out (-) / in (+) from the matched edge for the real edge (card px)
NEAR_PRIOR = 1.0        # prefer edges close to the matched edge (score lost per 10 px)
# How far David cuts inside the real edge, measured per side (card px of 500x700). Median of his cuts.
DAVID_TRIM = {"L": 2.5, "R": 1.0, "T": 1.5, "B": 0.5}
EXTRA_TRIM = 1.0        # PLACEHOLDER (David's call): extra cut inward on every side, card px. 0 = his median cut;
#                         1 = background on ~4% of sides (vs 6%) but ~8% of sides cut >4px tighter than he would.


def _card_frame(photo, q):
    dst = np.float32([[FRAME_M, FRAME_M], [FRAME_M + FRAME_W, FRAME_M], [FRAME_M + FRAME_W, FRAME_M + FRAME_H],
                      [FRAME_M, FRAME_M + FRAME_H]])
    H = cv2.getPerspectiveTransform(np.float32(q), dst)
    img = cv2.warpPerspective(photo, H, (FRAME_W + 2 * FRAME_M, FRAME_H + 2 * FRAME_M), flags=cv2.INTER_AREA)
    return img, H


def _pick_edge(r, prof, side):
    """offset (card px, + = inward) of the real card edge: a strong edge near the matched one, best if the printed
    inner frame line sits the usual distance inside it"""
    p = prof / (prof.max() + 1e-6)
    pk = [j for j in range(1, len(p) - 1) if SEARCH[0] <= r[j] <= SEARCH[1] and p[j] >= p[j - 1]
          and p[j] >= p[j + 1] and p[j] >= .15]
    if not pk:
        return 0.0

    def score(j):
        s = p[j] - NEAR_PRIOR * abs(r[j]) / 10
        w = INNER_FRAME[side]
        if w and j + w < len(p):
            s += p[max(0, j + w - 2):j + w + 3].max()
        return s
    j = max(pk, key=score)
    y0, y1, y2 = p[j - 1], p[j], p[j + 1]
    den = y0 - 2 * y1 + y2
    return float(r[j] + (.5 * (y0 - y2) / den if den else 0))


def refine_quad(photo, q):
    """matched corners -> corners on David's cut line (real edge per side, small tilt allowed, trimmed inward)"""
    M, W, Hh = FRAME_M, FRAME_W, FRAME_H
    img, H = _card_frame(photo, q)
    g = cv2.GaussianBlur(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), (3, 3), 0).astype(np.float32)
    gx = np.abs(cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3))
    gy = np.abs(cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3))
    r = np.arange(-M + 5, M - 5)
    sides = {"L": (gx, lambda d, t: (M + d, t), (M + 120, M + Hh - 120)),
             "R": (gx, lambda d, t: (M + W - d, t), (M + 120, M + Hh - 120)),
             "T": (gy, lambda d, t: (t, M + d), (M + 80, M + W - 80)),
             "B": (gy, lambda d, t: (t, M + Hh - d), (M + 80, M + W - 80))}
    fit = {}
    for k, (gr, pos, (a, b)) in sides.items():
        ts = np.arange(a, b)
        X, Y = np.broadcast_arrays(*pos(r[None, :], ts[:, None]))
        d = _pick_edge(r, np.median(gr[Y, X], 0), k)
        pts = []
        for bi in range(12):            # small tilt: best edge in 12 bands along the side, then a line through them
            tt = ts[bi * len(ts) // 12:(bi + 1) * len(ts) // 12]
            dd = np.arange(d - 4, d + 4.01, .5)
            X, Y = np.broadcast_arrays(*pos(dd[None, :], tt[:, None]))
            X = np.clip(np.round(X).astype(int), 0, gr.shape[1] - 1)
            Y = np.clip(np.round(Y).astype(int), 0, gr.shape[0] - 1)
            pb = np.median(gr[Y, X], 0)
            j = int(np.argmax(pb))
            if 0 < j < len(dd) - 1 and pb[j] > 0:
                pts.append((tt.mean(), dd[j]))
        line = np.array([0.0, d])
        if len(pts) >= 5:
            pts = np.array(pts)
            A = np.polyfit(pts[:, 0], pts[:, 1], 1)
            res = np.abs(np.polyval(A, pts[:, 0]) - pts[:, 1])
            keep = res <= max(1.0, np.percentile(res, 75))
            A = np.polyfit(pts[keep, 0], pts[keep, 1], 1)
            if abs(A[0]) <= .02:
                line = A
        line[1] += DAVID_TRIM[k] + EXTRA_TRIM
        fit[k] = line
    L, R, T, B = fit["L"], fit["R"], fit["T"], fit["B"]
    xl = lambda y: M + L[0] * y + L[1]
    xr = lambda y: M + W - (R[0] * y + R[1])
    yt = lambda x: M + T[0] * x + T[1]
    yb = lambda x: M + Hh - (B[0] * x + B[1])

    def meet(fx, fy):
        x = y = 0.0
        for _ in range(20):
            x = fx(y)
            y = fy(x)
        return x, y
    cq = np.float32([meet(xl, yt), meet(xr, yt), meet(xr, yb), meet(xl, yb)])
    return cv2.perspectiveTransform(cq.reshape(-1, 1, 2), np.linalg.inv(H)).reshape(4, 2).tolist()


# ---- stock images: listing photos that are just the flat official picture of the card (no foil information).
# David skips these by hand; they come out near pixel-identical to the card's Normal scan (Dec 19 check: 113 of
# 150 skips mean diff <= 8, every used photo >= 17.7).
STOCK_DIFF = 10.0       # PLACEHOLDER: mean colour difference (0-255) to the Normal scan at or below this = stock
STOCK_NCC = .97         # PLACEHOLDER: and at least this similar in light/dark pattern


def stock_diff(photo, normal_scan):
    """-> (mean colour diff, correlation) between the photo's card and the card's Normal scan, or None"""
    sz = (250, 350)
    k = min(1.0, 900 / max(photo.shape[:2]))
    p = cv2.resize(photo, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    ref = cv2.resize(normal_scan, sz, interpolation=cv2.INTER_AREA)
    det = cv2.SIFT_create(3000)
    kr, dr = det.detectAndCompute(cv2.cvtColor(ref, cv2.COLOR_BGR2GRAY), None)
    kp, dp = det.detectAndCompute(cv2.cvtColor(p, cv2.COLOR_BGR2GRAY), None)
    if dr is None or dp is None or len(kr) < 10 or len(kp) < 10:
        return None
    good = [a for a, b in (x for x in cv2.BFMatcher().knnMatch(dr, dp, k=2) if len(x) == 2) if a.distance < .75 * b.distance]
    if len(good) < 15:
        return None
    H, mask = cv2.findHomography(np.float32([kr[m.queryIdx].pt for m in good]),
                                 np.float32([kp[m.trainIdx].pt for m in good]), cv2.RANSAC, 4.0)
    if H is None or int(mask.sum()) < MIN_INLIERS:
        return None
    w = cv2.warpPerspective(p, np.linalg.inv(H), sz, flags=cv2.INTER_AREA)
    inner = (slice(12, sz[1] - 12), slice(12, sz[0] - 12))
    diff = float(np.abs(w.astype(np.float32) - ref.astype(np.float32))[inner].mean())
    a = cv2.cvtColor(w, cv2.COLOR_BGR2GRAY).astype(np.float32)[inner]
    b = cv2.cvtColor(ref, cv2.COLOR_BGR2GRAY).astype(np.float32)[inner]
    ncc = float(((a - a.mean()) * (b - b.mean())).mean() / (a.std() * b.std() + 1e-6))
    return diff, ncc


def is_stock(photo, normal_scan):
    r = stock_diff(photo, normal_scan)
    return bool(r and r[0] <= STOCK_DIFF and r[1] >= STOCK_NCC), r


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
            try:
                cut = refine_quad(photo, q)
            except Exception:
                cut = None
            return (cut if cut and _shape_ok(cut, photo.shape[1], photo.shape[0]) else q.tolist()), inl
        best = (None, max(best[1], inl))
    return best


def scan_url(u):
    if u.startswith("storage:"):
        bucket, _, path = u[len("storage:"):].partition("/")
        return supa.public_url(bucket, path)
    return u


def ref_scans(card_ids, normal=None):
    """card_id -> list of scan urls to try, best first (the card's own Normal scan, then any public scan).
    If a dict is passed as normal, it is filled with card_id -> the card's Normal scan url (for the stock check)."""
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
            if normal is not None and s["printing"] == "Normal" and s["image_url"].startswith("storage:scans/ci/"):
                normal.setdefault(s["card_id"], scan_url(s["image_url"]))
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
        normal = {}
        refs = ref_scans(sorted({t["card_id"] for t in todo}), normal) if todo else {}
        cache, matched, missed, noref, stock = {}, 0, 0, 0, 0

        def load(u):
            if u not in cache:
                try:
                    cache[u] = decode(get(u))
                except Exception as e:
                    print("scan fetch failed", u, e)
                    cache[u] = None
            return cache[u]
        for t in todo:
            q, inl = None, 0
            try:
                row = supa.select("sale_scan_queue", {"select": "photo_b64", "sale_id": f"eq.{t['sale_id']}"})
                photo = decode(base64.b64decode((row[0] or {}).get("photo_b64") or "")) if row else None
                if photo is None:
                    raise ValueError("no photo")
                nscan = load(normal[t["card_id"]]) if t["card_id"] in normal else None
                if nscan is not None:
                    flat, r = is_stock(photo, nscan)
                    if flat:        # just the flat stock picture of the card: skip it like David does
                        supa.update("sale_scan_queue", {"sale_id": t["sale_id"], "status": "fetched"},
                                    {"status": "skipped", "decided_at": "now()", "auto_quad_at": "now()",
                                     "error": f"auto-skip: stock image (diff {r[0]:.1f}, corr {r[1]:.3f})"})
                        stock += 1
                        print(t["sale_id"], t["card_id"], "stock image, skipped", r)
                        continue
                urls = refs.get(t["card_id"], [])
                if not urls:
                    noref += 1
                for u in urls[:2]:
                    if load(u) is None:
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
        run.stats.update(rows=len(todo), matched=matched, missed=missed, no_scan=noref, stock_skipped=stock)
        print(run.stats)


if __name__ == "__main__":
    main("--all" in sys.argv)
