// Jonin Hub → Featured slabs helper (2026-12-06). Deployed as Edge Function 'hub-featured' (verify_jwt off).
// The Hub artifact talks to Supabase only through SQL, so it calls this with net.http_post (x-drain-token from
// app_secrets) and reads the answer from net._http_response.
//   {action:'photo', card_id, b64, type} or {action:'photo', card_id, url} -> uploads the slab photo to the public 'featured-slabs' bucket, returns {url}
//   {action:'psa', cert, card_id?}        -> PSA cert lookup (cached in psa_certs; uses the shared PSA daily budget)
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
const PSA = "https://api.psacard.com/publicapi";
const STOP = new Set(["THE", "OF", "A", "AN", "AND", "TO", "NO", "JUTSU", "STYLE", "NARUTO"]);
const words = (s: string) => (String(s || "").toUpperCase().match(/[A-Z0-9']+/g) || []).filter((w) => !STOP.has(w));
const key = (n: string) => String(n || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/(?<=[A-Z])0+(?=\d)/g, "").replace(/^0+(?=\d)/, "");
const digits = (n: string) => (String(n || "").match(/\d+/g) || []).join("").replace(/^0+/, "");
const clean = (t: string) => String(t || "").trim().replace(/^["']|["']$/g, "").replace(/^bearer\s+/i, "").trim();

async function psaToken() {
  let t = clean(Deno.env.get("PSA_TOKEN") || "");
  if (!t) { const { data } = await sb.from("app_secrets").select("value").eq("name", "psa_token").maybeSingle(); t = clean(data?.value || ""); }
  return t;
}

// Same matching as psa-lookup: same card number (dashes/zeros ignored) and a shared name word.
async function matchCard(info: any, prefer?: string) {
  const d = digits(info?.CardNumber);
  if (!d) return null;
  const { data } = await sb.from("cards").select("id,number,name").ilike("number", `%${d}%`).limit(200);
  const subj = new Set(words(info.Subject));
  const pnum = String(info.CardNumber || "");
  const hits = (data || []).filter((c: any) => (/[A-Za-z]/.test(pnum) ? key(c.number) === key(pnum) : digits(c.number) === d) && words(c.name).some((w) => subj.has(w)));
  if (prefer && hits.some((c: any) => c.id === prefer)) return prefer;
  return hits[0]?.id || null;
}

const out = (r: any) => r.status === "ok"
  ? { status: "ok", grade: r.grade, grade_label: r.grade_label, subject: r.subject, card_number: r.card_number, front: r.front, matched_card_id: r.card_id }
  : { status: r.status };

async function psa(cert: string, card_id?: string) {
  const { data: cached } = await sb.from("psa_certs").select("*").eq("cert", cert).maybeSingle();
  if (cached && cached.status !== "error") {
    if (cached.status === "ok" && !cached.card_id) {
      const m = await matchCard(cached.info, card_id);
      if (m) { await sb.from("psa_certs").update({ card_id: m }).eq("cert", cert); cached.card_id = m; }
    }
    return out(cached);
  }
  const tok = await psaToken();
  if (!tok) return { status: "no_token" };
  const { data: ok } = await sb.rpc("psa_take", { p_calls: 2, p_reserve: 0 });
  if (!ok) return { status: "limit" };
  const h = { Authorization: `bearer ${tok}` };
  const r = await fetch(`${PSA}/cert/GetByCertNumber/${cert}`, { headers: h });
  if (r.status === 404) { await sb.from("psa_certs").upsert({ cert, status: "not_found", fetched_at: new Date().toISOString() }); return { status: "not_found" }; }
  if (!r.ok) return { status: "error", error: `PSA ${r.status}` };
  const i = (await r.json())?.PSACert;
  if (!i?.CertNumber) return { status: "not_found" };
  const ri = await fetch(`${PSA}/cert/GetImagesByCertNumber/${cert}`, { headers: h });
  const imgs = ri.ok ? await ri.json() : [];
  const m = String(i.CardGrade || "").match(/(\d+(?:\.5)?)\s*$/);
  const row = { cert, status: "ok", fetched_at: new Date().toISOString(), card_id: await matchCard(i, card_id), grade: m ? m[1] : null,
    grade_label: i.CardGrade || null, subject: i.Subject || null, card_number: i.CardNumber || null, year: i.Year || null, brand: i.Brand || null,
    variety: i.Variety || null, front: (imgs || []).find((x: any) => x.IsFrontImage)?.ImageURL || null,
    back: (imgs || []).find((x: any) => x.IsFrontImage === false)?.ImageURL || null, info: i };
  await sb.from("psa_certs").upsert(row);
  return out(row);
}

Deno.serve(async (req) => {
  const { data: sec } = await sb.from("app_secrets").select("value").eq("name", "drain_token").single();
  if (!sec || req.headers.get("x-drain-token") !== sec.value) return json({ error: "no" }, 401);
  const body = await req.json().catch(() => ({}));
  try {
    if (body.action === "psa") {
      const cert = String(body.cert || "").replace(/\D/g, "");
      if (!/^\d{6,10}$/.test(cert)) return json({ status: "bad_cert" });
      return json(await psa(cert, body.card_id ? String(body.card_id) : undefined));
    }
    if (body.action === "photo") {
      let type = /^image\/(jpeg|png|webp)$/.test(body.type) ? body.type : "image/jpeg";
      let bytes: Uint8Array;
      if (body.url) {   // copy a photo from a link into the bucket
        if (!/^https:\/\//.test(String(body.url))) return json({ error: "https links only" }, 400);
        const r = await fetch(String(body.url));
        if (!r.ok) return json({ error: `couldn't fetch the photo (${r.status})` }, 400);
        const ct = (r.headers.get("content-type") || "").split(";")[0];
        if (/^image\/(jpeg|png|webp)$/.test(ct)) type = ct;
        bytes = new Uint8Array(await r.arrayBuffer());
      } else bytes = Uint8Array.from(atob(String(body.b64 || "")), (c) => c.charCodeAt(0));
      if (bytes.length < 500 || bytes.length > 8e6) return json({ error: "bad image" }, 400);
      const path = String(body.card_id || "slab").replace(/[^A-Za-z0-9-]/g, "-") + "-" + Date.now() + "." + type.split("/")[1].replace("jpeg", "jpg");
      const up = await sb.storage.from("featured-slabs").upload(path, bytes, { contentType: type, upsert: false });
      if (up.error) return json({ error: up.error.message }, 500);
      return json({ url: sb.storage.from("featured-slabs").getPublicUrl(path).data.publicUrl });
    }
    return json({ error: "unknown action" }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
