"""Cut every waiting sold-listing photo into a card scan without the Hub cutter (David, Dec 5 2026).

Does what the Hub's "Use as scan" does, for each photo in sale_scan_queue with status 'fetched':
  corners = auto_quad (matched to the card's clean scan, autocut_match.py); if missing, run the matcher now,
            then a plain edge finder; no corners -> photo stays in the queue for the Hub cutter
  trim     = each side moves inward past any white/background bleed (max TRIM_MAX of the card), so the cut
            has minimal white on the edges without eating into the card
  output   = same as the Hub: 750x1050 warp, rounded corners, 500x700 WebP q85 into scan_uploads (doc_id
            'sale:<id>', source 'eBay listing'), queue row -> used; drain_uploads.py publishes it

    python autocut_publish.py --preview    # contact sheets to storage scans/review/autocut/, nothing staged
    python autocut_publish.py --apply      # stage + mark used
No AI, no Claude usage.
"""
import base64
import io
import json
import sys
import time

import cv2
import numpy as np
from PIL import Image, ImageDraw

import supa
from autocut_match import decode, match_quad, ref_scans, get

CW, CH = 750, 1050
TRIM_MAX = .025        # PLACEHOLDER: never trim more than this share of the card per side (avoid over-cutting)
WHITE_V, WHITE_S = 175, 45   # PLACEHOLDER: a pixel this bright and this grey counts as white background
BAD_LINE = .30         # PLACEHOLDER: a line with this share of white pixels is still bleed
SAFETY_PX = 1          # trim one extra pixel past the last bleed line


def order4(p):
    p = np.asarray(p, np.float64)
    s, d = p.sum(1), p[:, 1] - p[:, 0]
    return np.array([p[s.argmin()], p[d.argmin()], p[s.argmax()], p[d.argmax()]])


