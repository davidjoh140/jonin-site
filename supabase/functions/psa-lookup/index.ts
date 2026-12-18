// PSA cert lookup for jonin.cards (2026-11-26). Deployed to Supabase as Edge Function 'psa-lookup' (verify_jwt off; checks the JWT itself).
// Member call: POST {cert, card_id} with their Supabase JWT -> grade, PSA label, slab photos, and whether it matches card_id.
//   Results are cached per cert in psa_certs, so each cert costs PSA calls once. Members come first on PSA's
//   50 calls/day (psa_take with no reserve); over the limit the cert is queued and looked up later.
// Queue call: POST {drain:true} with x-drain-token (pg_cron job 'psa-queue', hourly) works through pending slabs.
// PSA token: Edge Function secret PSA_TOKEN (Supabase dashboard → Edge Functions → Secrets), same value as the GitHub secret.
// New PSA API (Dec 17 2026): PSA moved Jonin to developer.collectors.com ("PSA Cert API 1.0.0", app "jonin", 100 calls/day).
//   GET https://api.collectors.com/v1/developer/certificate/{cert}?sections=imaging with header x-api-key: <key>. One call
//   per cert (images come in the same call). Key: Edge Function secret PSA_API_KEY (or app_secrets 'psa_api_key').
//   When a key is set the new API is used; otherwise the old psacard.com token (which PSA now refuses with 403).
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const PSA = "https://api.psacard.com/publicapi";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const STOP = new Set(["THE", "OF", "A", "AN", "AND", "TO", "NO", "JUTSU", "STYLE", "NARUTO"]);
const words = (s: string) => (String(s || "").toUpperCase().match(/[A-Z0-9']+/g) || []).filter((w) => !STOP.has(w));
const key = (n: string) => String(n || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/(?<=[A-Z])0+(?=\d)/g, "").replace(/^0+(?=\d)/, "");
const digits = (n: string) => (String(n || "").match(/\d+/g) || []).join("").replace(/^0+/, "");

// Tolerate a pasted "bearer " prefix, quotes or whitespace around the token.
const clean = (t: string) => String(t || "").trim().replace(/^["']|["']$/g, "").replace(/^bearer\s+/i, "").trim();
let TOK = clean(Deno.env.get("PSA_TOKEN") || "");
let KEY = clean(Deno.env.get("PSA_API_KEY") || "");
async function psaKey() {
  if (!KEY) {
    const { data } = await sb.from("app_secrets").select("value").eq("name", "psa_api_key").maybeSingle();
    KEY = clean(data?.value || "");
  }
  return KEY;
}
async function psaToken() {
  if (await psaKey()) return KEY;
  if (!TOK) {
    const { data } = await sb.from("app_secrets").select("value").eq("name", "psa_token").maybeSingle();
    TOK = clean(data?.value || "");
  }
  return TOK;
}
const CALLS = async () => (await psaKey()) ? 1 : 2;   // PSA calls per cert: new API 1, old API 2 (cert + images)

// Every https image URL in the new API's response, front first (the imaging section's exact shape isn't documented).
function images(o: any) {
  const found: { url: string; path: string }[] = [];
  const walk = (v: any, path: string) => {
    if (typeof v === "string") { if (/^https:\/\/\S+\.(jpe?g|png|webp)(\?|$)/i.test(v)) found.push({ url: v, path }); }
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, path + "." + i));
    else if (v && typeof v === "object") Object.keys(v).forEach((k) => walk(v[k], path + "." + k + (typeof v.side === "string" ? ":" + v.side : "") + (typeof v.imageSide === "string" ? ":" + v.imageSide : "") + (v.isFront === true || v.IsFrontImage === true ? ":front" : v.isFront === false || v.IsFrontImage === false ? ":back" : "")));
  };
  walk(o, "");
  // The new API lists each side in several sizes (imageSide Front/Back; /thumbnail/, /small/ … in the URL): keep the original first.
  const sized = (u: string) => /\/(thumbnail|small|medium|large)\//i.test(u) ? 1 : 0;
  found.sort((a, b) => sized(a.url) - sized(b.url));
  const front = found.find((f) => /front/i.test(f.path) || /front/i.test(f.url)) || found.find((f) => !/back|reverse/i.test(f.path + f.url)) || null;
  const back = found.find((f) => f !== front && (/back|reverse/i.test(f.path) || /back|reverse/i.test(f.url))) || null;
  return { front: front?.url || null, back: back?.url || null };
}

async function fetchCertNew(cert: string, key: string) {
  const r = await fetch(`https://api.collectors.com/v1/developer/certificate/${cert}?sections=imaging`, { headers: { "x-api-key": key, Accept: "application/json" } });
  if (r.status === 404) return { status: "not_found" };
  if (!r.ok) throw new Error(`PSA (new API) ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = await r.json();
  if (!j || !j.number) return { status: "not_found" };
  const sp = j.specDetails || {}, cat = sp.categoryDetails || {}, subj = (sp.subjectDetails || []).map((x: any) => x.name).filter(Boolean).join(" ");
  const g = j.gradeValue != null ? String(j.gradeValue) : "";
  // Same field names as the old API, so matchCard and the rest keep working.
  const info = { CertNumber: j.number, CardNumber: sp.itemNumber || "", Subject: subj || sp.description || "",
    CardGrade: [j.gradeShortDescription, g].filter(Boolean).join(" "), Year: cat.yearIssued || "", Brand: cat.setName || cat.baseSet || "",
    Variety: sp.variety || sp.varietyPedigree || "", Description: sp.description || "", api: "collectors", raw: j };
  const im = images(j);
  return { status: "ok", info, front: im.front, back: im.back };
}

async function fetchCert(cert: string) {
  const key = await psaKey();
  if (key) return fetchCertNew(cert, key);
  const tok = await psaToken();
  if (!tok) throw new Error("PSA token not set");
  const h = { Authorization: `bearer ${tok}` };
  const r = await fetch(`${PSA}/cert/GetByCertNumber/${cert}`, { headers: h });
  if (r.status === 404) return { status: "not_found" };
  if (!r.ok) throw new Error(`PSA ${r.status} (token ${tok.length} chars): ${(await r.text()).slice(0, 200)}`);
  const info = (await r.json())?.PSACert;
  if (!info || !info.CertNumber) return { status: "not_found" };
  const ri = await fetch(`${PSA}/cert/GetImagesByCertNumber/${cert}`, { headers: h });
  const imgs = ri.ok ? await ri.json() : [];
  const front = (imgs || []).find((i: any) => i.IsFrontImage)?.ImageURL || null;
  const back = (imgs || []).find((i: any) => i.IsFrontImage === false)?.ImageURL || null;
  return { status: "ok", info, front, back };
}

// Which card in the list this cert is: same number (dashes/zeros ignored; digits-only PSA numbers compare digits) and a shared name word.
async function matchCard(info: any, prefer?: string) {
  const d = digits(info.CardNumber);
  if (!d) return null;
  const { data } = await sb.from("cards").select("id,number,name").ilike("number", `%${d}%`).limit(5000);   // short numbers like N-US-004 ("4") match thousands; 200 cut real hits off
  const subj = new Set(words(info.Subject));
  const pnum = String(info.CardNumber || "");
  const hits = (data || []).filter((c: any) => {
    const numOk = /[A-Za-z]/.test(pnum) ? key(c.number) === key(pnum) : digits(c.number) === d;
    return numOk && words(c.name).some((w) => subj.has(w));
  });
  if (prefer && hits.some((c: any) => c.id === prefer)) return prefer;
  return hits[0]?.id || null;
}

async function lookup(cert: string, prefer?: string) {
  try {
    const res: any = await fetchCert(cert);
    let row: any = { cert, status: res.status, fetched_at: new Date().toISOString() };
    if (res.status === "ok") {
      const i = res.info, m = String(i.CardGrade || "").match(/(\d+(?:\.5)?)\s*$/);
      row = { ...row, card_id: await matchCard(i, prefer), grade: m ? m[1] : null, grade_label: i.CardGrade || null,
        subject: i.Subject || null, card_number: i.CardNumber || null, year: i.Year || null, brand: i.Brand || null,
        variety: i.Variety || null, front: res.front, back: res.back, info: i };
    }
    await sb.from("psa_certs").upsert(row);
    return row;
  } catch (e) {
    const row = { cert, status: "error", info: { error: String((e as Error).message || e) }, fetched_at: new Date().toISOString() };
    await sb.from("psa_certs").upsert(row);
    return row;
  }
}

const out = (r: any, card_id?: string) => r.status === "ok"
  ? { status: "ok", grade: r.grade, grade_label: r.grade_label, subject: r.subject, card_number: r.card_number, year: r.year,
      brand: r.brand, variety: r.variety, front: r.front, back: r.back, match: !!card_id && r.card_id === card_id, matched_card_id: r.card_id }
  : r.status === "not_found" ? { status: "not_found" } : { status: "queued" };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const body = await req.json().catch(() => ({}));

  if (body.drain) {
    const { data: sec } = await sb.from("app_secrets").select("value").eq("name", "drain_token").single();
    if (!sec || req.headers.get("x-drain-token") !== sec.value) return json({ error: "no" }, 401);
    if (!(await psaToken())) return json({ done: 0, reason: "no token yet" });
    const { data: certs } = await sb.rpc("psa_pending_certs", { p_limit: 20 });
    let done = 0;
    for (const cert of (certs || []) as string[]) {
      const { data: ok } = await sb.rpc("psa_take", { p_calls: await CALLS(), p_reserve: 0 });
      if (!ok) break;
      await lookup(cert); done++;
    }
    return json({ done });
  }

  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = await sb.auth.getUser(jwt);
  if (!u?.user) return json({ error: "Sign in to look up a cert." }, 401);
  const cert = String(body.cert || "").replace(/\D/g, "");
  const card_id = body.card_id ? String(body.card_id) : undefined;
  if (!/^\d{6,10}$/.test(cert)) return json({ status: "bad_cert" });

  const { data: cached } = await sb.from("psa_certs").select("*").eq("cert", cert).maybeSingle();
  if (cached && cached.status !== "error") {
    if (cached.status === "ok" && card_id && !cached.card_id) {
      // cached with no card match yet: try again against this card (no PSA call needed)
      const m = await matchCard(cached.info, card_id);
      if (m) { await sb.from("psa_certs").update({ card_id: m }).eq("cert", cert); cached.card_id = m; }
    }
    return json(out(cached, card_id));
  }
  if (!(await psaToken())) return json({ status: "queued", reason: "no_token" });

  // One locked database call (db/064): member cap, cert claim, PSA call budget and request log all at once,
  // so requests sent at the same moment can't slip past the cap or pay twice for the same cert.
  const { data: claim, error: claimErr } = await sb.rpc("psa_member_claim", { p_user: u.user.id, p_cert: cert });
  if (claimErr || claim !== "go") {
    if (claim === "busy") {
      // someone else may have just finished this cert: reuse it if so
      const { data: now } = await sb.from("psa_certs").select("*").eq("cert", cert).maybeSingle();
      if (now && now.status !== "error") return json(out(now, card_id));
    }
    // db/142: over the member's monthly PSA pool -> 'limit' (not queued); the site offers Jonin Club / Quick add.
    if (claim === "limit") {
      const { data: al } = await sb.rpc("scan_allowance", { p_uid: u.user.id });
      return json({ status: "limit", reason: "limit", paid: !!al?.paid, limit: al?.graded_limit ?? null, shared: !!al?.shared });
    }
    return json({ status: "queued", reason: claimErr ? "error" : claim });
  }
  try {
    return json(out(await lookup(cert, card_id), card_id));
  } finally {
    await sb.from("psa_inflight").delete().eq("cert", cert);
  }
});
