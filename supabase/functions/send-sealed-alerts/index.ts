// Sends queued sealed alerts (db/081): Discord DM with the bot and/or email through Resend, to Jonin Club members.
// Card alerts are sent by sleepers-scanner; sealed listings are found by collect_sales.py (GitHub), so this function
// sends them instead. Woken by jonin_queue_sealed_alerts() right after it queues rows. Auth: x-drain-token header =
// app_secrets.drain_token. Deploy with verify_jwt off (like send-outbox).
// eBay links carry the affiliate tag with customid jonin_sealed-alert_<product id> (same format as build_pages.epn()).
// PLACEHOLDERS for David: the DM and email wording / layout below.
import { createClient } from "npm:@supabase/supabase-js@2";
import { joninEmail, h, p, cardAlert, button, AD, unsubLink, unsubHeaders } from "../_shared/jonin-email.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
const API = "https://discord.com/api/v10";
const SITE = "https://jonin.cards";
const EPN_BASE = "mkevt=1&mkcid=1&mkrid=711-53200-19255-0&campid=5339262225&toolid=10001&customid=";

type Row = {
  send_id: number; channel: string; discord_user_id: string | null; email: string | null; product_id: string;
  product_name: string; product_slug: string; set_name: string | null; title: string; price: number | null;
  kind: string | null; edition: string | null; url: string; image_url: string | null; ends_at: string | null;
};

export function affiliate(url: string, productId: string): string {
  if (!/^https:\/\/(www\.)?ebay\.[a-z.]+\//.test(url) || /[?&]campid=/.test(url)) return url;
  const tag = ("jonin_sealed-alert_" + productId).toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100);
  return url + (url.includes("?") ? "&" : "?") + EPN_BASE + tag;
}
const money = (n: number | null) => n == null ? "" : "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });
const typeLine = (r: Row) => [r.kind === "AUCTION" ? "Auction" : "Buy It Now", r.edition || "Edition not stated", r.set_name].filter(Boolean).join(" · ");

async function discord(url: string, init: RequestInit) {
  for (let t = 0; t < 3; t++) {
    const r = await fetch(url, init);
    if (r.status !== 429) return r;
    let wait = 2; try { wait = Number((await r.json()).retry_after) || 2; } catch (_) { /* default */ }
    await new Promise((ok) => setTimeout(ok, Math.min(10, wait) * 1000));
  }
  return fetch(url, init);
}

async function sendDiscord(bot: string, r: Row, href: string): Promise<string | null> {
  const H = { Authorization: `Bot ${bot}`, "Content-Type": "application/json" };
  const ch = await discord(`${API}/users/@me/channels`, { method: "POST", headers: H, body: JSON.stringify({ recipient_id: r.discord_user_id }) });
  if (!ch.ok) return `dm channel ${ch.status}: ${(await ch.text()).slice(0, 200)}`;
  const { id } = await ch.json();
  const embed: Record<string, unknown> = {
    title: r.product_name.slice(0, 250),
    url: href,
    description: `**${money(r.price)}** · ${typeLine(r)}\n${r.title.slice(0, 200)}`,
    color: 0xe8552d,
    footer: { text: "Jonin sealed alert · #ad affiliate link" },
  };
  if (r.image_url && /^https:\/\//.test(r.image_url)) embed.thumbnail = { url: r.image_url };
  const body = {
    content: `🔔 New listing for **${r.product_name}**\n${AD}`,   // EPN disclosure above the link (Dec 5 2026)
    embeds: [embed],
    components: [{ type: 1, components: [
      { type: 2, style: 5, label: r.kind === "AUCTION" ? "View auction" : "View listing", url: href },
      { type: 2, style: 5, label: "Price history", url: `${SITE}/sealed/${r.product_slug}/` },
    ] }],
  };
  const m = await discord(`${API}/channels/${id}/messages`, { method: "POST", headers: H, body: JSON.stringify(body) });
  return m.ok ? null : `dm ${m.status}: ${(await m.text()).slice(0, 200)}`;
}

async function sendEmail(key: string, r: Row, href: string, unsubSecret?: string): Promise<string | null> {
  const unsub = await unsubLink(r.email || "", unsubSecret);
  const mail = joninEmail("alerts", {
    unsubscribe: unsub,
    subject: `${r.product_name} listed at ${money(r.price)}`,
    preheader: `A new listing matches your sealed alert.`,
    blocks: [
      h("New sealed listing"),
      cardAlert({ name: r.product_name, price: money(r.price), version: typeLine(r), note: r.title, image: r.image_url || undefined, href, badge: "Sealed alert" }),
      p(`See sold prices for this product on <a href="${SITE}/sealed/${r.product_slug}/">jonin.cards</a>. Manage your alerts on <a href="${SITE}/alerts/#alerts">your alerts page</a>.`, true),
      button("Manage alerts", `${SITE}/alerts/#alerts`),
    ],
    footer: "You got this because you turned on a sealed alert at jonin.cards.",
  });
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: mail.from, to: [r.email], subject: mail.subject, html: mail.html, text: mail.text, headers: unsubHeaders(unsub) }),
  });
  return res.ok ? null : `email ${res.status}: ${(await res.text()).slice(0, 200)}`;
}

Deno.serve(async (req) => {
  const { data: secs } = await sb.from("app_secrets").select("name,value").in("name", ["drain_token", "discord_bot_token", "unsub_secret"]);
  const S: Record<string, string> = {}; (secs || []).forEach((s: { name: string; value: string }) => S[s.name] = s.value);
  if (!S.drain_token || req.headers.get("x-drain-token") !== S.drain_token) return new Response("no", { status: 401 });
  const bot = Deno.env.get("DISCORD_BOT_TOKEN") || S.discord_bot_token;
  const resend = Deno.env.get("RESEND_API_KEY");

  const { data: rows, error } = await sb.rpc("sealed_alert_outbox", { p_limit: 50 });
  if (error) return json({ error: error.message }, 500);
  let sent = 0, failed = 0;
  for (const r of (rows || []) as Row[]) {
    const href = affiliate(r.url, r.product_id);
    let err: string | null;
    try {
      if (r.channel === "discord") err = bot && r.discord_user_id ? await sendDiscord(bot, r, href) : "discord not set up";
      else err = resend && r.email ? await sendEmail(resend, r, href, S.unsub_secret) : "email not set up";
    } catch (e) {
      err = String(e).slice(0, 200);
    }
    await sb.from("sealed_alert_sends").update(err ? { status: "failed", error: err, sent_at: new Date().toISOString() }
      : { status: "sent", sent_at: new Date().toISOString() }).eq("id", r.send_id);
    if (err) failed++; else sent++;
  }
  return json({ sent, failed });
});
