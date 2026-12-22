"""Test only (Dec 22 2026): can the art tell same-name cards apart? Listing photos vs our scans of every card with that
name (Naruto, Sasuke, Kakashi, Sakura). ORB features + homography, no AI. Prints a report, changes nothing."""
import json, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import cv2, numpy as np, requests
ROOT = Path(__file__).resolve().parent.parent
D = json.load(open(ROOT / "public/cards.json"))["cards"]
NAMES = ["Naruto Uzumaki", "Sasuke Uchiha", "Kakashi Hatake", "Sakura Haruno"]
C = {f"{c['s']}:{c['n']}": c for c in D if c["name"] in NAMES}
orb = cv2.ORB_create(1200, fastThreshold=8); bf = cv2.BFMatcher(cv2.NORM_HAMMING); clahe = cv2.createCLAHE(2.0, (8, 8))
def get(u):
    try:
        r = requests.get(u, timeout=30); r.raise_for_status()
        return cv2.imdecode(np.frombuffer(r.content, np.uint8), 1)
    except Exception as e: print("skip", u, e, file=sys.stderr)
def feat(g): return orb.detectAndCompute(clahe.apply(g), None)
def grey(i, m):
    k = min(1, m / max(i.shape[:2])); return cv2.cvtColor(cv2.resize(i, None, fx=k, fy=k, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
with ThreadPoolExecutor(12) as ex: refs = dict(zip(C, ex.map(lambda k: get(C[k].get("img") or C[k].get("th")), C)))
R = {}
for k, i in refs.items():
    if i is None: continue
    h, w = i.shape[:2]; g = grey(cv2.resize(i, (round(500 * w / h), 500)), 500)
    g = g[: int(500 * .60)]                          # art only: no name, text box or number
    R[k] = feat(g)
print("refs", len(R), "of", len(C))
def inl(fr, fp):
    if fr[1] is None or fp[1] is None: return 0
    m = [a for a, *b in (x for x in bf.knnMatch(fr[1], fp[1], k=2) if len(x) == 2) if a.distance < .78 * b[0].distance]
    if len(m) < 8: return 0
    H, mk = cv2.findHomography(np.float32([fr[0][a.queryIdx].pt for a in m]), np.float32([fp[0][a.trainIdx].pt for a in m]), cv2.RANSAC, 5)
    if H is None or not .02 < abs(np.linalg.det(H[:2, :2])) < 50: return 0
    return int(mk.sum())
def glare(i, rng):                                   # soft white patches over about a third of the photo, plus blur
    o = i.astype(np.float32); h, w = i.shape[:2]; a = np.zeros((h, w), np.float32)
    for _ in range(3): cv2.ellipse(a, (int(rng.uniform(.2, .8) * w), int(rng.uniform(.2, .8) * h)), (int(.10 * w), int(.30 * h)), rng.uniform(0, 180), 0, 360, 1, -1)
    a = cv2.GaussianBlur(a, (0, 0), w * .03)[..., None] * .92
    return cv2.GaussianBlur((o * (1 - a) + 255 * a).astype(np.uint8), (0, 0), 1.2)
P = [list(x) for x in dict.fromkeys(map(tuple, json.load(open(ROOT / "pipeline/art_match_photos.json"))))]; print("photos", len(P))
with ThreadPoolExecutor(12) as ex: ph = list(ex.map(lambda x: get(x[1]), P))
# cards whose art is (nearly) the same as another same-name card: art can't settle those
twins = {k: set() for k in R}
for k in R:
    for q in R:
        if k < q and C[k]["name"] == C[q]["name"] and min(inl(R[k], R[q]), inl(R[q], R[k])) >= .5 * min(len(R[k][0]), len(R[q][0])): twins[k].add(q); twins[q].add(k)
print("cards sharing art with another same-name card:", {n: f"{sum(bool(twins[k]) for k in R if C[k]['name']==n)}/{sum(C[k]['name']==n for k in R)}" for n in NAMES})
out = []; rng = np.random.default_rng(1)
for (cid, url), im in zip(P, ph):
    if im is None or cid not in R: continue
    a = min(im.shape[:2]) / max(im.shape[:2]); stock = .68 <= a <= .74
    for mode in ("asis", "glare"):
        x = glare(im, rng) if mode == "glare" else im
        t = time.time(); f = feat(grey(x, 900)); s = sorted(((inl(R[k], f), k) for k in R if C[k]["name"] == C[cid]["name"]), reverse=True); ms = (time.time() - t) * 1000
        rank = next(i for i, y in enumerate(s) if y[1] == cid)
        rival = next((y[0] for y in s if y[1] != s[0][1] and y[1] not in twins[s[0][1]]), 0)
        out.append(dict(name=C[cid]["name"], id=cid, url=url, stock=stock, mode=mode, top=s[0][1], n=s[0][0], rival=rival, rank=rank, twin=bool(twins[cid]), art_ok=s[0][1] == cid or s[0][1] in twins[cid], ms=ms, second=s[1][0]))
p = lambda a, b: f"{a}/{b} ({100*a/max(b,1):.0f}%)"
def rep(t, L):
    if not L: return
    print(f"{t:26s} exact first {p(sum(o['rank']==0 for o in L),len(L))} | first 3 {p(sum(o['rank']<3 for o in L),len(L))} | first or same-art {p(sum(o['art_ok'] for o in L),len(L))}")
    if t[0] != " ":
        for n in (15, 25, 40):
            for m in (1.3, 1.6, 2.0, 2.5):
                K = [o for o in L if o["n"] >= n and o["n"] >= m * max(o["second"], 1)]
                print(f"      lock if points>={n} and {m}x the runner-up: locks {p(len(K),len(L))}, wrong card {sum(o['rank']!=0 for o in K)} {[ (o['id'],o['top'],o['n'],o['second']) for o in K if o['rank']!=0][:6]}")
for mode in ("asis", "glare"):
    for st in (False, True):
        L = [o for o in out if o["mode"] == mode and o["stock"] == st]; rep(f"{mode} {'stock-shaped' if st else 'real photos'}", L)
        if not st:
            for n in NAMES: rep("   " + n, [o for o in L if o["name"] == n])
print("median ms per photo (all candidates):", round(float(np.median([o["ms"] for o in out]))))
print("MISSES as-is:")
for o in out:
    if o["mode"] == "asis" and o["rank"]: print(json.dumps({k: o[k] for k in ("id", "top", "n", "rival", "rank", "stock", "url")}))

print("same-art pairs:", [(k, sorted(v)) for k, v in twins.items() if v][:60])
