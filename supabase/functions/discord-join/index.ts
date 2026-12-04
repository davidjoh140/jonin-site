// One-click Discord join (David, 2026-12-02). jonin.cards/discord/ calls this right after Discord sends the member
// back with a Discord access token that has the guilds.join scope: {provider_token}.
// 1. checks the token belongs to the Discord account linked to this Jonin account,
// 2. adds them to the Jonin Club server with the bot (PUT /guilds/{guild}/members/{user}),
// 3. gives the Club role now when they have Club (same bookkeeping as discord-role-sync, so the 5-minute sync agrees),
// 4. saves the result in discord_joins.
// Needs: the bot in the server with Create Invite + Manage Roles, and the site's Discord sign-in app (Supabase
// Discord provider) must be the SAME Discord application as the bot, or Discord refuses the join (403/50025).
// Settings: app_secrets discord_bot_token, discord_guild_id, discord_club_role_id (or edge secrets in caps).
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const API = "https://discord.com/api/v10";
const ID = /^[0-9]{15,22}$/;

async function discord(url: string, init: RequestInit) {
  for (let t = 0; t < 3; t++) {
    const r = await fetch(url, init);
    if (r.status !== 429) return r;
    let wait = 2; try { wait = Number((await r.json()).retry_after) || 2; } catch (_) { /* default */ }
    await new Promise(ok => setTimeout(ok, Math.min(10, wait) * 1000));
  }
  return fetch(url, init);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: { user } } = await db.auth.getUser(jwt);
  if (!user) return json({ error: "signin", message: "Sign in to Jonin first." }, 401);

  let token = "";
  try { token = String((await req.json())?.provider_token || ""); } catch (_) { /* empty */ }
  if (!token) return json({ error: "no_token", message: "Discord didn't send a sign-in token. Try again." }, 400);

  const { data: secs } = await db.from("app_secrets").select("name,value").in("name", ["discord_bot_token", "discord_guild_id", "discord_club_role_id"]);
  const S: Record<string, string> = {}; (secs || []).forEach((s: { name: string; value: string }) => S[s.name] = s.value);
  const BOT = Deno.env.get("DISCORD_BOT_TOKEN") || S.discord_bot_token, G = Deno.env.get("DISCORD_GUILD_ID") || S.discord_guild_id,
    ROLE = Deno.env.get("DISCORD_CLUB_ROLE_ID") || S.discord_club_role_id;
  if (!BOT || !G || !ID.test(G)) return json({ error: "not_configured", message: "Discord joining isn't set up yet." }, 503);

  // whose Discord is this? must be the one linked to this account
  const me = await discord(`${API}/users/@me`, { headers: { Authorization: `Bearer ${token}` } });
  if (!me.ok) return json({ error: "bad_token", message: "Discord sign-in expired. Try again." }, 400);
  const du = await me.json();
  const linked = (user.identities || []).find(i => i.provider === "discord");
  const linkedId = String(linked?.identity_data?.provider_id || linked?.identity_data?.sub || linked?.id || "");
  if (!ID.test(String(du.id)) || String(du.id) !== linkedId) {
    return json({ error: "mismatch", message: "That Discord account isn't the one connected to your Jonin account." }, 409);
  }

  // has_club (db/083): true for every signed-in member while Club is free (jonin_switches.club_free), else membership.
  const { data: hc } = await db.rpc("has_club", { p_uid: user.id });
  const club = hc === true;
  const roleOk = club && ROLE && ID.test(ROLE);

  const put = await discord(`${API}/guilds/${G}/members/${du.id}`, {
    method: "PUT",
    headers: { Authorization: `Bot ${BOT}`, "Content-Type": "application/json", "X-Audit-Log-Reason": "Jonin one-click join" },
    body: JSON.stringify(roleOk ? { access_token: token, roles: [ROLE] } : { access_token: token }),
  });
  const status = put.status;
  const body = status === 204 ? "" : (await put.text()).slice(0, 300);
  const ok = status === 201 || status === 204;
  await db.from("discord_joins").upsert({ user_id: user.id, discord_id: String(du.id), last_status: status,
    joined_at: ok ? new Date().toISOString() : null, updated_at: new Date().toISOString() });
  if (!ok) {
    console.error("discord join", status, body);
    const msg = status === 403 ? "The Jonin bot isn't allowed to add members yet. David has been told." :
      body.includes("30001") ? "You're in the maximum number of Discord servers (100). Leave one and try again." :
      "Discord didn't let us add you right now. Try again in a minute.";
    return json({ error: "join_failed", status, message: msg }, 502);
  }

  // Club role now (a 204 "already in the server" ignores the roles above, so set it either way)
  let role = "none";
  if (roleOk) {
    const r = await discord(`${API}/guilds/${G}/members/${du.id}/roles/${ROLE}`, { method: "PUT", headers: { Authorization: `Bot ${BOT}`, "X-Audit-Log-Reason": "Jonin Club sync" } });
    role = r.status === 204 ? "club" : "pending";
    await db.rpc("discord_role_mark", { p_discord: String(du.id), p_user: user.id, p_action: "add", p_status: r.status });
  }
  return json({ ok: true, joined: status === 201 ? "new" : "already", role, guild_id: G });
});
