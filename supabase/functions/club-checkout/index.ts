// Starts a Jonin Club checkout. Called by jonin.cards/club with the member's sign-in token and {plan: "month"|"year"}.
// Returns {url} for Stripe's hosted checkout page. Founders are turned away (they already have Club forever).
// A member with free time left gets a Stripe trial that ends when their free time ends, so they aren't charged
// twice for the same days (G03).
import { createClient } from "jsr:@supabase/supabase-js@2";
import { cors, json, stripe, SITE } from "../_shared/stripe.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (!Deno.env.get("STRIPE_SECRET_KEY")) return json({ error: "not configured" }, 503);

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return json({ error: "sign in first" }, 401);

  let plan = "month";
  try { plan = (await req.json())?.plan === "year" ? "year" : "month"; } catch { /* default month */ }
  const price = Deno.env.get(plan === "year" ? "STRIPE_PRICE_YEAR" : "STRIPE_PRICE_MONTH");
  if (!price) return json({ error: "not configured" }, 503);

  const { data: m } = await db.from("memberships").select("founding,active,until,source").eq("user_id", user.id).maybeSingle();
  if (m?.founding && m.active && !m.until) return json({ error: "founder", message: "You're a founding member: Jonin Club is already yours, free, forever." }, 409);

  const { data: s } = await db.from("stripe_subscriptions").select("customer_id,status").eq("user_id", user.id).maybeSingle();
  if (s && ["active", "trialing", "past_due"].includes(s.status ?? "")) {
    return json({ error: "subscribed", message: "You already have Jonin Club. Manage it from this page." }, 409);
  }

  try {
    let customer = s?.customer_id;
    if (!customer) {
      const c = await stripe("customers", { email: user.email, metadata: { user_id: user.id } });
      customer = c.id;
      await db.from("stripe_subscriptions").upsert({ user_id: user.id, customer_id: customer, updated_at: new Date().toISOString() });
    }
    // Free time left (earned month, invite): trial until then. Stripe needs a trial end at least 48 hours away.
    const until = m?.active && m.until ? new Date(m.until).getTime() : 0;
    const trialEnd = until > Date.now() + 49 * 3600 * 1000 ? Math.floor(until / 1000) : undefined;

    const session = await stripe("checkout/sessions", {
      mode: "subscription",
      customer,
      client_reference_id: user.id,
      line_items: [{ price, quantity: 1 }],
      // flexible billing mode: Stripe's recommended default for new subscriptions (planner review, 2026-11-29)
      subscription_data: { metadata: { user_id: user.id, plan }, trial_end: trialEnd, billing_mode: { type: "flexible" } },
      allow_promotion_codes: true,
      success_url: `${SITE}/club/?joined=1`,
      cancel_url: `${SITE}/club/`,
    });
    return json({ url: session.url });
  } catch (e) {
    console.error("checkout", e);
    return json({ error: "checkout failed" }, 502);
  }
});
