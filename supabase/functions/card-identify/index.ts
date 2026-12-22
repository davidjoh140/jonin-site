// card-identify (David, Dec 17 2026): the raw card Snap scanner on jonin.cards (public/slab-scan.js, Raw card mode).
// A signed-in member sends one phone photo; Gemini reads the card's name and collector number; Jonin finds the card.
//   1. Gemini Flash-Lite reads it (cheap). The card is looked up by name first, then the number picks among that name's
//      cards (Flash-Lite read all 4 test names right but missed "US" and misread one number under glare).
//   2. If name + number don't point to exactly one card, the same photo is read again by Gemini Flash.
//   3. Still not one card: the member gets that name's cards to pick from.
// Allowance per member: db/142 scan_allowance() (free 10 a month shared with PSA certs, Jonin Club unlimited raw with a
//   hidden 3,000/day guard, admins no limit). Counted from card_snaps (db/130): only reads that found a card (ok / pick).
// POST {image: <base64 jpeg>} with the member's Supabase JWT ->
//   {status: 'ok'|'pick'|'no_match'|'limit'|'error', card_id?, candidates?, read?, edition?, left?, limit?, period?}
// Gemini key: Edge Function secret GEMINI_API_KEY (or app_secrets 'gemini_api_key').
// Bench mode (Dec 18, db/134): header x-bench-key = app_secrets 'scan_bench_key' -> no sign-in, no allowance, nothing
//   written to card_snaps; the answer adds steps/models/how so pipeline/scan_bench.py can score it.
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const LITE = "gemini-flash-lite-latest", FLASH = "gemini-flash-latest";   // PLACEHOLDER model choice

let benchKey = "";
async function isBench(k: string) {
  if (!k || k.length < 20) return false;
  if (!benchKey) { const { data } = await sb.from("app_secrets").select("value").eq("name", "scan_bench_key").maybeSingle(); benchKey = String(data?.value || ""); }
  return !!benchKey && k === benchKey;
}

async function geminiKey() {
  const k = (Deno.env.get("GEMINI_API_KEY") || "").trim();
  if (k) return k;
  const { data } = await sb.from("app_secrets").select("value").eq("name", "gemini_api_key").maybeSingle();
  return String(data?.value || "").trim();
}

const PROMPT = `This is a phone photo of one Bandai Naruto Collectible Card Game card (English, 2002-2010), possibly in a sleeve or toploader, possibly foil.
Read what is printed on it and answer with JSON only:
{"name": the card's title exactly as printed (the big name),
 "number": the collector number printed at the bottom left next to the set symbol, exactly as printed including any letters (e.g. "525", "us032", "1165"), or null if you can't read it,
 "edition": "1st Edition" if a "1st Edition" stamp is printed on the card, else null,
 "foil": true if the card is holographic / foil / shiny, else false,
 "sure": true only if you can clearly read both the name and the number}`;

// Thinking off for speed (the first real snaps took ~7 s). Newer models take thinkingLevel, older ones thinkingBudget;
// a model that refuses one setting gets the next. Which one worked is remembered per model for this server instance.
// low = Gemini's low-detail image setting (about a quarter of the image tokens, usually faster); dropped if refused.
const THINK = [{ thinkingLevel: "minimal" }, { thinkingBudget: 0 }, null];
const thinkOk: Record<string, number> = {};
let lowOk = true;
/* Hedged request (Dec 17, speed): Gemini's reply time swings 1-6 s on the same read (its queue, not the photo). If no
   reply comes within HEDGE_MS, the same request is sent again and whichever answers first is used; the other is
   cancelled. Costs a second read only on the slow ones. PLACEHOLDER: HEDGE_MS. */
