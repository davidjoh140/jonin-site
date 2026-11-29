// Copies seller photos (sell_lead_photos rows with no b64) into the database as base64, shrunk to max 1400px,
// because the Jonin Buying Desk page can't load outside images (its sandbox blocks other sites).
// Called every minute by pg_cron through kick_sell_photos(). Auth: x-drain-token = app_secrets.drain_token.
// 2026-11-29: downloads with the service key (storage API), not the public link, so the sell-photos
// bucket can be private (David: seller photos private).
import { createClient } from "npm:@supabase/supabase-js@2";
import { decode, Image } from "https://deno.land/x/imagescript@1.3.0/mod.ts";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const OK = Deno.env.get("SUPABASE_URL") + "/storage/v1/object/public/sell-photos/";
const MAX = 1400;
function b64(buf: Uint8Array) { let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(s); }
Deno.serve(async (req) => {
  const { data: sec } = await sb.from("app_secrets").select("value").eq("name", "drain_token").single();
  if (!sec || req.headers.get("x-drain-token") !== sec.value) return new Response("no", { status: 401 });
  const { data: rows } = await sb.from("sell_lead_photos").select("lead_id,n,url,tries").is("b64", null).lt("tries", 3).order("created_at").limit(6);
  let done = 0, failed = 0;
  for (const r of rows || []) {
    try {
      if (!r.url.startsWith(OK)) throw new Error("url not allowed");
      const path = decodeURIComponent(r.url.slice(OK.length));
      if (path.includes("..")) throw new Error("bad path");
      const { data: blob, error: dlErr } = await sb.storage.from("sell-photos").download(path);
      if (dlErr || !blob) throw new Error("download failed: " + (dlErr?.message || "empty"));
      const raw = new Uint8Array(await blob.arrayBuffer());
      let out = raw;
      try {
        const img = await decode(raw) as Image;
        const s = Math.min(1, MAX / Math.max(img.width, img.height));
        if (s < 1) img.resize(Math.round(img.width * s), Math.round(img.height * s));
        out = await img.encodeJPEG(80);
      } catch (_) { if (raw.length > 1_500_000) throw new Error("couldn't shrink this photo (maybe HEIC); open it in Supabase Storage, sell-photos folder"); }
      const up = await sb.from("sell_lead_photos").update({ b64: b64(out), error: null }).eq("lead_id", r.lead_id).eq("n", r.n);
      if (up.error) throw new Error(up.error.message); done++;
    } catch (e) {
      failed++;
      await sb.from("sell_lead_photos").update({ tries: (r.tries || 0) + 1, error: String((e as Error).message || e).slice(0, 300) }).eq("lead_id", r.lead_id).eq("n", r.n);
    }
  }
  return new Response(JSON.stringify({ done, failed }), { headers: { "Content-Type": "application/json" } });
});
