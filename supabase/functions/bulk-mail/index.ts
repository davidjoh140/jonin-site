// Emails bulk sellers (jonin.cards/sell/bulk). Rows in bulk_mail = one email each; a trigger on inserts wakes this.
// Auth: x-drain-token = app_secrets.drain_token (only the database calls it). Order details always come from the
// database, never from the request.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { button, details, esc, h, joninEmail, list, p } from "../_shared/jonin-email.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
const usd = (v: unknown) => "$" + Number(v ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TYPES: [string, string][] = [["nc", "Ninjas, regular"], ["nr", "Ninjas, gold or rainbow name"], ["kd", "Naruto, Sasuke, Itachi, Kakashi, diamond foil"],
  ["kf", "Naruto, Sasuke, Itachi, Kakashi, other foil"], ["nf", "Other ninjas, foil"], ["wf", "Ninjas, worn foil"],
  ["oc", "Jutsus, missions, clients"], ["of", "Jutsus, missions, clients, foil"]];
const FOOTER = "You're getting this because you sent Jonin a bulk order at jonin.cards/sell/bulk. Reply any time with questions.";

// deno-lint-ignore no-explicit-any
type Row = any;

function countRows(counts: Row, rates: Row): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, l] of TYPES) {
    const n = Number(counts?.[k] ?? 0);
    if (n) out[l] = `${n.toLocaleString("en-US")} = ${usd(n * Number(rates[k] ?? 0))}`;
  }
  return out;
}

function packing(id: number): Row {
  return list([
    ["Keep ninjas in their own stack.", "Split them the way you counted them, with a slip of paper between each group."],
    ["Pack it snug.", "Cards shouldn't slide around. Fill gaps with paper."],
    [`Write B${id} on a slip inside the box.`, "That's how we match it to your order."],
  ]);
}

export function build(kind: string, o: Row, cfg: Row) {
  const first = String(o.name).split(/\s+/)[0], id = o.id, T = o.terms;
  const mk = (subject: string, preheader: string, blocks: Row[]) =>
    joninEmail("buy", { subject: `${subject} (B${id})`, preheader, blocks, footer: FOOTER });
  const final = () => {
    const rows = countRows(o.counted, o.rates);
    if (Number(o.damaged)) rows["Damaged, not paid"] = String(o.damaged);
    for (const c of o.pulled ?? []) rows[`Big card: ${c.name}`] = `${usd(c.pay)} (${c.pct ?? T.pull_pct}% of ${usd(c.price)})`;
    rows["Total"] = usd(o.final_total);
    return rows;
  };
  const pull = p(`Cards worth $${T.pull_min} or more pay a share of their value instead of the bulk rate: ${T.pull_pct}% for Naruto, Sasuke, Itachi and Kakashi, ${T.pull_pct_other}% for everyone else. Value comes from recent sales and condition. If a card has only one recorded sale, we set its value by hand.`);
  if (kind === "received") {
    return mk("We got your bulk order", "Hold on to your cards until you hear from us.", [
      h(`Hi ${first}, we got your bulk order.`),
      p("Please don't ship yet. We'll look it over and email you what to do next."),
      details(`Order B${id}`, { ...countRows(o.counts, o.rates), "Estimate": usd(o.est_total), "Shipping": o.free_label ? "We send you a label" : "You cover shipping" }),
      p("Your final total comes from our count once the box arrives."), pull,
    ]);
  }
  if (kind === "label") {
    return mk("Your shipping label is ready", "Print it, pack your cards and drop the box off.", [
      h(`Hi ${first}, here's your shipping label.`),
      button("Get your label", o.label_url),
      ...(o.tracking ? [p(`Tracking: ${o.tracking}`)] : []),
      packing(id), p(`We'll count your cards and pay you by ${o.pay_method} within ${T.pay_days} business days of the box arriving.`),
    ]);
  }
  if (kind === "approved") {
    return mk("Your bulk order is approved", "Here's where to send your cards.", [
      h(`Hi ${first}, you're good to ship.`),
      { ...p(`<b>Send your cards by USPS to:</b><br>${esc(cfg.ship_to).replace(/\n/g, "<br>")}`, true), text: `Send your cards by USPS to:\n${cfg.ship_to}` },
      packing(id), p("Reply with your tracking number once it's on the way."),
      p(`We'll count your cards and pay you by ${o.pay_method} within ${T.pay_days} business days of the box arriving.`),
    ]);
  }
  if (kind === "declined") {
    return mk("About your bulk order", "We can't take this one.", [
      h(`Hi ${first}, thanks for offering us your cards.`),
      p("We can't take this order right now, so please don't ship anything. If you have Super Rares, promos or slabs, we'd still like to see them."),
      button("Get an offer", "https://jonin.cards/sell/"),
    ]);
  }
  if (kind === "recount") {
    return mk("Your count came out different", "Have a look before we pay you.", [
      h(`Hi ${first}, we counted your cards.`),
      p(`The total came out different from your ${usd(o.est_total)} estimate, so we want your OK before we pay you.`),
      details("Our count", final()),
      p("Reply OK and we'll send the money. If you'd rather have your cards back, tell us and we'll return them. You'd cover return shipping."),
    ]);
  }
  if (kind === "paid") {
    return mk("You've been paid", `${usd(o.final_total)} by ${o.pay_method}.`, [
      h(`Hi ${first}, we sent you ${usd(o.final_total)}.`),
      p(`It went to your ${o.pay_method}. Thanks for selling to us.`),
      details(`Order B${id}`, final()),
      p("Anything look off? Just reply to this email."),
    ]);
  }
  throw new Error("unknown kind " + kind);
}

Deno.serve(async (req) => {
  const { data: tok } = await db.from("app_secrets").select("value").eq("name", "drain_token").maybeSingle();
  if (!tok?.value || req.headers.get("x-drain-token") !== tok.value) return new Response("no", { status: 401 });
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return json({ sent: 0, reason: "RESEND_API_KEY not set" }, 500);
  const { data: cfg } = await db.from("bulk_config").select("ship_to").eq("id", 1).single();
  const { data: rows, error } = await db.from("bulk_mail").select("id,kind,order_id").is("sent_at", null).is("error", null).order("id").limit(10);
  if (error) return json({ error: error.message }, 500);
  let sent = 0;
  for (const m of rows ?? []) {
    // Claim first so two overlapping runs can't send it twice.
    const { data: mine } = await db.from("bulk_mail").update({ sent_at: new Date().toISOString() }).eq("id", m.id).is("sent_at", null).select("id").maybeSingle();
    if (!mine) continue;
    try {
      const { data: o } = await db.from("bulk_orders").select("*").eq("id", m.order_id).single();
      const mail = build(m.kind, o, cfg);
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: mail.from, to: [o.email], reply_to: "buy@jonin.cards", subject: mail.subject, text: mail.text, html: mail.html }),
      });
      if (!r.ok) throw new Error((await r.text()).slice(0, 300));
      sent++;
    } catch (e) {
      await db.from("bulk_mail").update({ sent_at: null, error: String((e as Error).message ?? e).slice(0, 300) }).eq("id", m.id);
    }
  }
  return json({ sent });
});
