// Vendor lot links (David OK 2026-12-07). Powers jonin.cards/lot/?t=<token>.
//   GET  ?t=TOKEN          -> lot JSON (title, note, value range, photo numbers, card list, current answer). No seller info, ever.
//   GET  ?t=TOKEN&n=3      -> photo 3 as JPEG, only if David picked it for this link. Served from sell_lead_photos.b64
//                             (already shrunk to 1400px JPEG), falling back to the private sell-photos bucket.
//   POST {t, kind, amount, note} -> vendor's answer: kind = offer | pass | more_photos. Emails david@jonin.cards.
// Table public.lot_shares is service-key only. Deployed with verify_jwt off: the token is the auth.
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const PUB = Deno.env.get("SUPABASE_URL") + "/storage/v1/object/public/sell-photos/";
const ORIGINS = ["https://jonin.cards", "https://www.jonin.cards"];
const MAX_ANSWERS = 20; // per link, stops a link being used to spam the email
// Finder's fee (David OK 2026-12-07): tax-bracket style on what the vendor pays the seller. First deal per vendor is free.
const FEE_BANDS: [number, number][] = [[1000, 0.10], [5000, 0.07], [Infinity, 0.05]];
function feeFor(amount: number) { let fee = 0, lo = 0; for (const [hi, r] of FEE_BANDS) { if (amount > lo) fee += (Math.min(amount, hi) - lo) * r; lo = hi; } return Math.round(fee * 100) / 100; }

