// Emails Whatnot sellers whose jonin.cards listings end soon (db/066_whatnot_listings.sql).
// Woken hourly by pg_cron (kick_whatnot_remind) only when something is due. Auth: x-drain-token = app_secrets.drain_token.
// One email per seller per run, one "Still for sale" link per listing (jonin.cards/whatnot/?renew=<token>).
// A listing is only marked reminded after its email sends. Needs RESEND_API_KEY.
import { createClient } from "npm:@supabase/supabase-js@2";
import { joninEmail, h, p, button, details } from "../_shared/jonin-email.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
const money = (v: number) => "$" + (v >= 100 ? Math.round(v).toLocaleString("en-US") : v.toFixed(2).replace(/\.00$/, ""));
const day = (d: string) => new Date(d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/New_York" });

type Due = { listing_id: number; user_id: string; email: string; username: string; card_id: string; card_name: string; price: number;
  edition: string; printing: string; grader: string; grade: string; expires_at: string; renew_token: string };

Deno.serve(async (req) => {
  const { data: tok } = await sb.from("app_secrets").select("value").eq("name", "drain_token").maybeSingle();
  if (!tok?.value || req.headers.get("x-drain-token") !== tok.value) return new Response("no", { status: 401 });
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return json({ sent: 0, reason: "RESEND_API_KEY not set" }, 500);

  const { data, error } = await sb.rpc("whatnot_due_reminders");
  if (error) return json({ error: error.message }, 500);
  const by = new Map<string, Due[]>();
  for (const r of (data ?? []) as Due[]) by.set(r.user_id, [...(by.get(r.user_id) ?? []), r]);

  let sent = 0, failed = 0;
  for (const rows of by.values()) {
    const first = rows[0];
    const blocks = [
      h(`@${first.username}, ${rows.length === 1 ? "is this still for sale?" : `are these ${rows.length} still for sale?`}`),
      p(`Your Whatnot ${rows.length === 1 ? "listing comes" : "listings come"} off jonin.cards soon. Tap "Still for sale" to keep ${rows.length === 1 ? "it" : "each one"} up another week. Sold or gone? Do nothing and it drops off on its own.`),
    ];
    for (const r of rows.slice(0, 25)) {
      const ver = [r.edition, r.printing, r.grader === "Raw" ? "Raw" : `${r.grader} ${r.grade}`.trim()].filter(Boolean).join(" · ");
      blocks.push(details(`${r.card_name} (${r.card_id.replace(":", " ")})`, { Version: ver || "—", Price: money(Number(r.price)), "Comes off": day(r.expires_at) }));
      blocks.push(button("Still for sale", `https://jonin.cards/whatnot/?renew=${r.renew_token}`));
    }
    if (rows.length > 25) blocks.push(p(`Plus ${rows.length - 25} more on your listings page.`));
    blocks.push(p(`Manage everything at <a href="https://jonin.cards/whatnot/">jonin.cards/whatnot</a>.`, true));
    const mail = joninEmail("david", {
      subject: rows.length === 1 ? `Still selling ${first.card_name}? - Jonin` : `Still selling these ${rows.length} cards? - Jonin`,
      preheader: "One tap keeps your Whatnot listing on jonin.cards another week.",
      blocks,
      footer: "You got this because you listed Whatnot cards on jonin.cards.",
    });
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: mail.from, to: [first.email], subject: mail.subject, text: mail.text, html: mail.html }),
    });
    if (r.ok) {
      sent++;
      await sb.from("whatnot_listings").update({ reminder_sent_at: new Date().toISOString() }).in("id", rows.map((x) => x.listing_id));
    } else failed++;
  }
  return json({ sent, failed });
});
