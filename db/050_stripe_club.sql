-- 050_stripe_club.sql — plan v2 Phase 4 "Get paid" (G01, G02, G03, G06), written 2026-11-29.
-- NOT APPLIED. David chose Stripe directly (2026-11-29). Apply after the PR is approved.
--
-- How it fits: the Discord role sync (discord_role_plan) and every Club check already read
-- public.memberships (active, until). Stripe only keeps that one row per member up to date:
--   * stripe-webhook (edge function) calls stripe_apply_subscription() for every subscription change.
--   * Founders (founding = true, until null) are never touched: they stay free forever (G03).
--   * A member with free months left (until in the future) is sent to checkout with a Stripe trial that ends on
--     that same date, so they aren't charged until their free time is over and the end date is kept (G03).
--   * Paid access runs to Stripe's current period end plus a short grace, so a renewal that lands a few hours
--     late doesn't flicker the Discord role. Cancel = access until the period they paid for ends (G02).
--   * A paid member is counted from Stripe's subscription status, not from a button click (G06).

begin;

-- ------------------------------------------------------------------ what Stripe told us, one row per member
create table if not exists public.stripe_subscriptions (
  user_id            uuid primary key references auth.users(id) on delete cascade,
  customer_id        text not null unique,
  subscription_id    text unique,
  status             text,            -- Stripe status: active, trialing, past_due, canceled, unpaid, incomplete...
  plan               text,            -- 'month' | 'year'
  price_id           text,
  current_period_end timestamptz,
  trial_end          timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at         timestamptz not null default now()
);
alter table public.stripe_subscriptions enable row level security;   -- no policies: server only
revoke all on public.stripe_subscriptions from anon, authenticated;

-- every Stripe event handled once (Stripe can send the same event more than once)
create table if not exists public.stripe_events (
  id          text primary key,
  type        text not null,
  received_at timestamptz not null default now()
);
alter table public.stripe_events enable row level security;
revoke all on public.stripe_events from anon, authenticated;

-- ------------------------------------------------------------------ Stripe -> membership
create or replace function public.stripe_apply_subscription(
  p_user uuid, p_customer text, p_subscription text, p_status text, p_plan text, p_price text,
  p_period_end timestamptz, p_trial_end timestamptz, p_cancel_at_period_end boolean)
returns text language plpgsql security definer set search_path to 'public' as $$
declare
  grace constant interval := interval '2 days';   -- PLACEHOLDER: keeps access while a renewal settles
  m public.memberships%rowtype;
  paying boolean := p_status in ('active', 'trialing', 'past_due');   -- PLACEHOLDER: past_due keeps access while Stripe retries the card
begin
  insert into stripe_subscriptions as s (user_id, customer_id, subscription_id, status, plan, price_id,
                                         current_period_end, trial_end, cancel_at_period_end, updated_at)
  values (p_user, p_customer, p_subscription, p_status, p_plan, p_price, p_period_end, p_trial_end,
          coalesce(p_cancel_at_period_end, false), now())
  on conflict (user_id) do update set customer_id = excluded.customer_id, subscription_id = excluded.subscription_id,
    status = excluded.status, plan = excluded.plan, price_id = excluded.price_id,
    current_period_end = excluded.current_period_end, trial_end = excluded.trial_end,
    cancel_at_period_end = excluded.cancel_at_period_end, updated_at = now();

  select * into m from memberships where user_id = p_user;
  if found and m.founding and m.until is null then
    return 'founder: membership unchanged';                    -- G03: founders stay free forever
  end if;

  if paying then
    insert into memberships (user_id, tier, founding, active, since, until, source, note)
    values (p_user, 'premium', false, true, now(), p_period_end + grace, 'paid', 'Stripe ' || coalesce(p_plan, ''))
    on conflict (user_id) do update set tier = 'premium', active = true, source = 'paid',
      -- never shorten time someone already has (earned free months, G03)
      until = greatest(coalesce(memberships.until, '-infinity'), p_period_end + grace),
      note = 'Stripe ' || coalesce(p_plan, '');
    return 'paid until ' || (p_period_end + grace)::text;
  end if;

  -- ended, unpaid or never paid: paid access stops now, but earned time that runs later is kept
  if found and m.source = 'paid' then
    update memberships set until = least(coalesce(until, now()), now()) where user_id = p_user;
    return 'paid access ended';
  end if;
  return 'no paid access (' || coalesce(p_status, 'none') || ')';
end $$;
revoke all on function public.stripe_apply_subscription(uuid, text, text, text, text, text, timestamptz, timestamptz, boolean)
  from public, anon, authenticated;

-- ------------------------------------------------------------------ what the Club page shows the signed-in member
create or replace function public.club_status()
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'founding', coalesce(m.founding and m.until is null, false),
    'active',   coalesce(m.active and (m.until is null or m.until > now()), false),
    'until',    m.until,
    'source',   m.source,
    'subscribed', s.status in ('active', 'trialing', 'past_due'),
    'plan',     s.plan,
    'cancel_at_period_end', coalesce(s.cancel_at_period_end, false))
  from (select auth.uid() uid) me
  left join memberships m on m.user_id = me.uid
  left join stripe_subscriptions s on s.user_id = me.uid
  where me.uid is not null
$$;
revoke all on function public.club_status() from public, anon;
grant execute on function public.club_status() to authenticated;

-- ------------------------------------------------------------------ G06: paying members, from billing
create or replace view public.club_paying_members with (security_invoker = true) as
select s.user_id, s.plan, s.status, s.current_period_end, s.cancel_at_period_end, s.updated_at
from stripe_subscriptions s
where s.status in ('active', 'past_due');   -- trialing members haven't paid yet, so they aren't counted
revoke all on public.club_paying_members from public, anon, authenticated;

commit;