def edge_find(photo):
    """plain card-outline finder for photos with no clean-scan match -> corners or None"""
    h, w = photo.shape[:2]
    k = min(1.0, 1000 / max(h, w))
    small = cv2.resize(photo, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
    g = cv2.GaussianBlur(cv2.cvtColor(small, cv2.COLOR_BGR2GRAY), (5, 5), 0)
    area = g.shape[0] * g.shape[1]
    masks = []
    for lo, hi in ((20, 60), (40, 120), (80, 200)):
        masks.append(cv2.dilate(cv2.Canny(g, lo, hi), np.ones((3, 3), np.uint8)))
    for t in (cv2.THRESH_BINARY, cv2.THRESH_BINARY_INV):
        _, m = cv2.threshold(g, 0, 255, t + cv2.THRESH_OTSU)
        masks.append(cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((7, 7), np.uint8)))
    best = None
    for m in masks:
        cs, _ = cv2.findContours(m, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
        for c in cs:
            hull = cv2.convexHull(c)
            a = cv2.contourArea(hull)
            if not (area * .08 <= a <= area * .97):
                continue
            for eps in (.01, .02, .035, .05):
                ap = cv2.approxPolyDP(hull, eps * cv2.arcLength(hull, True), True)
                if len(ap) == 4 and cv2.isContourConvex(ap):
                    q = order4(ap.reshape(4, 2))
                    wd = (np.linalg.norm(q[1] - q[0]) + np.linalg.norm(q[2] - q[3])) / 2
                    ht = (np.linalg.norm(q[3] - q[0]) + np.linalg.norm(q[2] - q[1])) / 2
                    ar = min(wd, ht) / max(wd, ht)
                    if .66 < ar < .78:
                        score = a / area - abs(ar - 63 / 88) * 2
                        if not best or score > best[0]:
                            best = (score, q / k)
                    break
    return best[1].tolist() if best else None


def warp(photo, q, W=CW, H=CH):
    M = cv2.getPerspectiveTransform(np.float32(q), np.float32([[0, 0], [W, 0], [W, H], [0, H]]))
    out = cv2.warpPerspective(photo, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT,
                              borderValue=(255, 255, 255))
    return out, M


def bleed_depth(card, side, cap):
    """how many pixels of white/background sit on this side of the warped card"""
    hsv = cv2.cvtColor(card, cv2.COLOR_BGR2HSV)
    white = (hsv[:, :, 2] >= WHITE_V) & (hsv[:, :, 1] <= WHITE_S)
    H, W = white.shape
    # ignore the rounded-corner zones: look at the middle 80% of each side
    if side == 0:
        lines = [white[d, int(W * .1):int(W * .9)] for d in range(cap)]
    elif side == 2:
        lines = [white[H - 1 - d, int(W * .1):int(W * .9)] for d in range(cap)]
    elif side == 3:
        lines = [white[int(H * .1):int(H * .9), d] for d in range(cap)]
    else:
        lines = [white[int(H * .1):int(H * .9), W - 1 - d] for d in range(cap)]
    frac = [ln.mean() for ln in lines]
    # bleed = white lines running in from the outer edge; stop at the first clean line
    d = 0
    while d < cap and frac[d] >= BAD_LINE:
        d += 1
    if d == 0:
        return 0, frac
    if d >= cap:      # white all the way in: glare or a white-bordered card, not background -> leave this side
        return None, frac
    return d + SAFETY_PX, frac


def trim(photo, q):
    """move each side of quad q inward past white bleed -> (new quad, trims px in warped space, flags)"""
    card, M = warp(photo, q)
    caps = [int(CW * TRIM_MAX)] * 4          # same physical depth on every side (card-width based)
    t, flags = [], []
    for side in range(4):          # 0 top, 1 right, 2 bottom, 3 left
        d, _ = bleed_depth(card, side, caps[side])
        if d is None:
            flags.append(f"side{side}-all-white")
            d = 0
        t.append(min(d, caps[side]))
    if sum(1 for f in flags) >= 3:   # white-bordered card: leave the corners as matched
        return q, [0, 0, 0, 0], flags + ["white-card"]
    top, right, bottom, left = t
    rect = np.float32([[left, top], [CW - right, top], [CW - right, CH - bottom], [left, CH - bottom]])
    Minv = np.linalg.inv(M)
    nq = cv2.perspectiveTransform(rect.reshape(-1, 1, 2), Minv).reshape(4, 2)
    return nq.tolist(), t, flags


def finish(photo, q):
    """Hub output: 750x1050 warp, rounded corners (transparent), 500x700 WebP q85 -> bytes"""
    card, _ = warp(photo, q)
    rgba = Image.fromarray(cv2.cvtColor(card, cv2.COLOR_BGR2RGB)).convert("RGBA")
    mask = Image.new("L", (CW * 2, CH * 2), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, CW * 2 - 1, CH * 2 - 1), radius=CW * 2 * 3 / 63, fill=255)
    rgba.putalpha(mask.resize((CW, CH), Image.LANCZOS))
    small = rgba.resize((500, 700), Image.LANCZOS)
    buf = io.BytesIO()
    small.save(buf, "WEBP", quality=85)
    return buf.getvalue(), small


