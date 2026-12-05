// One-click unsubscribe from Jonin alert emails (EPN messaging application / CAN-SPAM, Dec 5 2026).
//
// Link: https://<project>.supabase.co/functions/v1/unsubscribe?e=<email>&t=<token>
//   token = hex HMAC-SHA256(app_secrets.unsub_secret, lower(email))   (same in _shared/jonin-email.ts and the scanner)
// GET  -> small page with one "Unsubscribe" button (so mail scanners that open links don't unsubscribe people)
// POST -> turns alert_prefs.email_on off for that address. Mail apps' one-click button (RFC 8058, the
//         List-Unsubscribe-Post header) POSTs here directly.
// Discord DMs and on-site alerts are left as they are. Deploy with verify_jwt off: the token is the auth.
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
// Same formula as _shared/jonin-email.ts unsubToken(), inlined so this function deploys on its own.
async function unsubToken(email: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(email.trim().toLowerCase()));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function page(title: string, body: string, status = 200) {
  return new Response(
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
      `<meta name="robots" content="noindex"><title>${esc(title)} · Jonin</title></head>` +
      `<body style="margin:0;background:#f4ede4;font-family:Inter,'Segoe UI',Helvetica,Arial,sans-serif;color:#2a1e1a">` +
      `<div style="max-width:440px;margin:60px auto;padding:28px;background:#fff8ef;border:1px solid #eadbc7;border-radius:16px">` +
      `<p style="margin:0 0 6px;font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#f57c00">Jonin</p>` +
      `<h1 style="margin:0 0 12px;font-size:22px;color:#141019">${esc(title)}</h1>${body}</div></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}

async function check(email: string, token: string): Promise<boolean> {
  const { data } = await sb.from("app_secrets").select("value").eq("name", "unsub_secret").maybeSingle();
  if (!data?.value || !email || !token) return false;
  const want = await unsubToken(email, data.value);
  if (want.length !== token.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  const u = new URL(req.url);
  let email = (u.searchParams.get("e") || "").trim().toLowerCase();
  let token = (u.searchParams.get("t") || "").trim();
  if (req.method === "POST" && (!email || !token)) {
    const f = await req.formData().catch(() => null);
    email = email || String(f?.get("e") || "").trim().toLowerCase();
    token = token || String(f?.get("t") || "").trim();
  }
  const ok = await check(email, token);
  if (!ok) {
    return page("This link doesn't work",
      `<p style="line-height:1.55">It may be cut off or out of date. You can turn alert emails off any time on ` +
        `<a href="https://jonin.cards/alerts/#prefs" style="color:#b5121b">your alerts page</a>, or email david@jonin.cards and we'll do it for you.</p>`, 400);
  }
  if (req.method === "POST") {
    const { error } = await sb.from("alert_prefs").update({ email_on: false, updated_at: new Date().toISOString() }).ilike("email", email);
    if (error) return page("Something went wrong", `<p>Please try again, or email david@jonin.cards and we'll do it for you.</p>`, 500);
    return page("You're unsubscribed",
      `<p style="line-height:1.55">Jonin won't email alerts to <b>${esc(email)}</b> any more. Alerts on the site and by Discord DM ` +
        `(if you set those up) keep working. Changed your mind? Turn email back on from <a href="https://jonin.cards/alerts/#prefs" style="color:#b5121b">your alerts page</a>.</p>`);
  }
  return page("Unsubscribe from alert emails",
    `<p style="line-height:1.55">Stop alert emails to <b>${esc(email)}</b>?</p>` +
      `<form method="post"><input type="hidden" name="e" value="${esc(email)}"><input type="hidden" name="t" value="${esc(token)}">` +
      `<button type="submit" style="padding:12px 24px;border:0;border-radius:10px;background:#b5121b;color:#fff8ef;font-size:16px;font-weight:700;cursor:pointer">Unsubscribe</button></form>`);
});
