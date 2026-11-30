"""Card text by free text recognition (Tesseract) (2026-11-30).

Default is a TEST that writes nothing. With --write (workflow "Card text OCR"), it reads every card still waiting
for text and inserts only the clean ones into public.card_text: rules text only, no quote, source_scan "ocr:<r2 key>"
so reader-made rows can always be found. It never changes existing rows. David approved going live on Nov 30 after a
200-card check (37/40 clean cards exactly right); mistakes get fixed as they're found.

Replaces the paused Claude "card text" scheduled tasks if David approves the results. This test run:
  1. reads ~50 cards that Claude already typed (public.card_text) and compares what Tesseract reads with that text,
     so we know how often a card marked "clean" is really right;
  2. reads ~50 cards still waiting and shows what it would save, and which ones it would send to David for review.
Output: out/ocr_test.md (report) and out/ocr_test.json (every card). Nothing is inserted or changed anywhere.

How a card is read: the lower half of the enhanced scan goes through Tesseract twice (dark text on the light rules
box, and light text on the art for the quote), lines are sorted into quote / traits / ability / rules text, and each
word is checked against the words already used on the 1,108 typed cards; near-misses are corrected ("Bpponent" ->
"opponent", "| card" -> "1 card").

PLACEHOLDER rules for "clean" (David decides the real ones after the test; see CLEAN_* below):
  - Jutsu and Mission cards only (Ninja/Client corner stats and trait lines aren't read reliably yet -> review);
  - every rules-text word is a known word after correction, at most CLEAN_MAX_FIXES corrections;
  - Tesseract's average confidence on the rules lines is at least CLEAN_MIN_CONF.

Env (GitHub Actions): SUPABASE_URL, SUPABASE_SERVICE_KEY, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ENDPOINT,
R2_BUCKET. Local run without R2: --local <dir with index.json> --typed <typed.json>.
"""
import argparse, collections, difflib, io, json, os, random, re, subprocess, sys, tempfile

from PIL import Image, ImageOps

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

CLEAN_TYPES = {"Jutsu", "Mission"}   # PLACEHOLDER
CLEAN_MIN_CONF = 80                  # PLACEHOLDER (Tesseract 0-100)
CLEAN_MAX_FIXES = 2                  # PLACEHOLDER
CLEAN_MIN_WORD_CONF = 60             # PLACEHOLDER: weakest single word on the rules lines
# also required: the line under the card name was found (layout recognised)
OUT = "out"

LABELS = ("Requirements:", "Target:", "Effect:", "Valid:", "Permanent", "Sacrifice:", "Cost:", "Condition:",
          "Triggered:", "Combo", "Injured:", "Healthy:", "Attack:", "Support:", "Strategy")
NOISE = re.compile(r"(©|MASASHI|KISHIMOTO|KISHIIZOTO|20[0-9]{2}\b.*\b(BANDAI|SHUEISHA)|^\W*$)", re.I)
WORD = re.compile(r"[A-Za-z][A-Za-z'’\-]*")


ACCENTS = str.maketrans("éèêáàíóúÉ", "eeeaaiouE")   # Tesseract reads "e" as "é" on these scans


def norm_quotes(s):
    return (s or "").translate(ACCENTS).replace("“", '"').replace("”", '"').replace("’", "'").replace("‘", "'")


def flat(s):
    """For comparing: same quotes, single spaces, no line breaks."""
    return re.sub(r"\s+", " ", norm_quotes(s)).strip()


# ---------- vocabulary from the typed cards ----------

def build_vocab(typed):
    words = collections.Counter()
    for r in typed:
        for f in ("tr", "ab", "b", "f", "n"):
            for w in WORD.findall(norm_quotes(r.get(f) or "")):
                words[w.lower().strip("'-")] += 1
    vocab = {w for w, n in words.items() if w}
    by_len = collections.defaultdict(list)
    for w in vocab:
        by_len[len(w)].append(w)
    return vocab, by_len


