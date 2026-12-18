// Vendor lot links (David OK 2026-12-07). Powers jonin.cards/lot/?t=<token>.
//   GET  ?t=TOKEN          -> lot JSON (title, note, value range, photo numbers, card list, current answer). No seller info, ever.
//   GET  ?t=TOKEN&n=3      -> photo 3 as JPEG, only if David picked it for this link. Served from sell_lead_photos.b64
//                             (already shrunk to 1400px JPEG); since 2026-12-18 redirects to a signed
//                             Storage link for small_path when there is one. Falls back to the private sell-photos bucket.
//   POST {t, kind, amount, note}:
//     kind = claim                      -> first vendor to claim gets the seller's contact (lot_claim locks it; no time limit)
//     kind = contacted | bought | passed -> only the claiming vendor; passed releases the lot to the other vendors
//   Every claim/outcome emails david@jonin.cards. (Direct-to-vendor leads, David OK 2026-12-18; replaced offers + finder's fee.)
// Seller contact is returned ONLY to the link that holds the live claim, and only if the seller agreed (sell_leads.direct_ok).
// Table public.lot_shares is service-key only. Deployed with verify_jwt off: the token is the auth.
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const PUB = Deno.env.get("SUPABASE_URL") + "/storage/v1/object/public/sell-photos/";
const ORIGINS = ["https://jonin.cards", "https://www.jonin.cards"];
const MAX_ANSWERS = 20; // per link, stops a link being used to spam the email
const OUTCOMES = ["contacted", "bought", "passed"];
const holds = (r: any) => !!r.claimed_at && r.outcome !== "passed";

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
  if (new Date(data.expires_at) < new Date() && !holds(data)) return { gone: "expired" as const }; // a claim never expires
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

