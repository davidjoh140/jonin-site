// Sends waiting rows from email_outbox (weekly report and other system emails) through Resend.
// Woken by a trigger on email_outbox inserts. Auth: x-drain-token = app_secrets.drain_token.
// The table only allows david@jonin.cards as a recipient.
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const { data: tok } = await sb.from("app_secrets").select("value").eq("name", "drain_token").maybeSingle();
  if (!tok?.value || req.headers.get("x-drain-token") !== tok.value) return new Response("no", { status: 401 });
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return json({ sent: 0, reason: "RESEND_API_KEY not set" }, 500);

  const { data: rows, error } = await sb.from("email_outbox").select("id,to_addr,subject,body_text")
    .is("sent_at", null).is("error", null).order("id").limit(5);
  if (error) return json({ error: error.message }, 500);
  let sent = 0;
  for (const m of rows ?? []) {
    if (m.to_addr !== "david@jonin.cards") continue;
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: "Jonin reports <alerts@jonin.cards>", to: [m.to_addr], subject: m.subject, text: m.body_text }),
    });
    if (r.ok) { sent++; await sb.from("email_outbox").update({ sent_at: new Date().toISOString() }).eq("id", m.id); }
    else await sb.from("email_outbox").update({ error: (await r.text()).slice(0, 300) }).eq("id", m.id);
  }
  return json({ sent });
});