function cors(req: Request) {
  const o = req.headers.get("Origin") || "";
  const allow = ORIGINS.includes(o) || /^https:\/\/[a-z0-9-]+\.jonin-site\.pages\.dev$/.test(o) ? o : ORIGINS[0];
  return { "Access-Control-Allow-Origin": allow, "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "content-type, apikey, authorization", "Vary": "Origin" };
}
const json = (req: Request, o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function getShare(t: string) {
  if (!/^[0-9a-f]{36}$/.test(t)) return { gone: "missing" as const };
  const { data } = await sb.from("lot_shares").select("*").eq("token", t).maybeSingle();
  if (!data) return { gone: "missing" as const };
  if (data.revoked_at) return { gone: "closed" as const };
  if (new Date(data.expires_at) < new Date()) return { gone: "expired" as const };
  return { row: data };
}

const cardUrl = (id: string) => "https://jonin.cards/card/" + encodeURIComponent(id.toLowerCase().replace(":", "-")) + "/";
// Card list for the lead (lead_cards), each with Jonin's price range for that printing/edition/grade when there is one.
async function cardList(hubLeadId: string) {
  const { data: rows } = await sb.from("lead_cards").select("card_id,label,printing,edition,grader,grade,qty,unconfirmed,note").eq("hub_lead_id", hubLeadId).order("sort").order("id");
  if (!rows?.length) return [];
  const ids = [...new Set(rows.map((x) => x.card_id).filter(Boolean))];
  const { data: pr } = ids.length ? await sb.from("price_ranges").select("card_id,printing,edition,grader,grade,low,high,sales_count").in("card_id", ids) : { data: [] };
  return rows.map((x) => {
    // No edition given: combine every edition's range for that printing/grade (never show one edition's range as the card's).
    const ms = (pr || []).filter((p) => p.card_id === x.card_id && (!x.printing || p.printing === x.printing) && (!x.edition || p.edition === x.edition) && p.grader === (x.grader || "Raw") && (p.grade || "") === (x.grade || ""));
    const m = ms.length ? { low: Math.min(...ms.map((p) => Number(p.low))), high: Math.max(...ms.map((p) => Number(p.high))), sales_count: ms.reduce((a, p) => a + (p.sales_count || 0), 0) } : null;
    return { label: x.label, printing: x.printing || "", edition: x.edition || "", grader: x.grader || "Raw", grade: x.grade || "", qty: x.qty || 1, unconfirmed: !!x.unconfirmed, note: x.note || "",
      url: x.card_id ? cardUrl(x.card_id) : "", price: m ? { low: m.low, high: m.high, n: m.sales_count } : null };
  });
}

function unb64(s: string) { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors(req) });
  const url = new URL(req.url);
  try {
    if (req.method === "GET") {
      const s = await getShare(url.searchParams.get("t") || "");
      if (!s.row) return json(req, { gone: s.gone }, 404);
      const r = s.row;
      const nRaw = url.searchParams.get("n");
      if (nRaw != null) {
        const n = parseInt(nRaw, 10);
        if (!r.photo_ns.includes(n) || !r.sell_lead_id) return new Response("no", { status: 404 });
        const { data: p } = await sb.from("sell_lead_photos").select("b64").eq("lead_id", r.sell_lead_id).eq("n", n).maybeSingle();
        let bytes: Uint8Array | null = p?.b64 ? unb64(p.b64) : null;
        let type = "image/jpeg";
        if (!bytes) {
          const { data: L } = await sb.from("sell_leads").select("photos").eq("id", r.sell_lead_id).maybeSingle();
          const u: string = (L?.photos || [])[n - 1] || "";
          if (!u.startsWith(PUB)) return new Response("no", { status: 404 });
          const path = decodeURIComponent(u.slice(PUB.length));
          if (path.includes("..")) return new Response("no", { status: 404 });
          const { data: blob } = await sb.storage.from("sell-photos").download(path);
          if (!blob) return new Response("no", { status: 404 });
          bytes = new Uint8Array(await blob.arrayBuffer()); type = blob.type || type;
        }
        return new Response(bytes, { headers: { "Content-Type": type, "Cache-Control": "private, max-age=3600", "X-Robots-Tag": "noindex" } });
      }
      await sb.from("lot_shares").update({ view_count: (r.view_count || 0) + 1, first_viewed_at: r.first_viewed_at || new Date().toISOString() }).eq("id", r.id);
      const cards = await cardList(r.hub_lead_id);
      return json(req, {
        cards, lot: r.id, title: r.title || "", note: r.note || "", value: r.value_range || "", photos: r.photo_ns, vendor: r.vendor_name || "",
        expires: r.expires_at, answer_by: r.answer_by, fee_mode: r.fee_mode || "scale", answer: r.response ? { kind: r.response, amount: r.offer_amount, fee: r.fee_amount, note: r.response_note || "", at: r.responded_at } : null,
      });
    }
    if (req.method === "POST") {
      const b = await req.json().catch(() => ({}));
      const s = await getShare(String(b.t || ""));
      if (!s.row) return json(req, { gone: s.gone }, 404);
      const r = s.row;
      if ((r.response_count || 0) >= MAX_ANSWERS) return json(req, { error: "Too many answers on this link. Message Dave directly." }, 429);
      const kind = String(b.kind || "");
      if (!["offer", "pass", "more_photos"].includes(kind)) return json(req, { error: "bad kind" }, 400);
      let amount: number | null = null;
      if (kind === "offer") {
        amount = Math.round(Number(String(b.amount ?? "").replace(/[$,\s]/g, "")) * 100) / 100;
        if (!isFinite(amount) || amount <= 0 || amount > 10_000_000) return json(req, { error: "Enter your offer in dollars." }, 400);
      }
      const note = String(b.note || "").slice(0, 1500).trim();
      const now = new Date().toISOString();
      const fee = kind === "offer" ? (r.fee_mode === "free" || r.fee_mode === "none" ? 0 : feeFor(amount!)) : null;
      const up = await sb.from("lot_shares").update({ response: kind, offer_amount: amount, fee_amount: fee, response_note: note || null, responded_at: now, response_count: (r.response_count || 0) + 1 }).eq("id", r.id);
      if (up.error) return json(req, { error: "Couldn't save. Try again." }, 500);
      const what = kind === "offer" ? `Offer: $${amount!.toLocaleString("en-US")} (fee ${r.fee_mode === "none" ? "none, no-fee lot" : r.fee_mode === "free" ? "waived, first deal" : "$" + fee!.toLocaleString("en-US")})` : kind === "pass" ? "Passed" : "Wants more photos";
      await sb.from("email_outbox").insert({
        to_addr: "david@jonin.cards",
        subject: `Lot #${r.id}: ${r.vendor_name || "Vendor"} answered (${what})`,
        body_text: `${r.vendor_name || "A vendor"} answered your lot link.\n\nLot: ${r.title || "#" + r.id}\n${what}${note ? `\nNote: ${note}` : ""}\n\nOpen Jonin Hub > Leads to move the lead along. The answer is copied into the lead automatically.`,
      });
      return json(req, { ok: true, fee });
    }
    return json(req, { error: "method" }, 405);
  } catch (e) {
    return json(req, { error: String((e as Error).message || e).slice(0, 200) }, 500);
  }
});
