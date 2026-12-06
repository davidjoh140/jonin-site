// Sends queued featured slab want alerts (db/100): Discord DM with the bot and/or email through Resend, to members who
// want the card (collection Wants, or an eBay alert the slab fits) and turned that channel on in their alert settings.
// Woken by featured_slab_notify() right after a slab goes live. Auth: x-drain-token header = app_secrets.drain_token.
// Deploy with verify_jwt off (like send-sealed-alerts).
// No affiliate link: buyers contact the vendor directly; the button opens the slab preview on jonin.cards.
// PLACEHOLDERS for David: the DM and email wording / layout below.
import { createClient } from "npm:@supabase/supabase-js@2";
import { joninEmail, h, p, cardAlert, button, unsubLink, unsubHeaders } from "../_shared/jonin-email.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
const API = "https://discord.com/api/v10";
const SITE = "https://jonin.cards";

type Row = {
  user_id: string; slab_id: number; channel: string; discord_user_id: string | null; email: string | null;
  card_id: string; card_name: string; card_number: string | null; set_name: string | null; grader: string; grade: string;
  price: number | null; photo_url: string | null; note: string | null; vendor_name: string; via: string; live: boolean;
};

const money = (n: number | null) => n == null ? "Ask for price" : "$" + Number(n).toLocaleString("en-US", { maximumFractionDigits: 0 });
const slabUrl = (r: Row) => `${SITE}/slabs/?s=${r.slab_id}`;
const cardUrl = (r: Row) => `${SITE}/card/${r.card_id.toLowerCase().replace(":", "-")}/`;
const gradeLine = (r: Row) => `${r.grader} ${r.grade}`.trim();
const why = (r: Row) => r.via === "alert" ? "It matches your alert on this card." : "This card is on your want list.";
const title = (r: Row) => `${gradeLine(r)} ${r.card_name}${r.card_number ? " " + r.card_number : ""}`;

async function discord(url: string, init: RequestInit) {
  for (let t = 0; t < 3; t++) {
    const r = await fetch(url, init);
    if (r.status !== 429) return r;
    let wait = 2; try { wait = Number((await r.json()).retry_after) || 2; } catch (_) { /* default */ }
    await new Promise((ok) => setTimeout(ok, Math.min(10, wait) * 1000));
  }
  return fetch(url, init);
}

async function sendDiscord(bot: string, r: Row): Promise<string | null> {
  const H = { Authorization: `Bot ${bot}`, "Content-Type": "application/json" };
  const ch = await discord(`${API}/users/@me/channels`, { method: "POST", headers: H, body: JSON.stringify({ recipient_id: r.discord_user_id }) });
  if (!ch.ok) return `dm channel ${ch.status}: ${(await ch.text()).slice(0, 200)}`;
  const { id } = await ch.json();
  const embed: Record<string, unknown> = {
    title: title(r).slice(0, 250),
    url: slabUrl(r),
    description: `**${money(r.price)}** · Sold by ${r.vendor_name}${r.note ? `\n${r.note.slice(0, 200)}` : ""}\n${why(r)}`,
    color: 0xc8102e,
    footer: { text: "Jonin featured slab · sold by the vendor, not Jonin" },
  };
  if (r.photo_url && /^https:\/\//.test(r.photo_url)) embed.image = { url: r.photo_url };
  const body = {
    content: `⭐ A slab you want just went up: **${title(r)}**`,
    embeds: [embed],
    components: [{ type: 1, components: [
      { type: 2, style: 5, label: "View slab", url: slabUrl(r) },
      { type: 2, style: 5, label: "Card page", url: cardUrl(r) },
    ] }],
  };
  const m = await discord(`${API}/channels/${id}/messages`, { method: "POST", headers: H, body: JSON.stringify(body) });
  return m.ok ? null : `dm ${m.status}: ${(await m.text()).slice(0, 200)}`;
}

async function sendEmail(key: string, r: Row, unsubSecret?: string): Promise<string | null> {
  const unsub = await unsubLink(r.email || "", unsubSecret);
  const mail = joninEmail("alerts", {
    unsubscribe: unsub,
    subject: `${title(r)} is for sale (${money(r.price)})`,
    preheader: `A slab you want just went up on Jonin.`,
    blocks: [
      h("A slab you want just went up"),
      cardAlert({ name: `${r.card_name}${r.card_number ? " " + r.card_number : ""}`, price: money(r.price), version: gradeLine(r),
                  note: [r.note, `Sold by ${r.vendor_name}`].filter(Boolean).join(" · "),
                  image: r.photo_url && /^https:\/\//.test(r.photo_url) ? r.photo_url : undefined, href: slabUrl(r), badge: "Featured slab" }),
      p(`${why(r)} You buy straight from the seller; Jonin isn't part of the sale.`),
      button("View slab", slabUrl(r)),
    ],
    footer: "You got this because you want this card on jonin.cards and turned on email alerts.",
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

  const { data: rows, error } = await sb.rpc("featured_alert_outbox", { p_limit: 100 });
  if (error) return json({ error: error.message }, 500);
  let sent = 0, failed = 0;
  for (const r of (rows || []) as Row[]) {
    let err: string | null;
    try {
      if (!r.live) err = "slab no longer live";
      else if (r.channel === "discord") err = bot && r.discord_user_id ? await sendDiscord(bot, r) : "discord not set up";
      else err = resend && r.email ? await sendEmail(resend, r, S.unsub_secret) : "email not set up";
    } catch (e) {
      err = String(e).slice(0, 200);
    }
    await sb.rpc("featured_alert_mark", { p_user: r.user_id, p_slab: r.slab_id, p_channel: r.channel, p_error: err });
    if (err) failed++; else sent++;
  }
  return json({ sent, failed });
});
