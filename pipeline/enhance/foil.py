"""Foil photo cleanup (David, Dec 5 2026): even out the cut foil photos (diamond / wavy / spiral / prism) so they
look mostly uniform before they go through the normal upscale (process.enhance) and Hub Review > Upgrades.

Two strengths (David picks after seeing samples):
  light  - exposure (black/white point + midtones) and colour cast only; the foil shine is left alone.
  medium - light, plus contrast and colour strength pulled toward one shared target (the median of all foil
           photos), soft local contrast, flash/glare spots in the art filled in, soft photos sharpened, and a thin
           plain line on the cut edge trimmed.

Works on any size; returns the same size. PLACEHOLDER numbers below, for David to tune.
"""
import cv2
import numpy as np
from PIL import Image

# --- PLACEHOLDER tuning -------------------------------------------------------------------------------------
BLACK, WHITE = 8, 248          # where the darkest / brightest 1% of the card should land (0-255)
MID = 128                      # where the middle brightness should land
MAX_GAIN = 1.6                 # most the brightness range is stretched
GAMMA = (0.65, 1.45)           # limits on the midtone move
CAST_MAX = 10                  # most the colour cast is corrected (Lab a/b units)
SHARED_STD = 53.0              # medium: shared contrast target (median brightness spread of all foil photos)
SHARED_CHROMA = 1.0            # medium: colour strength target, as a multiple of the shared median (set at run time)
CONTRAST_RANGE = (0.97, 1.35)
CHROMA_RANGE = (0.85, 1.4)
CLAHE_MIX = 0.35               # medium: share of soft local contrast mixed in
ART_BOTTOM = 0.58
SYMBOL_BOTTOM, SYMBOL_LEFT, SYMBOL_RIGHT = 0.24, 0.30, 0.26   # top-corner kanji zones, never filled
EDGE_MAX = 90                  # a white spot whose outline is sharper than this is print, not glare              # flash spots are only looked for above this line (the text box is below it)
SOFT_BELOW = 400               # medium: photos with less detail than this (Laplacian variance) get sharpened
FRINGE = 0.012                 # medium: most of each side trimmed as a plain edge line
# -------------------------------------------------------------------------------------------------------------


def _lab(rgb):
    return cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)


def _rgb(lab):
    return cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2RGB)


def inner(a):
    h, w = a.shape[:2]
    return a[h // 20:h - h // 20, w // 20:w - w // 20]


def colour_cast(lab):
    """Shift a/b so the card's near-neutral areas (text box, borders, whites) come out neutral."""
    L, A, B = lab[..., 0], lab[..., 1] - 128, lab[..., 2] - 128
    m = (np.hypot(A, B) < 14) & (L > 90) & (L < 245)
    if m.mean() < 0.03:
        return lab, False
    da, db = float(np.median(A[m])), float(np.median(B[m]))
    da, db = np.clip(da, -CAST_MAX, CAST_MAX), np.clip(db, -CAST_MAX, CAST_MAX)
    lab[..., 1] -= da
    lab[..., 2] -= db
    return lab, abs(da) + abs(db) > 1


def exposure(lab):
    """Brightness: stretch the 1%-99% range toward BLACK..WHITE (capped), then move the midtones to MID."""
    L = lab[..., 0]
    c = inner(L)
    lo, hi = np.percentile(c, 1), np.percentile(c, 99)
    gain = min(MAX_GAIN, max(0.85, (WHITE - BLACK) / max(1.0, hi - lo)))
    mid_in, mid_out = (lo + hi) / 2, (BLACK + WHITE) / 2
    L = np.clip(mid_out + (L - mid_in) * gain, 0, 255)
    h = L.shape[0]
    med = np.median(inner(L[:int(h * ART_BOTTOM)])) / 255   # the art decides the midtones (text box is always light)
    g = np.log(MID / 255) / np.log(med) if 0.02 < med < 0.98 else 1.0
    g = float(np.clip(g, *GAMMA))
    lab[..., 0] = 255 * (L / 255) ** g
    return lab, gain, g


def flash_spots(rgb):
    """Fill blown-out, colourless spots in the art area (not the text box, not the edge) from their surroundings."""
    h, w = rgb.shape[:2]
    lab = _lab(rgb)
    L, C = lab[..., 0], np.hypot(lab[..., 1] - 128, lab[..., 2] - 128)
    hot = ((L > 238) & (C < 12)).astype(np.uint8) * 255
    hot[int(h * ART_BOTTOM):] = 0
    band = int(min(h, w) * 0.05)
    hot[:band], hot[:, :band], hot[:, w - band:] = 0, 0, 0
    # card-type / element kanji (printed white) sit in the top corners: never touched
    hot[:int(h * SYMBOL_BOTTOM), :int(w * SYMBOL_LEFT)] = 0
    hot[:int(h * SYMBOL_BOTTOM), int(w * (1 - SYMBOL_RIGHT)):] = 0
    hot = cv2.morphologyEx(hot, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).astype(np.float32)
    grad = cv2.magnitude(cv2.Sobel(gray, cv2.CV_32F, 1, 0), cv2.Sobel(gray, cv2.CV_32F, 0, 1))
    n, lab_i, st, _ = cv2.connectedComponentsWithStats(hot, 8)
    mask = np.zeros((h, w), np.uint8)
    spots = 0
    for i in range(1, n):
        x, y, bw, bh, area = st[i]
        if not (h * w * 0.0008 <= area <= h * w * 0.08):
            continue
        blob = (lab_i == i).astype(np.uint8)
        edge = cv2.dilate(blob, np.ones((3, 3), np.uint8)) - cv2.erode(blob, np.ones((3, 3), np.uint8))
        if edge.sum() and float(grad[edge > 0].mean()) > EDGE_MAX:
            continue                     # hard edge = printed white (letters, symbols); glare fades out softly
        pad = max(4, int(np.sqrt(area) * 0.4))
        ring = cv2.dilate(blob, np.ones((pad * 2 + 1,) * 2, np.uint8)) - cv2.dilate(blob, np.ones((pad + 1,) * 2, np.uint8))
        if ring.sum() == 0 or np.median(L[ring > 0]) > 215:
            continue                     # surroundings just as bright: a white part of the art, not flash
        grown = cv2.dilate(blob, np.ones((pad + 1,) * 2, np.uint8))
        halo = grown & (L > np.median(L[ring > 0]) + 25).astype(np.uint8)
        mask |= (blob | halo) * 255
        spots += 1
    if not spots:
        return rgb, 0
    filled = cv2.inpaint(rgb, mask, 5, cv2.INPAINT_TELEA)
    wgt = cv2.GaussianBlur(mask.astype(np.float32) / 255, (0, 0), 3)[..., None]
    out = rgb.astype(np.float32) * (1 - wgt) + filled.astype(np.float32) * wgt
    return np.clip(out, 0, 255).astype(np.uint8), spots


def fringe(rgb):
    """Pixels to trim per side where the cut left a thin plain white/black line."""
    g = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).astype(np.float32)
    h, w = g.shape

    def side(lines, n):
        ref = lines(int(n * 0.025)).mean()
        cut = 0
        for d in range(max(1, int(n * FRINGE))):
            ln = lines(d)
            if ln.std() < 14 and (ln.mean() > 240 or ln.mean() < 20) and abs(ln.mean() - ref) > 40:
                cut = d + 1
            else:
                break
        return cut
    return (side(lambda d: g[d], h), side(lambda d: g[h - 1 - d], h),
            side(lambda d: g[:, d], w), side(lambda d: g[:, w - 1 - d], w))


