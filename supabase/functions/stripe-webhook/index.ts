// Stripe -> Jonin Club. Stripe calls this for every subscription change; each one updates the member's row in
// public.memberships through stripe_apply_subscription(), and the Discord role sync follows from there.
// Deploy with JWT verification OFF (Stripe doesn't send a Supabase token); the Stripe signature is checked instead.
// Events to send (Stripe Dashboard > Webhooks): checkout.session.completed, customer.subscription.created,
// customer.subscription.updated, customer.subscription.deleted, invoice.paid, invoice.payment_failed.
// Failures are logged to pipeline_runs (job "stripe_webhook"), so pipeline-alerts emails David within ~10 minutes
// (safety check, Dec 1 2026). The daily stripe-reconcile job repairs anything a failed event left behind.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { json, stripe, verifySignature } from "../_shared/stripe.ts";

type Sub = {
  id: string; customer: string; status: string; cancel_at_period_end: boolean; cancel_at?: number | null; trial_end: number | null;
  current_period_end?: number; metadata?: Record<string, string>;
  items?: { data: { price: { id: string; recurring?: { interval: string } }; current_period_end?: number }[] };
};

const iso = (t?: number | null) => (t ? new Date(t * 1000).toISOString() : null);

Deno.serve(async (req) => {
  const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (!secret) return json({ error: "not configured" }, 503);
  const payload = await req.text();
  if (!(await verifySignature(payload, req.headers.get("stripe-signature"), secret))) return json({ error: "bad signature" }, 400);

  const event = JSON.parse(payload);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const alert = (msg: string) =>
    db.from("pipeline_runs").insert({ job: "stripe_webhook", finished_at: new Date().toISOString(), error: `${event.type} ${event.id}: ${msg}`.slice(0, 1000) })
      .then(() => {}, () => {});

  // handle each event once
  const { error: dup } = await db.from("stripe_events").insert({ id: event.id, type: event.type });
  if (dup) return json({ ok: true, duplicate: true });

  try {
    const o = event.data.object;
    let subId: string | null = null;
    if (event.type === "checkout.session.completed") subId = o.subscription;
    else if (event.type.startsWith("customer.subscription.")) subId = o.id;
    else if (event.type.startsWith("invoice.")) subId = o.subscription ?? o.parent?.subscription_details?.subscription ?? null;
    if (!subId) return json({ ok: true, ignored: event.type });

    // always read the subscription fresh, so out-of-order events can't leave an old state behind
    const sub: Sub = await stripe(`subscriptions/${subId}`);
    let user = sub.metadata?.user_id;
    if (!user) {
      const { data } = await db.from("stripe_subscriptions").select("user_id").eq("customer_id", sub.customer).maybeSingle();
      user = data?.user_id;
    }
    if (!user) {
      console.error("no user for", sub.customer);
      await alert(`no Jonin account for Stripe customer ${sub.customer} (subscription ${sub.id})`);
      return json({ ok: false, reason: "unknown customer" });
    }

    const item = sub.items?.data?.[0];
    const periodEnd = sub.current_period_end ?? item?.current_period_end;
    const { data: result, error } = await db.rpc("stripe_apply_subscription", {
      p_user: user, p_customer: sub.customer, p_subscription: sub.id, p_status: sub.status,
      p_plan: item?.price?.recurring?.interval ?? null, p_price: item?.price?.id ?? null,
      p_period_end: iso(periodEnd), p_trial_end: iso(sub.trial_end),
      // the portal's "cancel at period end" now sets cancel_at (a date) instead of cancel_at_period_end
      p_cancel_at_period_end: sub.cancel_at_period_end || !!sub.cancel_at,
    });
    if (error) throw error;
    // nudge the Discord role sync right away instead of waiting for its next run
    await db.rpc("kick_discord_role_sync").then(() => {}, () => {});
    return json({ ok: true, result });
  } catch (e) {
    console.error("webhook", event.type, e);
    await alert(String((e as Error)?.message ?? e));
    await db.from("stripe_events").delete().eq("id", event.id);   // let Stripe's retry try again
    return json({ error: "failed" }, 500);
  }
});
