"""Card text read by Claude's API (2026-12-04, David OK: "lets do it").

The free reader (card_text_ocr.py) can't read Ninja cards (0/100 clean on Nov 30). This sends each card's enhanced
scan to Claude's API and saves the text in Jonin's card_text format. Runs on GitHub Actions with its own API key
(ANTHROPIC_API_KEY secret), so it never uses David's Claude chat usage.

Rules (David, Dec 3):
  - traits normalized to one spelling per trait (Growth, not GROWTH), order kept as printed;
  - ability names and Valid / EOJ tags exactly as printed;
  - passes go live automatically; anything Claude marks unsure is saved HIDDEN for David to check;
  - David spot-checks a random sample per batch (listed in the run summary).

Modes:
  --test   (default) reads the cards that are already typed (Ninja by default) and compares field by field.
           Writes nothing. Report: out/claude_text_test.md + .json.
  --write  reads waiting cards (no card_text row yet), at most --limit per run (the usage cap), and inserts them.
           source_scan "claude:<r2 key>" marks every row it made, so a batch can always be found and undone.

Env: ANTHROPIC_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_KEY, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ENDPOINT,
R2_BUCKET.
"""
import argparse, base64, collections, concurrent.futures as cf, difflib, io, json, os, random, re, sys, time

import requests
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

MODEL = "claude-haiku-5-5"      # PLACEHOLDER: the test compares models; David picks the one for the full run
LIMIT = 100                     # PLACEHOLDER usage cap: cards per --write run
SAMPLE = 20                     # PLACEHOLDER: cards per batch listed for David's spot check
WORKERS = 4
MAX_SIDE = 1568                 # Claude's recommended longest image side
OUT = "out"
API = "https://api.anthropic.com/v1/messages"

FIELDS = ("traits", "ability", "body", "flavor", "stats")

TOOL = {
    "name": "save_card_text",
    "description": "Save the text printed on this Naruto CCG card.",
    "input_schema": {
        "type": "object",
        "properties": {
            "traits": {"type": ["string", "null"],
                       "description": "Ninja/Client only: the trait line, items joined with ' | ' in printed order."},
            "ability": {"type": ["string", "null"],
                        "description": "Ninja only: the ability name exactly as printed (usually ALL CAPS)."},
            "body": {"type": ["string", "null"], "description": "Rules text. One printed paragraph per line (\\n)."},
            "flavor": {"type": ["string", "null"], "description": "The italic quote, with its quote marks, or null."},
            "stats": {"type": ["string", "null"], "description": "Ninja: 'P/S · P/S' (healthy · injured). Client: "
                      "'X · Y'. Jutsu/Mission: null."},
            "unsure": {"type": "boolean", "description": "true if ANY character could not be read with confidence."},
            "unsure_why": {"type": ["string", "null"], "description": "Which word/part, if unsure."},
        },
        "required": ["traits", "ability", "body", "flavor", "stats", "unsure", "unsure_why"],
    },
}


def system_prompt(trait_words):
    return f"""You transcribe English Bandai Naruto CCG cards (2006-2013) for a card database. Copy the printed text
exactly. Never guess, fix, modernize or add rulings. If a character is not clearly readable, set unsure=true.

Format rules:
- traits (Ninja and Client cards): the line under the card name / art, e.g. "Leaf | Jonin | Male | Mental Power: 2".
  Keep the printed order. Separate items with " | ". Write each trait with this one spelling (not ALL CAPS) when it
  is one of these known traits: {", ".join(sorted(trait_words))}. A new trait not in the list: Title Case.
  "Mental Power: N" and "Name: X" items are written exactly like that.
- ability (Ninja only): the ability name exactly as printed, keep its capitals, e.g. "PRECIOUS FELLOW". null if none.
- body: the rules text exactly as printed, including tags like "Valid:", "EOJ", "Permanent", "Target:",
  "Effect:", "Requirements:" as printed. Start a new line (\\n) where the card starts a new paragraph or tag.
  Do not include the traits line, ability name, quote, card number, copyright or stats.
- flavor: the quote in quote marks, e.g. "\\"Sakura...\\"". Two speakers: "\\"A\\" \\"B\\"". null if none.
- stats: Ninja cards show Healthy and Injured Power/Support: write "8/1 · 4/0" (healthy first). Client: "1 · 0".
  Jutsu and Mission cards: null.
- Use straight quotes (" and '), never curly ones.
Call save_card_text once."""


def flat(s):
    s = (s or "").replace("“", '"').replace("”", '"').replace("’", "'").replace("‘", "'")
    return re.sub(r"\s+", " ", s).strip()


def norm_traits(s):
    return " | ".join(p.strip().lower() for p in (s or "").split("|") if p.strip())