def clean(img, strength="light", shared_chroma=None):
    """Returns (PIL image, report dict). strength: 'light' or 'medium'."""
    rgb = np.asarray(img.convert("RGB")).copy()
    h, w = rgb.shape[:2]
    rep = {"strength": strength}
    if strength == "medium":
        rgb, rep["flash_spots"] = flash_spots(rgb)
    lab = _lab(rgb)
    lab, rep["cast"] = colour_cast(lab)
    lab, rep["gain"], rep["gamma"] = exposure(lab)
    if strength == "medium":
        L = lab[..., 0]
        k = float(np.clip(SHARED_STD / max(1.0, inner(L).std()), *CONTRAST_RANGE))
        m = float(inner(L).mean())
        lab[..., 0] = m + (L - m) * k
        rep["contrast"] = round(k, 2)
        A, B = lab[..., 1] - 128, lab[..., 2] - 128
        chroma = float(np.median(inner(np.hypot(A, B))))
        if shared_chroma and chroma > 1:
            c = float(np.clip(shared_chroma * SHARED_CHROMA / chroma, *CHROMA_RANGE))
            lab[..., 1], lab[..., 2] = 128 + A * c, 128 + B * c
            rep["colour"] = round(c, 2)
        l8 = np.clip(lab[..., 0], 0, 255).astype(np.uint8)
        cl = cv2.createCLAHE(clipLimit=1.6, tileGridSize=(6, 8)).apply(l8).astype(np.float32)
        lab[..., 0] = lab[..., 0] * (1 - CLAHE_MIX) + cl * CLAHE_MIX
    rgb = _rgb(lab)
    if strength == "medium":
        sharp = cv2.Laplacian(cv2.cvtColor(np.asarray(img.convert("RGB")), cv2.COLOR_RGB2GRAY), cv2.CV_64F).var()
        if sharp < SOFT_BELOW:
            blur = cv2.GaussianBlur(rgb, (0, 0), 1.3)
            rgb = cv2.addWeighted(rgb, 1.7, blur, -0.7, 0)
            rep["sharpened"] = True
        t, b, l, r = fringe(rgb)
        if t + b + l + r:
            rgb = cv2.resize(rgb[t:h - b, l:w - r], (w, h), interpolation=cv2.INTER_LANCZOS4)
            rep["trimmed"] = True
    return Image.fromarray(rgb), rep


def shared_chroma_of(images):
    """Median colour strength across a set of foil photos: the shared target for medium."""
    vals = []
    for im in images:
        lab = _lab(np.asarray(im.convert("RGB")))
        vals.append(float(np.median(inner(np.hypot(lab[..., 1] - 128, lab[..., 2] - 128)))))
    return float(np.median(vals)) if vals else None
