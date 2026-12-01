-- 076_stripe_safety_checks.sql — Jonin Club payment safety checks (David OK'd, 2026-12-01).
-- 1. Daily stripe-reconcile run: compares Stripe with stripe_subscriptions/memberships and repairs drift.
--    Watched by pipeline-alerts: a failed run, anything it fixed, or a missed day emails David.
-- 2. stripe-webhook failures are logged as job "stripe_webhook" (no schedule, so not in pipeline_jobs).

create or replace function public.kick_stripe_reconcile()
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  perform net.http_post(
    url := 'https://cfzpayanhvvqtkuqfgof.supabase.co/functions/v1/stripe-reconcile',
    headers := jsonb_build_object('Content-Type','application/json',
               'x-drain-token', (select value from app_secrets where name='drain_token')),
    body := '{}'::jsonb, timeout_milliseconds := 120000);
end $$;
revoke all on function public.kick_stripe_reconcile() from public, anon, authenticated;

-- daily at 10:41 UTC (5:41am New York)
select cron.schedule('stripe-reconcile', '41 10 * * *', 'select public.kick_stripe_reconcile()');

insert into public.pipeline_jobs (job, max_gap, active, note, watch_from)
values ('stripe_reconcile', interval '26 hours', true, 'daily Stripe vs site membership check (pg_cron)', now())
on conflict (job) do update set max_gap = excluded.max_gap, active = true, note = excluded.note;
