// Opens Stripe's customer portal for a paying member: change plan, update card, see receipts, cancel (G02).
// Called by jonin.cards/club with the member's sign-in token. Returns {url}.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { cors, json, stripe, SITE } from "../_shared/stripe.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (!Deno.env.get("STRIPE_SECRET_KEY")) return json({ error: "not configured" }, 503);

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return json({ error: "sign in first" }, 401);

  const { data: s } = await db.from("stripe_subscriptions").select("customer_id").eq("user_id", user.id).maybeSingle();
  if (!s?.customer_id) return json({ error: "no subscription" }, 404);
  try {
    const p = await stripe("billing_portal/sessions", { customer: s.customer_id, return_url: `${SITE}/club/` });
    return json({ url: p.url });
  } catch (e) {
    console.error("portal", e);
    return json({ error: "portal failed" }, 502);
  }
});
