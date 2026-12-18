// Vendor lot links (David OK 2026-12-07). Powers jonin.cards/lot/?t=<token>.
//   GET  ?t=TOKEN          -> lot JSON (title, note, value range, photo numbers, the lot's comp). Claiming removed Dec 18 2026 (David): every vendor can edit the comp; claim POSTs are refused.
//   GET  ?t=TOKEN&crop=ID  -> the seller-photo crop of comp line ID (lead_scan_cards.crop_b64), only for this link's lead.
//   GET  ?t=TOKEN&n=3      -> photo 3 as JPEG, only if David picked it for this link. Served from sell_lead_photos.b64
//                             (already shrunk to 1400px JPEG); since 2026-12-18 redirects to a signed
//                             Storage link for small_path when there is one. Falls back to the private sell-photos bucket.
//   POST {t, kind, amount, note}:
//     kind = claim                      -> first vendor to claim gets the seller's contact (lot_claim locks it; no time limit)
//     kind = contacted | bought | passed -> only the claiming vendor; passed releases the lot to the other vendors
//     kind = comp, id, set {...}        -> edit one line of the lot's comp (Dec 18: one shared comp per lot, same rows as Jonin Hub)
//   Every claim/outcome emails david@jonin.cards. (Direct-to-vendor leads, David OK 2026-12-18; replaced offers + finder's fee.)
// Seller basics (location, cards, value, asking, whole lot) go to every vendor on the link. Contact details too since Dec 18
// (David), but only if the seller agreed to direct contact (sell_leads.direct_ok). The claim still marks who's taking the lot.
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

/* ---- Shared lot comp (David, Dec 18): vendors see and edit the same lead_comp rows as Jonin Hub's comp table. ----
   Prices come back in the Hub's shape (lot_comp_est) and the page works out comps, totals and the offer the same way. */
const CP_FOILS = ["Diamond foil", "Wavy foil", "Prism foil", "Spiral foil", "Black & Gold foil", "Black & Gold", "Platinum"];
const CP_RARE = ["Super Rare", "Promo", "Alt Art /20"];
const CONDS = ["NM", "LP", "MP", "HP", "DMG"], GRADERS = ["PSA", "BGS", "CGC"], BUCKETS = ["main", "check", "bulk", "skip"];
const COMP_COLS = "id,raw,card_id,printing,edition,condition,grader,grade,qty,bucket,comp,comp_source,maybe_foil,check_reason,sort";
async function cardsById(ids: string[]) {
  if (!ids.length) return [];
  const { data: cs } = await sb.from("cards").select("id,name,number,set_id,rarity,printings,editions").in("id", ids);
  const sids = [...new Set((cs || []).map((c) => c.set_id))];
  const { data: ss } = sids.length ? await sb.from("sets").select("id,name").in("id", sids) : { data: [] };
  const { data: th } = await sb.from("card_thumb_src").select("card_id,th").in("card_id", ids);
  return (cs || []).map((c) => ({ id: c.id, name: c.name, number: c.number, set_name: (ss || []).find((x) => x.id === c.set_id)?.name || "", rarity: c.rarity || "",
    printings: c.printings || [], editions: c.editions || [], th: (th || []).find((x) => x.card_id === c.id)?.th || "", url: cardUrl(c.id) }));
}
async function compData(hubLeadId: string) {
  const { data: rows } = await sb.from("lead_comp").select(COMP_COLS).eq("hub_lead_id", hubLeadId).order("sort").order("id");
  const R = rows || [];
  const ids = [...new Set(R.map((r) => r.card_id).filter(Boolean))] as string[];
  const [cards, est, pc, crops, uns] = await Promise.all([
    cardsById(ids),
    ids.length ? sb.rpc("lot_comp_est", { p_ids: ids }).then((x) => x.data || []) : Promise.resolve([]),
    ids.length ? sb.from("page_char_cards").select("card_id").in("card_id", ids).then((x) => x.data || []) : Promise.resolve([]),
    R.length ? sb.from("lead_scan_cards").select("comp_id").in("comp_id", R.map((r) => r.id)).not("crop_b64", "is", null).then((x) => x.data || []) : Promise.resolve([]),
    sb.from("lead_scan_cards").select("id", { count: "exact", head: true }).eq("hub_lead_id", hubLeadId).eq("status", "new").then((x) => x.count || 0),
  ]);
  const hasCrop = new Set((crops as any[]).map((x) => x.comp_id));
  return {
    rows: R.map((r) => ({ ...r, comp: r.comp_source === "manual" ? r.comp : null, crop: hasCrop.has(r.id) })),
    cards, est, pageChars: (pc as any[]).map((x) => x.card_id), unsure: uns,
    // Condition factors of NM value (David, Dec 18). Kept in step with Jonin Hub's comp rules by hand for now (PLACEHOLDER sync).
    condF: { NM: 100, LP: 65, MPHP: 40 }, buyPct: 60,
  };
}
const qualifies = (card: any, printing: string | null, pageChars: Set<string>) =>
  !!card && (pageChars.has(card.id) || CP_RARE.includes(card.rarity) || CP_RARE.includes(printing || "") || CP_FOILS.includes(printing || ""));