const HEDGE_MS = 2200;
function hedged(url: string, init: RequestInit): Promise<Response> {
  const a1 = new AbortController(), a2 = new AbortController();
  let second: Promise<Response> | null = null, timer = 0;
  const first = fetch(url, { ...init, signal: a1.signal });
  const late = new Promise<Response>((ok, no) => { timer = setTimeout(() => { second = fetch(url, { ...init, signal: a2.signal }); second.then(ok, no); }, HEDGE_MS); });
  return Promise.any([first.then((r) => { clearTimeout(timer); a2.abort(); return r; }), late.then((r) => { a1.abort(); return r; })]);
}
async function ask(model: string, key: string, image: string, low = false, prompt = PROMPT, extra: any[] = []) {
  const t0 = Date.now();
  for (let i = thinkOk[model] ?? 0; i < THINK.length; i++) {
    const useLow = low && lowOk;
    const r = await hedged(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: "image/jpeg", data: image } }, ...extra, { text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0, ...(useLow ? { mediaResolution: "MEDIA_RESOLUTION_LOW" } : {}),
          ...(THINK[i] ? { thinkingConfig: THINK[i] } : {}) } }) });
    if (r.status === 400) {
      const t = await r.text();
      if (useLow && /mediaResolution|media_resolution/i.test(t)) { lowOk = false; i--; continue; }   // this model refuses low detail
      if (i < THINK.length - 1) continue;                                                           // try the next thinking setting
      return { error: `gemini 400: ${t.slice(0, 200)}`, ms: Date.now() - t0 };
    }
    thinkOk[model] = i;
    if (!r.ok) return { error: `gemini ${r.status}: ${(await r.text()).slice(0, 200)}`, ms: Date.now() - t0 };
    const j = await r.json();
    const txt = j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "";
    const meta = { ms: Date.now() - t0, think: i, low: useLow, tokens: j?.usageMetadata || null };
    /* Gemini sometimes answers [ {...} ] instead of {...} (found by the scan bench, Dec 18: ~6 of 8 bench misses and 10
       real snaps read the card right but came back "no card"). Take the first object in the list. */
    try {
      let rd = JSON.parse(txt.replace(/^```(json)?|```$/g, "").trim());
      if (Array.isArray(rd)) rd = rd.find((x: any) => x && typeof x === "object" && !Array.isArray(x)) || null;
      if (!rd || typeof rd !== "object") return { error: "bad reply: " + txt.slice(0, 120), ...meta };
      return { read: rd, ...meta };
    } catch (_) { return { error: "bad reply: " + txt.slice(0, 120), ...meta }; }
  }
  return { error: "no setting worked", ms: Date.now() - t0 };
}