def known(w, vocab):
    """A game word from the typed cards, or a common English word (wordfreq zipf >= 2.5)."""
    w = norm_quotes(w).lower().strip("'-")
    if w in vocab or len(w) <= 2:
        return True
    try:
        from wordfreq import zipf_frequency
        return zipf_frequency(w, "en") >= 2.5 or (w.endswith("'s") and zipf_frequency(w[:-2], "en") >= 2.5)
    except ImportError:
        return False


def correct_word(tok, vocab, by_len):
    """Returns (word, fixed?). Keeps case of the first letter."""
    m = re.match(r"^(\W*)([A-Za-z][A-Za-z'’\-]*)(\W*)$", tok)
    if not m:
        return tok, False
    pre, core, post = m.groups()
    low = norm_quotes(core).lower().strip("'-")
    if known(low, vocab):
        return tok, False   # never "correct" a real word into a different one
    pool = [w for n in (len(low) - 1, len(low), len(low) + 1) for w in by_len.get(n, [])]
    hit = difflib.get_close_matches(low, pool, n=1, cutoff=0.8)
    if not hit:
        return tok, False
    new = hit[0]
    if core[0].isupper():
        new = new[0].upper() + new[1:]
    return pre + new + post, True


def clean_line(line, vocab, by_len, quote=False):
    """Fix common Tesseract slips, then correct words. Returns (text, fixes, unknown words)."""
    s = line
    if quote:
        s = re.sub(r"(?<!\S)\|(?=\s)", "I", s)
    else:
        s = re.sub(r"(?<!\S)[|¦│](?=\s+[A-Za-z(\"])", "1", s)
        s = re.sub(r"(?<!\S)i(?= (card|cards|Ninja|Ninjas|Client|Mission|Jutsu|of|or|more|turn|time|Damage|coin)\b)", "1", s)
        s = re.sub(r"([+\-]) (\d|X)(?=/)", r"\1\2", s)          # "+ 1/+0" -> "+1/+0"
        s = re.sub(r"\btum\b", "turn", s)
        s = re.sub(r"(?<![\w|])[!lI](?= (card|cards|Ninja|Ninjas|Client|Mission|Jutsu|of|or|more|turn|time|Damage|coin)\b)", "1", s)
    s = re.sub(r"\s+[|]\s+$", "", s)
    fixes, unknown, out = 0, [], []
    for tok in s.split():
        new, fixed = correct_word(tok, vocab, by_len)
        fixes += fixed
        core = re.sub(r"[^A-Za-z'’\-]", "", new).lower().strip("'-")
        if core and not known(core, vocab):
            unknown.append(new)
        out.append(new)
    return " ".join(out), fixes, unknown


# ---------- Tesseract ----------

def tess_lines(img, psm="6"):
    """Tesseract TSV -> list of {y, text, conf}."""
    with tempfile.NamedTemporaryFile(suffix=".png") as f:
        img.save(f.name)
        tsv = subprocess.run(["tesseract", f.name, "-", "--psm", psm, "tsv"], capture_output=True, text=True).stdout
    lines = collections.OrderedDict()
    for row in tsv.splitlines()[1:]:
        p = row.split("\t")
        if len(p) < 12 or not p[11].strip() or float(p[10]) < 0:
            continue
        key = (p[2], p[3], p[4])
        L = lines.setdefault(key, {"y": int(p[7]) + int(p[9]) / 2, "words": [], "confs": []})
        L["words"].append(p[11])
        L["confs"].append(float(p[10]))
    out = []
    for L in lines.values():
        w, c = L["words"], L["confs"]
        while w and is_junk(w[0], c[0]):     # stray marks from the card border / art
            w, c = w[1:], c[1:]
        while w and (is_junk(w[-1], c[-1]) or (len(w) > 1 and w[-1] in ("A", "I", "a"))):   # no sentence ends in "A"
            w, c = w[:-1], c[:-1]
        if w:
            out.append({"y": L["y"], "text": " ".join(w), "conf": sum(c) / len(c), "min_conf": min(c)})
    return out


SHORT_OK = {"1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "a", "A", "I", "of", "or", "to", "in", "is", "it", "be",
            "by", "an", "at", "up", "no", "if", "on", "as", "do", "go", "me", "my", "we", "us", "he", "so"}