def same(field, a, b):
    if field == "traits":
        return norm_traits(a) == norm_traits(b)
    if field == "stats":
        return re.sub(r"\s", "", flat(a)) == re.sub(r"\s", "", flat(b))
    return flat(a) == flat(b)


def known_traits(rows):
    c = collections.Counter()
    for r in rows:
        for p in (r.get("traits") or "").split("|"):
            p = p.strip()
            if p and not p.startswith(("Mental Power", "Name:")):
                c[p] += 1
    best = {}
    for w, n in c.most_common():          # most used spelling wins (Growth over GROWTH)
        best.setdefault(w.lower(), w)
    return set(best.values())


def image_b64(img):
    img = img.convert("RGB")
    img.thumbnail((MAX_SIDE, MAX_SIDE))
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=90)
    return base64.b64encode(buf.getvalue()).decode()


def ask_claude(img, card, system, model):
    body = {
        "model": model, "max_tokens": 1200, "temperature": 0,
        "system": [{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
        "tools": [TOOL], "tool_choice": {"type": "tool", "name": "save_card_text"},
        "messages": [{"role": "user", "content": [
            {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": image_b64(img)}},
            {"type": "text", "text": f"Card: {card.get('name')} ({card.get('type')}, {card['id']})."},
        ]}],
    }
    headers = {"x-api-key": os.environ["ANTHROPIC_API_KEY"], "anthropic-version": "2023-06-01",
               "content-type": "application/json"}
    for attempt in range(6):
        r = requests.post(API, json=body, headers=headers, timeout=120)
        if r.status_code in (429, 500, 502, 503, 529):
            time.sleep(min(60, 5 * 2 ** attempt))
            continue
        if r.status_code >= 400:
            raise RuntimeError(f"API {r.status_code}: {r.text[:300]}")
        j = r.json()
        out = next(b["input"] for b in j["content"] if b["type"] == "tool_use")
        for f in FIELDS + ("unsure_why",):
            if isinstance(out.get(f), str):
                out[f] = out[f].replace("“", '"').replace("”", '"').replace("’", "'").replace("‘", "'").strip() or None
        return out, j.get("usage", {})
    raise RuntimeError("API busy, gave up after retries")


def r2_loader():
    import boto3
    s3 = boto3.client("s3", endpoint_url=os.environ["R2_ENDPOINT"], region_name="auto",
                      aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
                      aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"])
    bucket = os.environ.get("R2_BUCKET", "jonin-scans")
    return lambda key: Image.open(io.BytesIO(s3.get_object(Bucket=bucket, Key=key)["Body"].read()))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true", help="read waiting cards and insert them (default: test only)")
    ap.add_argument("--types", default="Ninja", help="comma list: Ninja,Mission,Jutsu,Client")
    ap.add_argument("--model", default=MODEL)
    ap.add_argument("--limit", type=int, default=LIMIT, help="most cards read this run (usage cap)")
    ap.add_argument("--sample", type=int, default=SAMPLE)
    a = ap.parse_args()
    types = {t.strip() for t in a.types.split(",") if t.strip()}

    import supa
    rows = supa.select("card_text", {"select": "card_id,traits,ability,body,flavor,stats,source_scan"})
    meta = {c["id"]: c for c in supa.select("cards", {"select": "id,name,type"})}
    masters = {}
    for r in supa.select("enhanced_scans", {"select": "card_id,tag,r2_key", "r2_key": "not.is.null"}):
        if r["card_id"] and (r["card_id"] not in masters or (masters[r["card_id"]]["tag"] and not r["tag"])):
            masters[r["card_id"]] = r
    have = {r["card_id"]: r for r in rows}

    if a.write:
        todo = sorted(cid for cid in masters if cid not in have and meta.get(cid, {}).get("type") in types)
        print(f"{len(todo)} waiting {sorted(types)} cards with scans; reading {min(a.limit, len(todo))}")
        todo = todo[:a.limit]
        # typed cards only teach trait spellings; reader-made rows don't
        traits = known_traits([r for r in rows if not (r["source_scan"] or "").startswith(("ocr:", "claude:"))])
    else:
        todo = sorted(cid for cid, r in have.items() if cid in masters and meta.get(cid, {}).get("type") in types
                      and not (r["source_scan"] or "").startswith(("ocr:", "claude:")))[:a.limit]
        test = set(todo)   # test cards can't teach their own spellings
        traits = known_traits([r for cid, r in have.items() if cid not in test
                               and not (r["source_scan"] or "").startswith(("ocr:", "claude:"))])
        print(f"TEST: {len(todo)} typed {sorted(types)} cards, model {a.model}")

    system, load = system_prompt(traits), r2_loader()
    tok = collections.Counter()

    def one(cid):
        card = dict(meta[cid])
        out, usage = ask_claude(load(masters[cid]["r2_key"]), card, system, a.model)
        return cid, out, usage

    results, saved, hidden = [], 0, 0
    with cf.ThreadPoolExecutor(WORKERS) as ex:
        futs = [ex.submit(one, cid) for cid in todo]
        for f in cf.as_completed(futs):
            try:
                cid, out, usage = f.result()
            except Exception as e:
                print(f"skip: {e}", flush=True)
                continue
            for k in ("input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"):
                tok[k] += usage.get(k) or 0
            rec = {"card_id": cid, "name": meta[cid]["name"], "type": meta[cid]["type"], "read": out}
            if a.write:
                status = "hidden" if out.get("unsure") else "live"
                supa.insert("card_text", [{"card_id": cid, **{k: out.get(k) for k in FIELDS}, "status": status,
                                           "source_scan": "claude:" + masters[cid]["r2_key"]}],
                            ignore_duplicates=True, returning=False)
                saved += status == "live"
                hidden += status == "hidden"
                print(f"{status.upper():6} {cid}" + (f"  unsure: {out.get('unsure_why')}" if out.get("unsure") else ""),
                      flush=True)
            else:
                typed = have[cid]
                rec["typed"] = {k: typed.get(k) for k in FIELDS}
                rec["match"] = {k: same(k, out.get(k), typed.get(k)) for k in FIELDS}
                rec["similarity"] = round(difflib.SequenceMatcher(None, flat(out.get("body")),
                                                                  flat(typed.get("body"))).ratio(), 3)
                print(f"{cid:12} all={all(rec['match'].values())!s:5} " +
                      " ".join(f"{k}={'ok' if v else 'X'}" for k, v in rec["match"].items()) +
                      (" UNSURE" if out.get("unsure") else ""), flush=True)
            results.append(rec)

    os.makedirs(OUT, exist_ok=True)
    name = "claude_text_write" if a.write else "claude_text_test"
    json.dump({"model": a.model, "tokens": tok, "results": results}, open(f"{OUT}/{name}.json", "w"),
              indent=1, ensure_ascii=False)
    md = report(a, results, tok, saved, hidden)
    open(f"{OUT}/{name}.md", "w").write(md)
    print(md)


def report(a, results, tok, saved, hidden):
    n = len(results)
    L = [f"## Card text by Claude ({'WRITE' if a.write else 'TEST'}) — model `{a.model}`", "",
         f"Cards read: **{n}**. Tokens: input {tok['input_tokens']:,}, output {tok['output_tokens']:,}, "
         f"cache read {tok['cache_read_input_tokens']:,}, cache write {tok['cache_creation_input_tokens']:,}.", ""]
    if a.write:
        L += [f"Saved live: **{saved}**. Saved hidden (Claude unsure, needs David): **{hidden}**.", ""]
        unsure = [r for r in results if r["read"].get("unsure")]
        if unsure:
            L += ["### Unsure (hidden)", ""] + [f"- {r['card_id']} {r['name']}: {r['read'].get('unsure_why')}"
                                                for r in unsure] + [""]
        live = [r for r in results if not r["read"].get("unsure")]
        pick = random.Random().sample(live, min(a.sample, len(live)))
        L += [f"### Spot-check sample ({len(pick)})", ""]
        for r in pick:
            L.append(f"- **{r['card_id']} {r['name']}** — " + " / ".join(
                f"{k}: {r['read'].get(k)}" for k in FIELDS if r["read"].get(k)))
        return "\n".join(L) + "\n"
    if not n:
        return "\n".join(L) + "\nNothing read.\n"
    allok = sum(all(r["match"].values()) for r in results)
    L += [f"**All fields exactly right: {allok}/{n}**", ""]
    for k in FIELDS:
        L.append(f"- {k}: {sum(r['match'][k] for r in results)}/{n}")
    uns = [r for r in results if r["read"].get("unsure")]
    L += ["", f"Marked unsure: {len(uns)} (of those, wrong: {sum(not all(r['match'].values()) for r in uns)})",
          f"Wrong but NOT marked unsure (would go live wrong): "
          f"{sum(not all(r['match'].values()) and not r['read'].get('unsure') for r in results)}", "",
          "### Differences", ""]
    for r in sorted(results, key=lambda r: r["card_id"]):
        for k in FIELDS:
            if not r["match"][k]:
                L.append(f"- {r['card_id']} {r['name']} **{k}**\n  - read:  `{r['read'].get(k)}`\n"
                         f"  - typed: `{r['typed'].get(k)}`")
    return "\n".join(L) + "\n"


if __name__ == "__main__":
    main()
