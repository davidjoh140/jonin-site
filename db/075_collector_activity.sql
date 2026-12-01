-- 075_collector_activity.sql — growth week 1 (2026-12-01): the measurement needed to test whether the Weekly Market
-- Report and community outreach bring in collectors who save a card and come back the next week.
-- NOT applied to prod yet: tested on jonin-test; prod only after David OKs the PR.
--
-- 1. collector_activity: one row per collecting action, written by triggers, so "first save" and "active this week"
--    have real timestamps (collection_items only keeps updated_at, which moves on every edit and loses removals).
--    Triggers never block a save: any error inside them is swallowed.
-- 2. profiles.signup_*: where a new member came from (utm_* from tagged links, else the referrer), recorded once by
--    the homepage through record_signup_source() within 7 days of sign-up.
-- 3. growth_scorecard(weeks): the weekly scorecard (admins / service key only).
--
-- PLACEHOLDER definitions (to confirm with David):
--   qualifying action = have_add | want_add | slab_add | list_add | alert_on (votes, battles, feedback don't count)
--   activated         = first qualifying action within 7 days of registration
--   returned          = activated in week W and took a qualifying action in week W+1
--   weekly active collector (WAC) = any member with a qualifying action that week
--   weeks run Monday–Sunday, New York time

begin;

-- ------------------------------------------------------------------ 1. activity log
create table if not exists public.collector_activity (
  id       bigserial primary key,
  user_id  uuid not null references auth.users(id) on delete cascade,
  at       timestamptz not null default now(),
  action   text not null check (action in ('have_add','want_add','slab_add','list_add','alert_on')),
  card_id  text,
  approx   boolean not null default false   -- true = backfilled from existing rows (time is an upper bound)
);
create index if not exists collector_activity_user_at on public.collector_activity (user_id, at);
create index if not exists collector_activity_at on public.collector_activity (at);
alter table public.collector_activity enable row level security;   -- no policies: only definer functions read it
comment on table public.collector_activity is
  'Growth week 1 (2026-12-01): one row per collecting action (have/want/slab/list add, alert on), written by triggers. Read via growth_scorecard().';

create or replace function public.log_collector_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare a text; c text; u uuid;
begin
  begin
    if tg_table_name = 'collection_items' then
      if new.qty is null or new.qty <= 0 then return new; end if;
      if tg_op = 'UPDATE' and new.qty <= coalesce(old.qty, 0) then return new; end if;
      a := case new.kind when 'have' then 'have_add' when 'want' then 'want_add' end;
      u := new.user_id; c := new.card_id;
    elsif tg_table_name = 'collection_slabs' then
      a := 'slab_add'; u := new.user_id; c := new.card_id;
    elsif tg_table_name = 'card_list_items' then
      a := 'list_add'; u := new.user_id; c := new.card_id;
    elsif tg_table_name = 'alert_wants' then
      if not coalesce(new.active, false) then return new; end if;
      if tg_op = 'UPDATE' and coalesce(old.active, false) then return new; end if;
      a := 'alert_on'; u := new.user_id; c := new.card_id;
    end if;
    if a is not null and u is not null then
      insert into public.collector_activity (user_id, action, card_id) values (u, a, c);
    end if;
  exception when others then
    null;   -- measurement must never break a save
  end;
  return new;
end $$;
revoke all on function public.log_collector_activity() from public, anon, authenticated;

drop trigger if exists collector_activity_items on public.collection_items;
create trigger collector_activity_items after insert or update of qty on public.collection_items
  for each row execute function public.log_collector_activity();
drop trigger if exists collector_activity_slabs on public.collection_slabs;
create trigger collector_activity_slabs after insert on public.collection_slabs
  for each row execute function public.log_collector_activity();
drop trigger if exists collector_activity_lists on public.card_list_items;
create trigger collector_activity_lists after insert on public.card_list_items
  for each row execute function public.log_collector_activity();
drop trigger if exists collector_activity_alerts on public.alert_wants;
create trigger collector_activity_alerts after insert or update of active on public.alert_wants
  for each row execute function public.log_collector_activity();

-- Backfill from what exists today (approx = true). collection_items.updated_at is the LAST edit, so these times are
-- upper bounds and removed items are missing: weeks before this migration are a floor, not a measurement.
insert into public.collector_activity (user_id, at, action, card_id, approx)
select user_id, updated_at, kind || '_add', card_id, true from public.collection_items
 where qty > 0 and kind in ('have','want') and updated_at is not null
   and not exists (select 1 from public.collector_activity where approx);
insert into public.collector_activity (user_id, at, action, card_id, approx)
select user_id, created_at, 'slab_add', card_id, true from public.collection_slabs
 where created_at is not null and not exists (select 1 from public.collector_activity where approx and action = 'slab_add');
insert into public.collector_activity (user_id, at, action, card_id, approx)
select user_id, added_at, 'list_add', card_id, true from public.card_list_items
 where added_at is not null and not exists (select 1 from public.collector_activity where approx and action = 'list_add');
insert into public.collector_activity (user_id, at, action, card_id, approx)
select user_id, created_at, 'alert_on', card_id, true from public.alert_wants
 where active and created_at is not null and not exists (select 1 from public.collector_activity where approx and action = 'alert_on');

-- ------------------------------------------------------------------ 2. where new members came from
alter table public.profiles
  add column if not exists signup_source   text,
  add column if not exists signup_medium   text,
  add column if not exists signup_campaign text,
  add column if not exists signup_content  text,
  add column if not exists signup_landing  text,
  add column if not exists signup_source_at timestamptz;

create or replace function public.record_signup_source(p_source text, p_medium text, p_campaign text,
                                                       p_landing text, p_content text default null)
returns void language plpgsql security definer set search_path = public, auth as $$
declare uid uuid := auth.uid(); made timestamptz;
begin
  if uid is null then return; end if;
  select created_at into made from auth.users where id = uid;
  if made is null or made < now() - interval '7 days' then return; end if;   -- new members only
  update public.profiles set
    signup_source   = nullif(left(regexp_replace(coalesce(p_source,''),   '[^\w.\-]', '', 'g'), 60), ''),
    signup_medium   = nullif(left(regexp_replace(coalesce(p_medium,''),   '[^\w.\-]', '', 'g'), 60), ''),
    signup_campaign = nullif(left(regexp_replace(coalesce(p_campaign,''), '[^\w.\-]', '', 'g'), 80), ''),
    signup_content  = nullif(left(regexp_replace(coalesce(p_content,''),  '[^\w.\-]', '', 'g'), 80), ''),
    signup_landing  = nullif(left(coalesce(p_landing,''), 200), ''),
    signup_source_at = now()
  where id = uid and signup_source_at is null;                              -- first answer sticks
end $$;
revoke all on function public.record_signup_source(text,text,text,text,text) from public, anon;
grant execute on function public.record_signup_source(text,text,text,text,text) to authenticated;

-- ------------------------------------------------------------------ 3. weekly scorecard
create or replace function public.growth_scorecard(p_weeks int default 8)
returns table (
  week_start          date,
  registrations       int,
  regs_by_source      jsonb,   -- {"reddit": 3, "(unknown)": 2}: profiles.signup_source, else found_via (self-reported)
  activated_7d        int,     -- of this week's registrations: first save within 7 days
  activation_complete boolean, -- false while some of this week's sign-ups still have days left in their 7-day window
  activated_in_week   int,     -- members whose first save happened this week (any registration date)
  returned_next_week  int,     -- of activated_in_week: a qualifying action in the following week
  return_complete     boolean, -- false until the following week has ended
  weekly_active       int,     -- members with any qualifying action this week (target: 150)
  actions             int,
  approx_rows         int      -- backfilled rows in this week (times are upper bounds)
) language plpgsql stable security definer set search_path = public, auth as $$
begin
  -- API callers need an admin account (or the service key); direct database sessions (no JWT claims) are trusted.
  -- (current_user can't be used here: inside a security definer function it is always the owner.)
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::json->>'role', 'none') in ('anon', 'authenticated')
     and not public.is_admin() then
    raise exception 'admins only';
  end if;
  return query
  with tz as (select 'America/New_York'::text z),
  weeks as (
    select (date_trunc('week', (now() at time zone (select z from tz))) - make_interval(weeks => g))::date ws
    from generate_series(0, greatest(p_weeks, 1) - 1) g),
  u as (
    select au.id, au.created_at, (date_trunc('week', au.created_at at time zone (select z from tz)))::date ws,
           coalesce(p.signup_source, case when p.found_via is not null then 'said:' || p.found_via end, '(unknown)') src
    from auth.users au left join public.profiles p on p.id = au.id),
  act as (
    select a.user_id, a.at, a.approx, (date_trunc('week', a.at at time zone (select z from tz)))::date ws
    from public.collector_activity a),
  firsts as (select user_id, min(at) f, (date_trunc('week', min(at) at time zone (select z from tz)))::date ws
             from public.collector_activity group by user_id)
  select w.ws,
    (select count(*) from u where u.ws = w.ws)::int,
    coalesce((select jsonb_object_agg(src, n) from (select src, count(*) n from u where u.ws = w.ws group by src) s), '{}'::jsonb),
    (select count(*) from u join firsts f on f.user_id = u.id
      where u.ws = w.ws and f.f <= u.created_at + interval '7 days')::int,
    (now() >= ((w.ws + 7)::timestamp at time zone (select z from tz)) + interval '7 days'),
    (select count(*) from firsts f where f.ws = w.ws)::int,
    (select count(*) from firsts f where f.ws = w.ws
       and exists (select 1 from act where act.user_id = f.user_id and act.ws = w.ws + 7))::int,
    (now() >= ((w.ws + 14)::timestamp at time zone (select z from tz))),
    (select count(distinct user_id) from act where act.ws = w.ws)::int,
    (select count(*) from act where act.ws = w.ws)::int,
    (select count(*) from act where act.ws = w.ws and act.approx)::int
  from weeks w order by w.ws;
end $$;
revoke all on function public.growth_scorecard(int) from public, anon;
grant execute on function public.growth_scorecard(int) to authenticated;   -- raises for non-admins
comment on function public.growth_scorecard(int) is
  'Growth week 1 (2026-12-01) weekly scorecard. PLACEHOLDER definitions in db/075_collector_activity.sql header.';

commit;