def is_junk(tok, conf):
    core = tok.strip(".,;:!?\"'()")
    if re.fullmatch(r"\(\d\)|X|=|[+\-]?[0-9X]+(/[+\-]?[0-9X]+)?|\|", tok.rstrip(".,;:")) and conf >= 40:
        return False   # numbers, X, =, +X/+0 and a "|" that may be a misread "1"
    return ((len(core) <= 2 and core not in SHORT_OK and core.lower() not in SHORT_OK) or conf < 35
            or not re.search(r"[A-Za-z0-9]", tok))


def find_underline(img):
    """y of the colored line under the card name (Jutsu ~1032, Mission ~1020 on a 1000x1400 card)."""
    import numpy as np
    hsv = np.asarray(img.convert("HSV"), dtype=float)
    best_y, best_f = 1025, 0.0
    for y in range(950, 1110):
        f = ((hsv[y, 200:800, 1] > 110) & (hsv[y, 200:800, 2] > 120)).mean()
        if f > best_f:
            best_y, best_f = y, f
    return best_y, float(best_f)


def ocr_region(img, box, vocab, scale=2, psm="6"):
    """Tesseract on one region, choosing dark-on-light or light-on-dark by the region's brightness."""
    import numpy as np
    r = img.crop(box).convert("L")
    r = r.resize((r.width * scale, r.height * scale), Image.LANCZOS)
    r = ImageOps.autocontrast(r)
    if np.asarray(r).mean() < 128:
        r = ImageOps.invert(r)
    return tess_lines(r, psm)


# Ninja cards have no colored line under the name, their text starts further left, and the Combat numbers sit on
# the right edge and bottom of the text box (Nov 30: the Jutsu box cut the first letter of each line and read "4/0").
# PLACEHOLDER box from sets 1, 9 and 20 at 1000x1400; check against the diagnose run.
NINJA_BOX = (105, 1005, 885, 1310)


def read_card(img, vocab, by_len, card_type=None):
    img = img.convert("RGB").resize((1000, 1400), Image.LANCZOS)
    y, f = find_underline(img)
    box = NINJA_BOX if card_type == "Ninja" else (150, y + 8, 968, 1345)
    rules = ocr_region(img, box, vocab)
    rules2 = ocr_region(img, box, vocab, scale=3, psm="4")   # second, independent reading
    quote = ocr_region(img, (110, max(600, y - 340), 968, y - 135), vocab)
    return {"rules": rules, "rules2": rules2, "quote": quote, "underline": [int(y), round(float(f), 2)]}


def parse(read, name, vocab, by_len, card_type=None):
    """Rules-box lines -> traits, ability, body; quote-band lines -> flavor; plus quality numbers."""
    res = {"traits": None, "ability": None, "body": None, "flavor": None, "stats": None}
    ninja = card_type == "Ninja"
    body, fixes, unknown, confs, min_confs = rules_body(read["rules"], res, vocab, by_len, ninja)
    body2 = rules_body(read["rules2"], {"traits": None, "ability": None}, vocab, by_len, ninja)[0]
    q_lines = [norm_quotes(L["text"]).strip() for L in read["quote"]]
    q_text = " ".join(q_lines)
    a, b = q_text.find('"'), q_text.rfind('"')
    if a >= 0 and b > a:
        res["flavor"] = clean_line(q_text[a:b + 1], vocab, by_len, quote=True)[0]
    res["body"] = "\n".join(body) or None
    q = {"fixes": fixes, "unknown": unknown, "conf": round(sum(confs) / len(confs), 1) if confs else 0,
         "min_word_conf": round(min(min_confs), 1) if min_confs else 0,
         "starts_with_label": bool(body) and body[0].startswith(LABELS + ("This ",)),
         "has_effect": any(b.startswith(("Effect:", "Valid:", "Counter Effect:")) for b in body)
                       and not (body and body[0].startswith("Permanent") and len(body[0].split()) > 2
                                and not body[0].startswith("Permanent\n")),
         "readings_agree": flat("\n".join(body)) == flat("\n".join(body2)),
         "underline": read["underline"]}
    return res, q