// Claim state for one link. seller = contact details, only for the link holding the live claim.
async function claimState(r: any) {
  const mine = holds(r);
  const { data: others } = await sb.from("lot_shares").select("id").eq("hub_lead_id", r.hub_lead_id).neq("id", r.id).is("revoked_at", null).not("claimed_at", "is", null).or("outcome.is.null,outcome.neq.passed").limit(1);
  let seller = null, ok = true;
  if (r.sell_lead_id) {
    const { data: L } = await sb.from("sell_leads").select("name,email,phone,contact_pref,instagram,town,asking,whole_lot,handoff,language,card_count,direct_ok").eq("id", r.sell_lead_id).maybeSingle();
    ok = !!L?.direct_ok;
    if (mine && L) seller = { name: L.name, email: L.email, phone: L.phone || "", pref: L.contact_pref || "", instagram: L.instagram || "", where: L.town || "", asking: L.asking || "", whole_lot: L.whole_lot || "", handoff: L.handoff || "", language: L.language || "", cards: L.card_count || "" };
  } else if (mine && r.seller_contact) {
    const c = r.seller_contact;
    seller = { name: c.name || "", email: "", phone: "", pref: "", instagram: "", other: c.contact || "", where: c.town || "", asking: c.asking ? String(c.asking) : "", whole_lot: "", handoff: "", language: "", cards: "" };
  }
  return { claim: { mine, taken: !mine && !!others?.length, passed: r.outcome === "passed", outcome: r.outcome || null, note: r.response_note || "", amount: r.offer_amount, at: r.claimed_at, can: ok }, seller };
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
        // Fast path (2026-12-18): send the browser to a short-lived Storage link for the shrunk copy, so the photo is
        // never read out of the database. b64 not null = small_path is current (it's cleared when the photo changes).
        const { data: sp } = await sb.from("sell_lead_photos").select("small_path").eq("lead_id", r.sell_lead_id).eq("n", n).not("b64", "is", null).not("small_path", "is", null).maybeSingle();
        if (sp?.small_path) {
          const { data: su } = await sb.storage.from("sell-photos").createSignedUrl(sp.small_path, 3600);
          if (su?.signedUrl) return new Response(null, { status: 302, headers: { Location: su.signedUrl, "Cache-Control": "private, max-age=3000", "X-Robots-Tag": "noindex" } });
        }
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
      return json(req, { cards, ...(await claimState(r)), lot: r.id, title: r.title || "", note: r.note || "", value: r.value_range || "", photos: r.photo_ns, vendor: r.vendor_name || "", expires: r.expires_at });
    }
    if (req.method === "POST") {
      const b = await req.json().catch(() => ({}));
      const s = await getShare(String(b.t || ""));
      if (!s.row) return json(req, { gone: s.gone }, 404);
      const r = s.row;
      if ((r.response_count || 0) >= MAX_ANSWERS) return json(req, { error: "Too many updates on this link. Message Dave directly." }, 429);
      const kind = String(b.kind || ""), note = String(b.note || "").slice(0, 1500).trim(), who = r.vendor_name || "A vendor", lotName = r.title || "#" + r.id;
      const mail = (subject: string, body: string) => sb.from("email_outbox").insert({ to_addr: "david@jonin.cards", subject, body_text: body + "\n\nJonin Hub > Leads shows it on the lead." });
      if (kind === "claim") {
        const { data: res, error } = await sb.rpc("lot_claim", { p_token: r.token });
        if (error) return json(req, { error: "Couldn't claim. Try again." }, 500);
        if (res === "taken") return json(req, { error: "Another vendor just claimed this lot.", ...(await claimState(r)) }, 409);
        if (res === "no_ok") return json(req, { error: "Dave is still checking with the seller. Try again soon." }, 409);
        if (res === "gone") return json(req, { gone: "closed" }, 404);
        if (res === "ok") await mail(`Lot #${r.id}: ${who} claimed it`, `${who} claimed your lot and now has the seller's contact.\n\nLot: ${lotName}`);
        const fresh = (await sb.from("lot_shares").select("*").eq("id", r.id).single()).data;
        return json(req, { ok: true, ...(await claimState(fresh)) });
      }
      if (!OUTCOMES.includes(kind)) return json(req, { error: "bad kind" }, 400);
      if (!holds(r) && kind !== "passed") return json(req, { error: "Claim the lot first." }, 409);
      if (r.outcome === "passed" && kind === "passed") return json(req, { ok: true, ...(await claimState(r)) });
      let amount: number | null = null;
      if (kind === "bought" && String(b.amount ?? "").trim()) {
        amount = Math.round(Number(String(b.amount).replace(/[$,\s]/g, "")) * 100) / 100;
        if (!isFinite(amount) || amount <= 0 || amount > 10_000_000) return json(req, { error: "Enter what you paid in dollars, or leave it blank." }, 400);
      }
      const now = new Date().toISOString();
      const up = await sb.from("lot_shares").update({ outcome: kind, outcome_at: now, response: kind, offer_amount: amount, response_note: note || null, responded_at: now, response_count: (r.response_count || 0) + 1 }).eq("id", r.id);
      if (up.error) return json(req, { error: "Couldn't save. Try again." }, 500);
      const what = kind === "contacted" ? "reached the seller" : kind === "bought" ? `bought it${amount ? " for $" + amount.toLocaleString("en-US") : ""}` : "passed (the lot is open to your other vendors again)";
      await mail(`Lot #${r.id}: ${who} ${kind === "passed" ? "passed" : kind === "bought" ? "bought it" : "reached the seller"}`, `${who} ${what}.\n\nLot: ${lotName}${note ? `\nNote: ${note}` : ""}`);
      const fresh = (await sb.from("lot_shares").select("*").eq("id", r.id).single()).data;
      return json(req, { ok: true, ...(await claimState(fresh)) });
    }
    return json(req, { error: "method" }, 405);
  } catch (e) {
    return json(req, { error: String((e as Error).message || e).slice(0, 200) }, 500);
  }
});

