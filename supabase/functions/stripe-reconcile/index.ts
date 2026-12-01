// Daily check that Stripe and jonin.cards agree on who is paying for Jonin Club (safety check, Dec 1 2026).
// Runs from pg_cron through kick_stripe_reconcile() (job "stripe_reconcile" in pipeline_runs / pipeline_jobs).
// For each Jonin account with a Stripe subscription, it compares Stripe's current state with the site's row and,
// if they differ (a missed or failed webhook), re-applies Stripe's state through stripe_apply_subscription().
// Anything fixed or that it can't fix is written as the run's error, so pipeline-alerts emails David.
// Auth: x-drain-token = app_secrets.drain_token. Needs STRIPE_SECRET_KEY (Subscriptions: read).
import { createClient } from "jsr:@supabase/supabase-js@2";
import { json, stripe } from "../_shared/stripe.ts";

type Sub = {
  id: string; customer: string; status: string; created: number; cancel_at_period_end: boolean; cancel_at?: number | null;
  trial_end: number | null; current_period_end?: number; metadata?: Record<string, string>;
  items?: { data: { price: { id: string; recurring?: { interval: string } }; current_period_end?: number }[] };
};

const iso = (t?: number | null) => (t ? new Date(t * 1000).toISOString() : null);
const minute = (t?: string | null) => (t ? Math.floor(new Date(t).getTime() / 60000) : null);
const PAYING = ["active", "trialing", "past_due"];

Deno.serve(async (req) => {
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: tok } = await db.from("app_secrets").select("value").eq("name", "drain_token").maybeSingle();
  if (!tok?.value || req.headers.get("x-drain-token") !== tok.value) return new Response("no", { status: 401 });

  const { data: run } = await db.from("pipeline_runs").insert({ job: "stripe_reconcile" }).select("id").single();
  const finish = (stats: Record<string, unknown>, error: string | null) =>
    db.from("pipeline_runs").update({ finished_at: new Date().toISOString(), stats, error: error?.slice(0, 1000) ?? null }).eq("id", run!.id);

  try {
    // every subscription Stripe has, newest first
    const subs: Sub[] = [];
    let after = "";
    for (let page = 0; page < 50; page++) {
      const r = await stripe(`subscriptions?status=all&limit=100${after ? `&starting_after=${after}` : ""}`);
      subs.push(...r.data);
      if (!r.has_more) break;
      after = r.data[r.data.length - 1].id;
    }

    const { data: rows, error: rowsErr } = await db.from("stripe_subscriptions")
      .select("user_id,customer_id,subscription_id,status,current_period_end,cancel_at_period_end");
    if (rowsErr) throw rowsErr;
    const byCustomer = new Map(rows!.map((r) => [r.customer_id, r]));
    const byUser = new Map(rows!.map((r) => [r.user_id, r]));

    // one subscription per account: a paying one if there is one, otherwise the newest
    const best = new Map<string, Sub>();
    const problems: string[] = [];
    for (const s of subs) {
      const user = s.metadata?.user_id ?? byCustomer.get(s.customer)?.user_id;
      if (!user) { if (PAYING.includes(s.status)) problems.push(`Stripe subscription ${s.id} (${s.status}) has no Jonin account`); continue; }
      const cur = best.get(user);
      const rank = (x: Sub) => (PAYING.includes(x.status) ? 1 : 0) * 1e12 + x.created;
      if (!cur || rank(s) > rank(cur)) best.set(user, s);
    }

    const fixed: string[] = [];
    for (const [user, s] of best) {
      const item = s.items?.data?.[0];
      const periodEnd = iso(s.current_period_end ?? item?.current_period_end);
      const cancel = s.cancel_at_period_end || !!s.cancel_at;
      const row = byUser.get(user);
      const same = row && row.subscription_id === s.id && row.status === s.status &&
        !!row.cancel_at_period_end === cancel && minute(row.current_period_end) === minute(periodEnd);
      if (same) continue;
      const { data: result, error } = await db.rpc("stripe_apply_subscription", {
        p_user: user, p_customer: s.customer, p_subscription: s.id, p_status: s.status,
        p_plan: item?.price?.recurring?.interval ?? null, p_price: item?.price?.id ?? null,
        p_period_end: periodEnd, p_trial_end: iso(s.trial_end), p_cancel_at_period_end: cancel,
      });
      if (error) problems.push(`couldn't fix ${s.id}: ${error.message}`);
      else fixed.push(`${s.id}: site had ${row ? `${row.status}${row.cancel_at_period_end ? " (cancelling)" : ""}` : "nothing"}, Stripe has ${s.status}${cancel ? " (cancelling)" : ""} -> ${result}`);
    }

    // site rows pointing at a subscription Stripe doesn't have
    const known = new Set(subs.map((s) => s.id));
    for (const r of rows!) {
      if (r.subscription_id && !known.has(r.subscription_id)) problems.push(`site has subscription ${r.subscription_id} that Stripe doesn't (account ${r.user_id})`);
    }

    if (fixed.length) await db.rpc("kick_discord_role_sync").then(() => {}, () => {});
    const stats = { stripe_subscriptions: subs.length, accounts: best.size, fixed: fixed.length, problems: problems.length };
    const report = [
      ...(fixed.length ? [`Fixed ${fixed.length} (a Stripe update was missed):`, ...fixed] : []),
      ...(problems.length ? [`Needs a look (${problems.length}):`, ...problems] : []),
    ].join(" | ");
    await finish(stats, report || null);
    return json({ ok: true, ...stats, fixed, problems });
  } catch (e) {
    await finish({}, `reconcile failed: ${String((e as Error)?.message ?? e)}`);
    return json({ error: "failed" }, 500);
  }
});