# Ninja ability name: an all-caps run closed by "]" (often read as "}"), with the opening bracket often lost and
# quote scraps in front of it on promo layouts. Lines like "Name: Tsunade" / "Ambush 1" aren't rules text (Nov 30).
NINJA_ABILITY = re.compile(r"^(?:.*?[\[{(]\s*|.*?\s)?([A-Z][A-Z'’!.\- ]{2,}[A-Z!.])\s*[\]}]\s*(.*)$")
NINJA_SKIP = re.compile(r"^(?:Ambush\s*\d*\s*)?Name:|^Ambush\s*\d*$")


def rules_body(lines, res, vocab, by_len, ninja=False):
    body, fixes, unknown, confs, min_confs = [], 0, [], [], []
    for L in lines:
        raw = norm_quotes(L["text"]).strip()
        raw = re.sub(r"^[|¦│!lI1]\s+(?=(" + "|".join(re.escape(x) for x in LABELS) + "))", "", raw)
        raw = re.sub(r"\s+[|¦│]$", "", raw)
        toks = WORD.findall(raw)
        if NOISE.search(raw) or not toks or sum(known(t, vocab) for t in toks) / len(toks) < 0.5 \
                or (len(toks) <= 2 and not raw.startswith(LABELS) and L["conf"] < 85):
            continue                                   # border / art scraps, not rules text
        if raw.count("|") >= 2:                       # trait line (Ninja/Client)
            res["traits"] = " | ".join(p.strip() for p in raw.split("|") if p.strip())
            continue
        if ninja:
            if NINJA_SKIP.search(raw):
                continue
            mn = NINJA_ABILITY.match(raw)
            if mn and not res.get("ability"):
                res["ability"] = mn.group(1).strip()
                body, fixes, unknown, confs, min_confs = [], 0, [], [], []   # anything above it was quote/scraps
                raw = mn.group(2)
                if not raw:
                    continue
        m = re.match(r"^\[([^\]]+)\]\s*(.*)$", raw)
        if m:
            res["ability"] = m.group(1).strip()
            raw = m.group(2)
            if not raw:
                continue
        txt, fx, u = clean_line(raw, vocab, by_len)
        fixes += fx
        unknown += u
        confs.append(L["conf"])
        min_confs.append(L.get("min_conf", L["conf"]))
        if body and not txt.startswith(LABELS) and not re.match(r"^\(\d\)", txt):
            body[-1] += " " + txt                      # wrapped line
        else:
            body.append(txt)
    return body, fixes, unknown, confs, min_confs


def clean_reasons(card_type, res, q):
    """Every "clean" rule this card fails (empty list = clean). Used to see what holds cards back."""
    why = []
    if card_type not in CLEAN_TYPES: why.append(f"type {card_type} not read yet")
    if q["underline"][1] < 0.5: why.append("layout not found")
    if not q["readings_agree"]: why.append("two readings differ")
    if not q["has_effect"]: why.append("no Effect line")
    if not res["body"]: why.append("empty text")
    if q["unknown"]: why.append("unknown words")
    if not q["starts_with_label"]: why.append("doesn't start with a label")
    if q["fixes"] > CLEAN_MAX_FIXES: why.append("too many fixes")
    if q["conf"] < CLEAN_MIN_CONF: why.append("low confidence")
    if q["min_word_conf"] < CLEAN_MIN_WORD_CONF: why.append("one weak word")
    return why


# DRAFT Ninja rules for David to decide on (Nov 30), only reported in tests, never used to save:
# both readings agree, every word known, no sign of a missing Chakra icon, confidence thresholds as for Jutsu.
# No "starts with a label" / "Effect line" rule: Ninja text usually starts "When this Ninja...".
ICON_GAP = re.compile(r"@|\bQ\b|\bpay\s*[.,]|\bas\s*\.$|\bcost of\s+(or|and)\b|\(\s*\)")


def draft_ninja_reasons(res, q):
    why = []
    if not res["body"]: why.append("empty text")
    if not q["readings_agree"]: why.append("two readings differ")
    if q["unknown"]: why.append("unknown words")
    if res["body"] and ICON_GAP.search(res["body"]): why.append("missing Chakra icon")
    if q["fixes"] > CLEAN_MAX_FIXES: why.append("too many fixes")
    if q["conf"] < CLEAN_MIN_CONF: why.append("low confidence")
    if q["min_word_conf"] < CLEAN_MIN_WORD_CONF: why.append("one weak word")
    return why