def sheet(items, title):
    """contact sheet: original photo with the cut outline, next to the cut"""
    tw, th = 300, 420
    cols = 4
    rows = (len(items) + cols - 1) // cols
    S = Image.new("RGB", (cols * (tw * 2 + 20), rows * (th + 40) + 30), (30, 30, 30))
    d = ImageDraw.Draw(S)
    d.text((8, 8), title, fill=(255, 255, 255))
    for i, it in enumerate(items):
        x0, y0 = (i % cols) * (tw * 2 + 20), 30 + (i // cols) * (th + 40)
        ph = it["photo"].copy()
        cv2.polylines(ph, [np.int32(it["q0"])], True, (0, 140, 255), max(2, ph.shape[1] // 300))
        cv2.polylines(ph, [np.int32(it["q"])], True, (0, 255, 0), max(2, ph.shape[1] // 300))
        p = Image.fromarray(cv2.cvtColor(ph, cv2.COLOR_BGR2RGB))
        p.thumbnail((tw, th))
        S.paste(p, (x0, y0))
        bg = Image.new("RGBA", (tw, th), (255, 0, 255, 255))   # magenta behind the cut shows any bleed
        c = it["cut"].resize((tw, th))
        bg.alpha_composite(c)
        S.paste(bg.convert("RGB"), (x0 + tw + 10, y0))
        d.text((x0, y0 + th + 4), f"{it['sale_id']} {it['card_id']} {it['printing']} {it['how']} trim={it['trim']}"[:90],
               fill=(255, 255, 255))
    return S


def main(mode):
    with supa.Run("autocut_publish") as run:
        todo = supa.select("sale_scan_queue", {"select": "sale_id,card_id,printing,edition,auto_quad,src,src_url",
                                               "status": "eq.fetched", "order": "card_id"})
        sale_urls = {}
        ids = [t["sale_id"] for t in todo if t["sale_id"] > 0]
        for i in range(0, len(ids), 150):
            for s in supa.select("sales", {"select": "id,url", "id": f"in.({','.join(map(str, ids[i:i + 150]))})"}):
                sale_urls[s["id"]] = s["url"]
        need_ref = sorted({t["card_id"] for t in todo if not t["auto_quad"]})
        refs = ref_scans(need_ref) if need_ref else {}
        stats = {"rows": len(todo), "used": 0, "left": 0, "matched_now": 0, "edge_found": 0, "trimmed": 0}
        sheet_items, sheet_n, report = [], 0, []
        stamp = "latest"
        for t in todo:
            sid = t["sale_id"]
            try:
                row = supa.select("sale_scan_queue", {"select": "photo_b64", "sale_id": f"eq.{sid}"})
                photo = decode(base64.b64decode(row[0]["photo_b64"] or ""))
                if photo is None:
                    raise ValueError("no photo")
                h, w = photo.shape[:2]
                how, q0 = "scan-match", None
                aq = t["auto_quad"]
                if isinstance(aq, str):
                    aq = json.loads(aq)
                if aq:
                    q0 = [[x * w, y * h] for x, y in aq]
                else:
                    for u in refs.get(t["card_id"], [])[:2]:
                        try:
                            q, _ = match_quad(photo, decode(get(u)))
                        except Exception as e:
                            print("ref failed", u, e)
                            q = None
                        if q:
                            q0, how = q, "scan-match-now"
                            stats["matched_now"] += 1
                            break
                    if not q0:
                        q0 = edge_find(photo)
                        how = "edge-find"
                        if q0:
                            stats["edge_found"] += 1
                if not q0:
                    stats["left"] += 1
                    report.append({"sale_id": sid, "card_id": t["card_id"], "result": "no corners, left in queue"})
                    continue
                q0 = order4(q0).tolist()
                q, tr, flags = trim(photo, q0)
                stats["trimmed"] += any(tr)
                data, cut = finish(photo, q)
                report.append({"sale_id": sid, "card_id": t["card_id"], "printing": t["printing"], "how": how,
                               "trim": tr, "flags": flags})
                if mode == "--preview":
                    sheet_items.append({"photo": photo, "q0": q0, "q": q, "cut": cut, "sale_id": sid,
                                        "card_id": t["card_id"], "printing": t["printing"], "how": how, "trim": tr})
                    if len(sheet_items) == 24:
                        b = io.BytesIO()
                        sheet(sheet_items, f"autocut preview {stamp} #{sheet_n}").save(b, "JPEG", quality=80)
                        supa.upload("scans", f"review/autocut/{stamp}/sheet-{sheet_n:02d}.jpg", b.getvalue())
                        sheet_n, sheet_items = sheet_n + 1, []
                    continue
                url = sale_urls.get(sid) or t.get("src_url")
                asset = "sale" + str(sid).zfill(8)
                supa.upsert("scan_uploads", [{"doc_id": f"sale:{sid}", "card_id": t["card_id"], "printing": t["printing"],
                                              "edition": t["edition"] or None, "source": "eBay listing", "asset": asset,
                                              "b64": base64.b64encode(data).decode(), "source_url": (url or "")[:500] or None,
                                              "error": None}], "doc_id")
                supa.update("sale_scan_queue", {"sale_id": sid, "status": "fetched"},
                            {"status": "used", "photo_b64": None, "decided_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
                stats["used"] += 1
                print(sid, t["card_id"], t["printing"], how, tr, flags)
            except Exception as e:
                stats["left"] += 1
                report.append({"sale_id": sid, "card_id": t["card_id"], "result": f"error {e}"[:200]})
                print(sid, "error", e)
        if mode == "--preview" and sheet_items:
            b = io.BytesIO()
            sheet(sheet_items, f"autocut preview {stamp} #{sheet_n}").save(b, "JPEG", quality=80)
            supa.upload("scans", f"review/autocut/{stamp}/sheet-{sheet_n:02d}.jpg", b.getvalue())
            sheet_n += 1
        supa.upload("scans", f"review/autocut/{stamp}/report-{mode.strip('-')}.json",
                    json.dumps({"stats": stats, "sheets": sheet_n, "rows": report}, indent=1).encode(), "application/json")
        run.stats.update(stats)
        print("REVIEW", supa.public_url("scans", f"review/autocut/{stamp}/"), stats, "sheets", sheet_n)




def _in(vals):
    return "in.(" + ",".join(f'"{v}"' for v in vals) + ")"


def requeue(ids, wait_min=55):
    """David (Dec 5): he still wants to check every cut. Send the batch back to the Hub queue (like the Hub's Undo:
    staged uploads dropped, published scans hidden), then save this script's trimmed corners as auto_quad so the
    cutter opens on them. Photos re-download (fetch-sale-photos, 15 per 2 min), so corners are saved as they land."""
    import requests
    h = supa._h({"Content-Type": "application/json", "Prefer": "return=minimal"})
    docs = [f"sale:{i}" for i in ids]
    for i in range(0, len(ids), 100):
        requests.delete(f"{supa.URL}/rest/v1/scan_uploads", params={"doc_id": _in(docs[i:i + 100])},
                        headers=h, timeout=60).raise_for_status()
        requests.patch(f"{supa.URL}/rest/v1/scans", params={"ci_doc": _in(docs[i:i + 100])}, json={"public": False},
                       headers=h, timeout=60).raise_for_status()
        requests.patch(f"{supa.URL}/rest/v1/sale_scan_queue",
                       params={"sale_id": f"in.({','.join(map(str, ids[i:i + 100]))})", "status": "eq.used"},
                       json={"status": "pending", "decided_at": None, "tries": 0, "error": None},
                       headers=h, timeout=60).raise_for_status()
    print("requeued", len(ids))
    done, t0 = set(), time.time()
    refs = {}
    while len(done) < len(ids) and time.time() - t0 < wait_min * 60:
        rows = []
        for i in range(0, len(ids), 100):
            rows += supa.select("sale_scan_queue", {"select": "sale_id,card_id,status,auto_quad",
                                                    "sale_id": f"in.({','.join(map(str, ids[i:i + 100]))})"})
        for r in rows:
            if r["status"] != "pending" and r["status"] != "fetched":
                done.add(r["sale_id"])     # decided in the Hub already, or errored
        for r in [r for r in rows if r["status"] == "fetched" and r["sale_id"] not in done]:
            sid = r["sale_id"]
            try:
                ph = supa.select("sale_scan_queue", {"select": "photo_b64", "sale_id": f"eq.{sid}"})
                photo = decode(base64.b64decode(ph[0]["photo_b64"] or ""))
                h_, w_ = photo.shape[:2]
                aq = r["auto_quad"]
                if isinstance(aq, str):
                    aq = json.loads(aq)
                q0 = [[x * w_, y * h_] for x, y in aq] if aq else None
                if not q0:
                    if r["card_id"] not in refs:
                        refs.update(ref_scans([r["card_id"]]))
                    for u in refs.get(r["card_id"], [])[:2]:
                        try:
                            q0, _ = match_quad(photo, decode(get(u)))
                        except Exception:
                            q0 = None
                        if q0:
                            break
                    q0 = q0 or edge_find(photo)
                if q0:
                    q, tr, flags = trim(photo, order4(q0).tolist())
                    norm = [[round(x / w_, 5), round(y / h_, 5)] for x, y in q]
                    supa.update("sale_scan_queue", {"sale_id": sid}, {"auto_quad": norm})
                    print(sid, "corners saved", tr)
                done.add(sid)
            except Exception as e:
                print(sid, "error", e)
                done.add(sid)
        print(f"{len(done)}/{len(ids)} done")
        if len(done) < len(ids):
            time.sleep(60)


if __name__ == "__main__":
    if sys.argv[1:2] == ["--requeue"]:
        requeue([int(x) for x in open("autocut_requeue_ids.txt").read().split(",") if x.strip()])
    else:
        main(sys.argv[1] if len(sys.argv) > 1 else "--preview")