// One edit to one comp line. Only fields the Hub's table edits, each checked. Returns an error string or null.
async function compEdit(hubLeadId: string, id: number, set: any): Promise<string | null> {
  const { data: r } = await sb.from("lead_comp").select(COMP_COLS).eq("id", id).eq("hub_lead_id", hubLeadId).maybeSingle();
  if (!r) return "That line is gone. Refresh the page.";
  const up: Record<string, unknown> = {};
  const card = async (cid: string) => (await cardsById([cid]))[0] || null;
  const clearComp = () => { if (r.comp_source !== "manual") { up.comp = null; up.comp_source = null; } };
  if ("qty" in set) { const q = parseInt(String(set.qty), 10); if (!(q >= 1 && q <= 999)) return "Quantity 1 to 999."; up.qty = q; }
  if ("bucket" in set) { if (!BUCKETS.includes(set.bucket)) return "bad bucket"; up.bucket = set.bucket; }
  if ("comp" in set) {
    const raw = String(set.comp ?? "").replace(/[$,\s]/g, "");
    if (!raw) { up.comp = null; up.comp_source = null; }
    else { const v = Math.round(Number(raw) * 100) / 100; if (!isFinite(v) || v < 0 || v > 1_000_000) return "Enter a dollar amount."; up.comp = v; up.comp_source = "manual"; }
  }
  if ("printing" in set || "edition" in set) {
    const c = r.card_id ? await card(r.card_id) : null; if (!c) return "Pick the card first.";
    if ("printing" in set) { const p = String(set.printing || ""); if (p && !c.printings.includes(p)) return "bad printing"; up.printing = p || null; up.maybe_foil = null; clearComp(); }
    if ("edition" in set) { const e = String(set.edition || ""); if (e && !c.editions.includes(e)) return "bad edition"; up.edition = e || null; clearComp(); }
  }
  if ("gc" in set) {
    const [k, v] = String(set.gc || "").split(":");
    if (k === "c") { if (v && !CONDS.includes(v)) return "bad condition"; up.condition = v || null; up.grader = null; up.grade = null; }
    else if (k === "g") { if (!GRADERS.includes(v)) return "bad grader"; up.grader = v; up.condition = null; }
    else return "bad condition";
    clearComp();
  }
  if ("grade" in set) { const g = String(set.grade || "").trim(); if (g && !/^\d{1,2}(\.5)?$/.test(g)) return "Grade like 9 or 9.5."; up.grade = g || null; clearComp(); }
  if ("card_id" in set) {
    const c = await card(String(set.card_id || "")); if (!c) return "Card not found.";
    up.card_id = c.id;
    up.printing = r.printing && c.printings.includes(r.printing) ? r.printing : (c.printings.includes("Normal") ? "Normal" : c.printings[0] || null);
    up.edition = r.edition && c.editions.includes(r.edition) ? r.edition : (c.editions.length === 1 ? c.editions[0] : null);
    clearComp();
  }
  if (set.ok || set.itemize) { // "Looks right" on a Check line, or Itemize from the bulk pictures
    if (set.ok) {
      const c = r.card_id ? await card(r.card_id) : null;
      const { data: pc } = c ? await sb.from("page_char_cards").select("card_id").eq("card_id", c.id) : { data: [] };
      up.bucket = c ? (qualifies(c, (up.printing as string) ?? r.printing, new Set((pc || []).map((x) => x.card_id))) ? "main" : "bulk") : "check";
      up.check_reason = null; up.maybe_foil = null;
    } else up.bucket = "main";
  }
  if (!Object.keys(up).length) return "Nothing to change.";
  const { error } = await sb.from("lead_comp").update({ ...up, updated_at: new Date().toISOString() }).eq("id", r.id);
  return error ? "Couldn't save. Try again." : null;
}