def is_clean(card_type, res, q):
    return bool(card_type in CLEAN_TYPES and q["underline"][1] >= 0.5 and q["readings_agree"] and q["has_effect"] and bool(res["body"]) and not q["unknown"] and q["starts_with_label"]
            and q["fixes"] <= CLEAN_MAX_FIXES and q["conf"] >= CLEAN_MIN_CONF
            and q["min_word_conf"] >= CLEAN_MIN_WORD_CONF)


# ---------- inputs ----------

def r2_loader():
    import boto3
    s3 = boto3.client("s3", endpoint_url=os.environ["R2_ENDPOINT"], region_name="auto",
                      aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
                      aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"])
    bucket = os.environ.get("R2_BUCKET", "jonin-scans")
    return lambda key: Image.open(io.BytesIO(s3.get_object(Bucket=bucket, Key=key)["Body"].read()))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--typed-n", type=int, default=50)
    ap.add_argument("--waiting-n", type=int, default=50)
    ap.add_argument("--local", help="folder with index.json from the text-scans branch (no R2, waiting cards only)")
    ap.add_argument("--typed", help="typed cards as JSON (local runs)")
    ap.add_argument("--write", action="store_true",
                    help="SAVE MODE: read every waiting card (this shard) and insert the clean ones into card_text")
    ap.add_argument("--shard", type=int, default=0)
    ap.add_argument("--shards", type=int, default=1)
    ap.add_argument("--main-sets", action="store_true", help="test: waiting cards from numbered main sets only")
    ap.add_argument("--types", help="comma list (e.g. Ninja): test only typed and waiting cards of these types")
    a = ap.parse_args()
    rnd = random.Random(30)

    if a.local:
        typed = json.load(open(a.typed))
        types = {r["id"]: r["ty"] for r in typed}
        idx = json.load(open(os.path.join(a.local, "index.json")))["cards"]
        names = {}
        test_typed = []
        waiting = [(cid, os.path.join(a.local, p)) for cid, p in idx.items()]
        load = lambda p: Image.open(p)
        cards_meta = {}
    else:
        import supa
        rows = supa.select("card_text", {"select": "card_id,traits,ability,body,flavor,stats"})
        meta = {c["id"]: c for c in supa.select("cards", {"select": "id,name,type"})}
        typed = [{"id": r["card_id"], "tr": r["traits"], "ab": r["ability"], "b": r["body"], "f": r["flavor"],
                  "s": r["stats"], "n": meta.get(r["card_id"], {}).get("name"),
                  "ty": meta.get(r["card_id"], {}).get("type")} for r in rows]
        masters = {}
        for r in supa.select("enhanced_scans", {"select": "card_id,tag,r2_key", "r2_key": "not.is.null"}):
            if r["card_id"] and (r["card_id"] not in masters or (masters[r["card_id"]]["tag"] and not r["tag"])):
                masters[r["card_id"]] = r
        have = {r["id"] for r in typed}
        test_typed = [r for r in typed if r["id"] in masters]
        if a.types:
            test_typed = [r for r in test_typed if r["ty"] in set(a.types.split(","))]
        test_typed = rnd.sample(test_typed, min(a.typed_n, len(test_typed)))
        waiting_ids = sorted(cid for cid in masters if cid not in have and cid in meta)
        if a.write:
            test_typed = []
            import zlib   # fixed part per card, so parts can't overlap when another part saves first
            waiting_ids = [cid for cid in waiting_ids if zlib.crc32(cid.encode()) % a.shards == a.shard]
        else:
            if a.types:
                keep = set(a.types.split(","))
                waiting_ids = [c for c in waiting_ids if meta[c].get("type") in keep]
            if a.main_sets:
                waiting_ids = [c for c in waiting_ids if c.split(":")[0].isdigit()]
            waiting_ids = rnd.sample(waiting_ids, min(a.waiting_n, len(waiting_ids)))
        waiting = [(cid, masters[cid]["r2_key"]) for cid in waiting_ids]
        cards_meta = meta
        types = {cid: m["type"] for cid, m in meta.items()}
        load = r2_loader()

    test_ids = {r["id"] for r in test_typed}
    vocab, by_len = build_vocab([r for r in typed if r["id"] not in test_ids])   # test cards can't "cheat"
    results = []

    # 1) typed cards: compare
    for r in test_typed:
        res, q = parse(read_card(load(masters[r["id"]]["r2_key"]), vocab, by_len, r["ty"]), r["n"], vocab, by_len, r["ty"])
        clean = is_clean(r["ty"], res, q)
        body_ok = flat(res["body"]) == flat(r["b"])
        sim = round(difflib.SequenceMatcher(None, flat(res["body"]), flat(r["b"])).ratio(), 3)
        flav_ok = flat(res["flavor"]) == flat(r["f"])
        results.append({"set": "typed", "card_id": r["id"], "type": r["ty"], "clean": clean, "body_exact": body_ok,
                        "traits_exact": flat(res["traits"]) == flat(r["tr"]), "ability_exact": flat(res["ability"]) == flat(r["ab"]),
                        "why_not": clean_reasons(r["ty"], res, q), "draft_why": draft_ninja_reasons(res, q),
                        "body_similarity": sim, "flavor_exact": flav_ok, "ocr": res, "quality": q,
                        "typed": {"body": r["b"], "flavor": r["f"], "traits": r["tr"], "ability": r["ab"]}})
        print(f"typed {r['id']:12} clean={clean!s:5} exact={body_ok!s:5} sim={sim}", flush=True)
        if not body_ok:
            print(f"   read : {flat(res['body'])}\n   typed: {flat(r['b'])}", flush=True)

    # 2) waiting cards: what it would save (and, with --write, saves the clean ones)
    saved = 0
    for cid, src in waiting:
        name = cards_meta.get(cid, {}).get("name")
        try:
            res, q = parse(read_card(load(src), vocab, by_len, types.get(cid)), name, vocab, by_len, types.get(cid))
        except Exception as ex:
            print(f"skip {cid}: {ex}", flush=True)
            continue
        ctype = types.get(cid) or ("Mission" if ":M-" in cid else "Jutsu" if ":J-" in cid else "?")
        clean = is_clean(ctype, res, q)
        results.append({"set": "waiting", "card_id": cid, "type": types.get(cid), "clean": clean, "ocr": res,
                        "quality": q, "why_not": clean_reasons(ctype, res, q), "draft_why": draft_ninja_reasons(res, q)})
        if a.write and clean:
            import supa
            # Rules text only. Quotes read badly in the test (37/200 exact), so flavor stays empty (PLACEHOLDER).
            # source_scan "ocr:..." marks every reader-made row so they can be found and fixed later.
            supa.insert("card_text", [{"card_id": cid, "traits": res["traits"], "ability": res["ability"],
                                       "body": res["body"], "flavor": None, "stats": None,
                                       "source_scan": "ocr:" + src}], ignore_duplicates=True, returning=False)
            saved += 1
        print(f"wait  {cid:12} clean={clean!s:5} conf={q['conf']} fixes={q['fixes']} unknown={q['unknown'][:4]}",
              flush=True)

    if a.write:
        print(f"SAVED {saved} clean cards of {len(waiting)} read (shard {a.shard + 1}/{a.shards})", flush=True)
    os.makedirs(OUT, exist_ok=True)
    json.dump(results, open(os.path.join(OUT, "ocr_test.json"), "w"), indent=1, ensure_ascii=False)
    open(os.path.join(OUT, "ocr_test.md"), "w").write(report(results))
    if not a.write:
        print(report(results))


def report(results):
    t = [r for r in results if r["set"] == "typed"]
    w = [r for r in results if r["set"] == "waiting"]
    tc = [r for r in t if r["clean"]]
    out = ["# Card text test (free text recognition)", "",
           "Nothing was saved. PLACEHOLDER 'clean' rules: Jutsu/Mission only, every word known, "
           f"<= {CLEAN_MAX_FIXES} corrections, confidence >= {CLEAN_MIN_CONF}, weakest word >= {CLEAN_MIN_WORD_CONF}, "
           "rules text starts with a label (Target:, Effect:, ...), two independent readings agree word for word, an Effect/Valid/Permanent line was found.", ""]
    if t:
        exact_clean = sum(r["body_exact"] for r in tc)
        out += [f"## Already-typed cards ({len(t)}), checked against Claude's typing", "",
                f"- Marked clean: **{len(tc)}**. Of those, rules text exactly right: **{exact_clean}/{len(tc)}**",
                f"- Rules text exactly right overall: {sum(r['body_exact'] for r in t)}/{len(t)}",
                f"- Average similarity: {sum(r['body_similarity'] for r in t) / len(t):.1%}",
                f"- Quote exactly right: {sum(r['flavor_exact'] for r in t)}/{len(t)}",
                f"- Traits line exactly right: {sum(r['traits_exact'] for r in t)}/{len(t)} · "
                f"ability name exactly right: {sum(r['ability_exact'] for r in t)}/{len(t)}", ""]
        # for a type not allowed yet (e.g. Ninja): how many would pass every other rule, and are those right?
        ok = [r for r in t if all(x.startswith("type ") for x in r["why_not"])]
        out += [f"- Passing every rule except card type: {len(ok)}, rules text exactly right: "
                f"{sum(r['body_exact'] for r in ok)}/{len(ok)}", ""]
        dp = [r for r in t if not r["draft_why"]]
        out += [f"- DRAFT Ninja rules: would pass {len(dp)}, rules text exactly right {sum(r['body_exact'] for r in dp)}/{len(dp)}"]
        out += [f"  - passed but wrong: `{r['card_id']}` read: {flat(r['ocr']['body'])} / typed: {flat(r['typed']['body'])}"
                for r in dp if not r["body_exact"]] + [""]
        tally = collections.Counter(x for r in t for x in r["why_not"] if not x.startswith("type "))
        out += ["Rules failed (besides card type):", ""] + [f"- {k}: {v}" for k, v in tally.most_common()] + [""]
        out += ["Clean but wrong (these would have gone live with a mistake):", ""]
        for r in tc:
            if not r["body_exact"]:
                out += [f"- `{r['card_id']}`", f"  - read:  {flat(r['ocr']['body'])}",
                        f"  - typed: {flat(r['typed']['body'])}"]
        out += ["", "Every card where the reading differs from the typing:", ""]
        for r in t:
            if not r["body_exact"]:
                out += [f"- `{r['card_id']}` ({r['body_similarity']:.0%})", f"  - read:  {flat(r['ocr']['body'])}",
                        f"  - typed: {flat(r['typed']['body'])}",
                        f"  - traits read: {r['ocr']['traits']!r} · ability read: {r['ocr']['ability']!r}"]
        out.append("")
    if w:
        wc = [r for r in w if r["clean"]]
        out += [f"## Waiting cards ({len(w)})", "", f"- Would go live: **{len(wc)}**",
                f"- Would go to David's review: **{len(w) - len(wc)}**", ""]
        tally = collections.Counter(x for r in w for x in r.get("why_not", []))
        out += ["Why cards weren't clean (a card can fail several rules):", ""]
        out += [f"- {k}: {v}" for k, v in tally.most_common()] + [""]
        dw = [r for r in w if not r.get("draft_why")]
        dt = collections.Counter(x for r in w for x in r.get("draft_why", []))
        out += [f"DRAFT Ninja rules: would save **{len(dw)}** of {len(w)}", ""] + [f"- {k}: {v}" for k, v in dt.most_common()] + [""]
        for r in w:
            out += [f"### {r['card_id']} ({r['type']}) {'DRAFT-PASS' if not r.get('draft_why') else 'review: ' + ', '.join(r['draft_why'])}",
                    f"- body: {r['ocr']['body']!r}", f"- flavor: {r['ocr']['flavor']!r}",
                    f"- traits: {r['ocr']['traits']!r} · ability: {r['ocr']['ability']!r}",
                    f"- confidence {r['quality']['conf']}, fixes {r['quality']['fixes']}, "
                    f"unknown {r['quality']['unknown']}", ""]
    return "\n".join(out)


if __name__ == "__main__":
    main()