const norm = (s: string) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const digits = (s: string) => (String(s || "").match(/\d+/g) || []).join("").replace(/^0+/, "");
const isUS = (s: string) => /us/i.test(String(s || ""));
function lev(a: string, b: string) {
  const p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { let prev = p[0]; p[0] = i; for (let j = 1; j <= b.length; j++) { const t = p[j]; p[j] = Math.min(p[j] + 1, p[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; } }
  return p[b.length];
}

// Name first, then the number picks among that name's cards.
/* Card list kept in memory (David, Dec 17: scans slow while the database is busy). The ~4,350 cards (id, number, name)
   are loaded once per server instance and matched here, so a scan doesn't wait on the database to find its card.
   Reloaded in the background after CARDS_TTL_MS, so new cards show up within that time. PLACEHOLDER: CARDS_TTL_MS. */
const CARDS_TTL_MS = 30 * 60_000;
let cardsList: { id: string; number: string; name: string; lname: string; nname: string }[] | null = null, cardsAt = 0;
let cardsLoading: Promise<void> | null = null;
function loadCards() {
  cardsLoading = cardsLoading || (async () => {
    const out: any[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from("cards").select("id,number,name").order("id").range(from, from + 999);
      if (error) { console.error("cards load", error.message); return; }
      out.push(...(data || []).map((c: any) => ({ ...c, lname: String(c.name || "").toLowerCase(), nname: norm(c.name) })));
      if (!data || data.length < 1000) break;
    }
    if (out.length) { cardsList = out; cardsAt = Date.now(); }
  })().finally(() => { cardsLoading = null; });
  return cardsLoading;
}
async function allCards() {
  if (!cardsList) await loadCards();                                     // first scan on a fresh instance waits once
  else if (Date.now() - cardsAt > CARDS_TTL_MS) loadCards();            // stale: answer now, refresh behind it
  return cardsList || [];
}
loadCards();   // start loading as soon as the instance boots

async function findCard(read: any) {
  const name = String(read?.name || "").trim(), n = norm(name);
  if (!n.length) return { status: "no_match", candidates: [] as string[] };
  const cards = await allCards(), lname = name.toLowerCase();
  let same: any[] = cards.filter((c) => c.lname === lname);
  /* Same letters, different punctuation or spacing (Dec 18, scan bench: Gemini wrote "Pain [Deva Path]" for
     "Pain (Deva Path)" and it came back "no card"): match on letters and digits only. */
  if (!same.length) same = cards.filter((c) => c.nname === n);
  /* Short names (Dec 18, scan bench: "Ao" read right every time but came back "no card"). Cards named "A", "Ao", "Io"
     exist, so a 1-2 letter name is kept when it matches a card name exactly; too short to guess a misread from. */
  if (n.length < 3 && !same.length) return { status: "no_match", candidates: [] as string[] };
  if (!same.length) {   // a slightly misread name: closest names that share a word
    const w = name.split(/\s+/).sort((a, b) => b.length - a.length)[0].toLowerCase();
    const data = cards.filter((c) => c.lname.includes(w));
    let best = 99; const byName: Record<string, any[]> = {};
    (data || []).forEach((c: any) => { (byName[c.name] = byName[c.name] || []).push(c); });
    let pick: any[] = [];
    Object.keys(byName).forEach((k) => { const d = lev(norm(k), n); if (d < best) { best = d; pick = byName[k]; } });
    same = best <= Math.max(2, Math.round(n.length * 0.2)) ? pick : [];
  }
  if (!same?.length) return { status: "no_match", candidates: [] as string[] };
  const num = String(read?.number || ""), d = digits(num), us = isUS(num);
  const exact = d ? same.filter((c: any) => digits(c.number) === d && isUS(c.number) === us) : [];
  if (exact.length === 1) return { status: "ok", card_id: exact[0].id, how: "name+number", candidates: same.map((c: any) => c.id) };
  // same name + number in more than one set (e.g. a tin reprint): a clear read, the member picks the set; no reread
  if (exact.length > 1) return { status: "pick", final: true, how: "name+number, several sets", candidates: exact.map((c: any) => c.id) };
  const loose = d ? same.filter((c: any) => digits(c.number) === d) : [];
  if (loose.length === 1) return { status: "ok", card_id: loose[0].id, how: "name+digits", candidates: same.map((c: any) => c.id) };
  if (loose.length > 1) return { status: "pick", final: true, how: "name+digits, several sets", candidates: loose.map((c: any) => c.id) };
  if (same.length === 1) return { status: "ok", card_id: same[0].id, how: "name only (one card)", candidates: [same[0].id] };
  // not settled: that name's cards, the closest numbers first
  const ranked = same.map((c: any) => ({ id: c.id, d: d ? lev(digits(c.number), d) : 0 })).sort((a: any, b: any) => a.d - b.d);
  return { status: "pick", candidates: ranked.map((x: any) => x.id) };
}

/* Set check (David, Dec 18: "it's always a set symbol"). When the name and number are read clearly but that card is in
   more than one set (reprints: Tournament Packs, tins), one more Flash-Lite read looks at the mark next to the number:
   Tournament Pack cards print a "TP1".."TP4" badge there; main sets print their set symbol (jonin.cards/symbols/<set>.png
   is sent along to compare); tin versions are alternate art (art over the whole card, name across the top). Found
   -> that card; not sure -> the pick list as before. Scan bench, Dec 18: 25 of 299 photos ended on such a pick list.
   Promos ("P") have no symbol on file and are described loosely; two loose options -> no check (PRUS010 / PRUS010b). */
const SYM: Record<string, string | null> = {};
function b64(u: Uint8Array) { let t = ""; for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(t); }
async function symbolImg(set: string) {
  if (set in SYM) return SYM[set];
  let v: string | null = null;
  if (/^\d+$/.test(set)) {
    try { const r = await fetch(`https://jonin.cards/symbols/${set}.png`); if (r.ok) v = b64(new Uint8Array(await r.arrayBuffer())); } catch (_) { /* no symbol */ }
  }
  SYM[set] = v; return v;
}
async function pickSet(key: string, image: string, ids: string[]) {
  const L = "ABCD", extra: any[] = [], lines: string[] = []; let loose = 0;
  for (let i = 0; i < ids.length; i++) {
    const set = ids[i].split(":")[0], x = L[i];
    if (/^TP\d$/i.test(set)) lines.push(`${x}: a small badge with the text "${set.toUpperCase()}" printed right next to the collector number.`);
    else if (/^T\d$/i.test(set)) lines.push(`${x}: the tin alternate-art version: the art covers the whole card and the card name is printed across the top; no large white text box.`);
    else if (/^\d+$/.test(set)) {
      const im = await symbolImg(set);
      if (im) { extra.push({ text: `Set symbol for option ${x} (shown as a light silhouette):` }, { inline_data: { mime_type: "image/png", data: im } });
        lines.push(`${x}: the regular printing: next to the collector number is the set symbol shown for option ${x}; no "TP" badge; normal layout with a white text box.`); }
      else { loose++; lines.push(`${x}: the regular printing: a set symbol (not a "TP" badge) next to the collector number; normal layout.`); }
    } else { loose++; lines.push(`${x}: a promo printing of the same card.`); }
  }
  if (loose > 1) return { error: "no way to tell these apart", ms: 0 };
  const prompt = `The first image is a phone photo of one Naruto CCG card. It is one of these printings of the same card, which differ in the small mark next to the collector number at the bottom left (or, for tin versions, in the whole layout):
${lines.join("\n")}
Look closely at the bottom left next to the collector number, and at the layout. Answer with JSON only:
{"option": the letter of the matching printing, or null if you can't tell, "sure": true only if the mark or layout clearly matches that option}`;
  const r: any = await ask(LITE, key, image, false, prompt, extra);
  const i = r.read ? L.indexOf(String(r.read.option || "").trim().toUpperCase().slice(0, 1)) : -1;
  return { ...r, card_id: i >= 0 && i < ids.length && r.read?.sure !== false ? ids[i] : null, option: r.read?.option ?? null };
}

async function allowance(uid: string) {
  // db/142 scan_allowance (David, Dec 18): free 10 scans a month shared with PSA certs, Jonin Club unlimited raw
  // (hidden 3,000/day guard, period 'guard'), admins no limit. Old rules while jonin_switches.scan_paywall is off.
  const { data: a } = await sb.rpc("scan_allowance", { p_uid: uid });
  if (!a) return { limit: null, used: 0, period: "none", paid: false, shared: false };
  return { limit: a.raw_limit ?? null, used: a.raw_used || 0, period: a.raw_period || "none", paid: !!a.paid, shared: !!a.shared };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  /* Fewer waits on the database (David, Dec 17): sign-in check and reading the photo run together, then the allowance
     and the Gemini key together; the scan log is saved after the answer is sent. */
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const bench = await isBench(req.headers.get("x-bench-key") || "");
  const [{ data: u }, body] = await Promise.all([bench ? Promise.resolve({ data: { user: { id: "bench" } } } as any) : sb.auth.getUser(jwt), req.json().catch(() => ({}))]);
  if (!u?.user) return json({ status: "signin" }, 401);
  const [al, key] = await Promise.all([bench ? Promise.resolve({ limit: null, used: 0, period: "none", paid: true, shared: false }) : allowance(u.user.id), body.check ? Promise.resolve("") : geminiKey()]);
  const left = (x: number) => al.limit == null || al.period === "guard" ? null : Math.max(0, al.limit - al.used - x);
  if (body.check) return json({ status: "allowance", left: left(0), limit: al.period === "guard" ? null : al.limit, period: al.period, paid: al.paid, shared: al.shared });
  /* Settled by art (David, Dec 22: "yes should count as scans"). When a quick try read the name and the phone's art match
     then found the card, the phone says which card: that try ("retry", not counted) becomes a found card, so it counts
     like any other scan. Only this member's own latest try, a few minutes old at most, and only a card with that name. */
  if (body.settled) {
    if (bench) return json({ status: "error", reason: "bench" });
    const id = String(body.settled).slice(0, 40);
    const { data: t } = await sb.from("card_snaps").select("id,read,candidates").eq("user_id", u.user.id).eq("status", "retry")
      .gte("at", new Date(Date.now() - 3 * 60_000).toISOString()).order("at", { ascending: false }).limit(1).maybeSingle();
    const cards = await allCards(), c = cards.find((x) => x.id === id), was = t && cards.find((x) => x.id === (t.candidates || [])[0]);
    if (!t || !c || !was || c.nname !== was.nname) return json({ status: "error", reason: "settled" });
    const { data: done, error } = await sb.from("card_snaps").update({ status: "ok", card_id: id, how: "name + art", read: { ...(t.read || {}), _fresh: body.fresh === true } })
      .eq("id", t.id).eq("status", "retry").select("id");
    if (error || !done?.length) return json({ status: "error", reason: "settled" });
    return json({ status: "ok", card_id: id, left: left(1), limit: al.limit, period: al.period });
  }
  if (al.limit != null && al.used >= al.limit) return json({ status: "limit", left: 0, limit: al.limit, period: al.period, paid: al.paid, shared: al.shared });
  const image = String(body.image || "");
  if (image.length < 1000 || image.length > 4_000_000) return json({ status: "error", reason: "image" });
  if (!key) return json({ status: "error", reason: "no_key" });

  /* Speed (David, Dec 17): 1. Flash-Lite at low image detail (fastest). 2. Not settled: Flash-Lite again at full detail
     (the small number may need it). 3. Still not settled and a number was read (a misread, not a missing number):
     Flash. A read with no number visible skips Flash (it can't find what isn't in the photo) and goes to the pick list. */
  const t0 = Date.now(); let models = "lite-low"; const steps: any = {};
  const step = (k: string, x: any) => { steps[k] = { ms: x.ms, think: x.think, low: x.low, tokens: x.tokens?.totalTokenCount ?? null, err: x.error || null }; };
  const better = (r1: any, r2: any) => r2.status === "ok" || (r1.status !== "ok" && r1.status !== "pick");   // a full-detail ok replaces a low-detail ok
  let a: any = await ask(LITE, key, image, true); step("lite_low", a);
  const tl = Date.now();
  let res: any = a.read ? await findCard(a.read) : { status: a.error?.startsWith("bad") ? "bad_reply" : "gemini_error" };
  steps.lookup_ms = Date.now() - tl;   // card lookup time (in memory, should be a few ms)
  // low detail but Gemini says it isn't sure of the name or number: check at full detail before trusting it
  /* Quick tries (David, Dec 17: "still taking like 10 secs"). The camera sends a new photo as soon as an answer comes
     back, so its first two tries per card are quick: Flash-Lite at low detail only, no rereads. A quick try that reads
     the name but can't settle the number answers "retry" (not counted toward the allowance) and the phone tries the next
     photo; the third try gets the full rereads below. hint = the name read on the try before, used when this photo shows
     the number but not the name. */
  const quick = !!body.quick, hint = String(body.hint || "").slice(0, 80);
  if (hint && a.read && res.status !== "ok" && norm(a.read.name || "").length < 3 && a.read.number) {
    const rh = await findCard({ ...a.read, name: hint });
    if (rh.status === "ok") { res = { ...rh, how: rh.how + " (name from the try before)" }; a.read = { ...a.read, name: hint }; }
  }
  if (quick) {
    if (res.status === "pick" && !res.final) res = { ...res, status: "retry" };
  }
  const sawName = !quick && norm(a.read?.name || "").length >= 2;   // no name at all = no card in view: don't reread, answer now
  if (sawName && ((res.status !== "ok" && !res.final) || (res.status === "ok" && a.read?.sure === false))) {
    const b: any = await ask(LITE, key, image, false); step("lite", b); models = "lite-low+lite";
    if (b.read) { const r2 = await findCard(b.read); if (better(res, r2)) { res = r2; a = b; } }
  }
  if (!quick && res.status !== "ok" && !res.final && a.read?.number) {
    const c: any = await ask(FLASH, key, image, false); step("flash", c); models += "+flash";
    if (c.read) { const r3 = await findCard(c.read); if (better(res, r3)) { res = r3; a = c; } }
  }
  if (res.status === "pick" && res.final && (res.candidates || []).length >= 2 && res.candidates.length <= 4) {
    const sc: any = await pickSet(key, image, res.candidates); step("set", sc); steps.set.option = sc.option; models += "+set";
    if (sc.card_id) res = { ...res, status: "ok", card_id: sc.card_id, how: res.how + " + set mark" };
  }
  const read = a.read || null, ms = Date.now() - t0;
  if (bench) return json({ status: res.status, final: !!res.final, card_id: res.card_id || null, candidates: (res.candidates || []).slice(0, 60),
    read, how: res.how || (a.error ? String(a.error).slice(0, 200) : null), models, steps, ms });
  // _fresh (Dec 19): the phone says this read is a new card or a copy held up again (db/147 counts it even when the same
  // card was scanned minutes before); rereads of a card that never left the camera are sent without it.
  const saved = sb.from("card_snaps").insert({ user_id: u.user.id, status: res.status, models, ms, read: { ...(read || { error: a.error || null }), _steps: steps, _kb: Math.round(image.length * 0.75 / 1024), _fresh: body.fresh === true }, card_id: res.card_id || null, how: res.how || (a.error ? String(a.error).slice(0, 200) : null), candidates: (res.candidates || []).slice(0, 60) });
  const bg = Promise.resolve(saved).then(({ error }: any) => { if (error) console.error("card_snaps insert", error.message); });
  try { (globalThis as any).EdgeRuntime?.waitUntil(bg); } catch (_) { /* older runtime: the insert still runs */ }
  if (res.status === "gemini_error" || res.status === "bad_reply") return json({ status: "error", reason: "read", left: left(0) });
  return json({ status: res.status, final: !!res.final, card_id: res.card_id || null, candidates: (res.candidates || []).slice(0, 60), read,
    edition: read?.edition ? "1st Edition" : null, foil: !!read?.foil, left: left(res.status === "ok" || res.status === "pick" ? 1 : 0), limit: al.limit, period: al.period, ms });
});