// Claim state for one link. seller = contact details, only for the link holding the live claim.
async function claimState(r: any) {
  const mine = holds(r);
  const { data: others } = await sb.from("lot_shares").select("id").eq("hub_lead_id", r.hub_lead_id).neq("id", r.id).is("revoked_at", null).not("claimed_at", "is", null).or("outcome.is.null,outcome.neq.passed").limit(1);
  let seller = null, ok = true, info: any = null;
  if (r.sell_lead_id) {
    const { data: L } = await sb.from("sell_leads").select("name,email,phone,contact_pref,instagram,town,city,state,country,asking,whole_lot,handoff,language,card_count,value_range,direct_ok").eq("id", r.sell_lead_id).maybeSingle();
    ok = !!L?.direct_ok;
    if (L) {
      // Top of the lot page (David, Dec 18): basics for every vendor; contact too, but only if the seller agreed to direct contact.
      const where = [L.city, L.state].filter(Boolean).join(", ") || L.town || "";
      info = { where: where + (L.country && !/^(US|USA|United States)$/i.test(L.country) ? (where ? ", " : "") + L.country : ""), cards: L.card_count || "", value: L.value_range || "",
        asking: L.asking || "", whole_lot: L.whole_lot || "",
        contact: ok ? { name: L.name || "", email: L.email || "", phone: L.phone || "", instagram: L.instagram || "", pref: L.contact_pref || "" } : null };
    }
    if (mine && L) seller = { name: L.name, email: L.email, phone: L.phone || "", pref: L.contact_pref || "", instagram: L.instagram || "", where: L.town || "", asking: L.asking || "", whole_lot: L.whole_lot || "", handoff: L.handoff || "", language: L.language || "", cards: L.card_count || "" };
  } else if (mine && r.seller_contact) {
    const c = r.seller_contact;
    seller = { name: c.name || "", email: "", phone: "", pref: "", instagram: "", other: c.contact || "", where: c.town || "", asking: c.asking ? String(c.asking) : "", whole_lot: "", handoff: "", language: "", cards: "" };
  }
  if (!r.sell_lead_id && r.seller_contact) { const c = r.seller_contact; info = { where: c.town || "", cards: "", value: "", asking: c.asking ? String(c.asking) : "", whole_lot: "", contact: null }; }
  return { claim: { mine, taken: !mine && !!others?.length, passed: r.outcome === "passed", outcome: r.outcome || null, note: r.response_note || "", amount: r.offer_amount, at: r.claimed_at, can: ok }, seller, info };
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
      const cropRaw = url.searchParams.get("crop");
      if (cropRaw != null) {
        const cid = parseInt(cropRaw, 10) || 0; // the comp line must belong to this link's lead (scan rows may sit on a merged lead)
        const { data: own } = await sb.from("lead_comp").select("id").eq("id", cid).eq("hub_lead_id", r.hub_lead_id).maybeSingle();
        if (!own) return new Response("no", { status: 404 });
        const { data: c } = await sb.from("lead_scan_cards").select("crop_b64").eq("comp_id", cid).not("crop_b64", "is", null).order("id").limit(1).maybeSingle();
        if (!c?.crop_b64 || !/^[A-Za-z0-9+/=]+$/.test(c.crop_b64)) return new Response("no", { status: 404 });
        return new Response(unb64(c.crop_b64), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Robots-Tag": "noindex" } });
      }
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
      const cs = await claimState(r);
      const comp = await compData(r.hub_lead_id);
      // Claiming removed (David, Dec 18 2026): every vendor on a link can edit the comp.
      return json(req, { comp, canEdit: true, ...cs, lot: r.id, title: r.title || "", note: r.note || "", value: r.value_range || "", photos: r.photo_ns, vendor: r.vendor_name || "", expires: r.expires_at });
    }
    if (req.method === "POST") {
      const b = await req.json().catch(() => ({}));
      const s = await getShare(String(b.t || ""));
      if (!s.row) return json(req, { gone: s.gone }, 404);
      const r = s.row;
      if (b.kind === "comp") {
        const err = await compEdit(r.hub_lead_id, parseInt(String(b.id), 10) || 0, b.set && typeof b.set === "object" ? b.set : {});
        return json(req, { ok: !err, error: err || undefined, comp: await compData(r.hub_lead_id) }, err ? 400 : 200);
      }
      if ((r.response_count || 0) >= MAX_ANSWERS) return json(req, { error: "Too many updates on this link. Message Dave directly." }, 429);
      const kind = String(b.kind || ""), note = String(b.note || "").slice(0, 1500).trim(), who = r.vendor_name || "A vendor", lotName = r.title || "#" + r.id;
      const mail = (subject: string, body: string) => sb.from("email_outbox").insert({ to_addr: "david@jonin.cards", subject, body_text: body + "\n\nJonin Hub > Leads shows it on the lead." });
      if (kind === "claim") return json(req, { error: "Claiming is off. The seller's contact shows at the top once they're OK with it." }, 410); // David, Dec 18 2026
      if (false) {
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

