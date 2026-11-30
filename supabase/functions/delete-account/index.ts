// Self-serve account deletion (plan v2, B12). Called from the profile menu with the member's sign-in token
// and {confirm: "DELETE"}. Order matters:
//   1. cancel any live Jonin Club subscription right away (if that fails, nothing is deleted, so nobody keeps
//      paying for an account that's gone)
//   2. account_delete_prep: unlink feedback and sell leads, drop PSA lookups
//   3. delete the auth user, which cascades the profile, collections, slabs, lists, votes, scrolls and the rest
// Admin accounts can't be deleted this way.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { cors, json, stripe } from "../_shared/stripe.ts";

const LIVE = ["active", "trialing", "past_due", "unpaid", "incomplete"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return json({ error: "sign in first" }, 401);

  const body = await req.json().catch(() => ({}));
  if (body?.confirm !== "DELETE") return json({ error: "type DELETE to confirm" }, 400);

  const { data: admin } = await db.from("admins").select("user_id").eq("user_id", user.id).maybeSingle();
  if (admin) return json({ error: "admin accounts can't be deleted here" }, 403);

  const { data: sub } = await db.from("stripe_subscriptions").select("subscription_id,status")
    .eq("user_id", user.id).maybeSingle();
  const hadClub = !!(sub?.subscription_id && LIVE.includes(sub.status ?? ""));
  if (hadClub) {
    try {
      await stripe(`subscriptions/${sub!.subscription_id}`, undefined, "DELETE");
    } catch (e) {
      console.error("cancel failed", e);
      return json({ error: "couldn't cancel your Jonin Club subscription, so nothing was deleted. Email david@jonin.cards." }, 502);
    }
  }

  const { data: stats, error: prepErr } = await db.rpc("account_delete_prep", { p_user: user.id });
  if (prepErr) {
    console.error("prep", prepErr);
    return json({ error: "delete failed, nothing was removed" }, 500);
  }
  const { error: delErr } = await db.auth.admin.deleteUser(user.id);
  if (delErr) {
    console.error("deleteUser", delErr);
    return json({ error: "delete failed" }, 500);
  }
  await db.from("account_deletions").insert({ had_club: hadClub, stats });
  return json({ ok: true });
});
