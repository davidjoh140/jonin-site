-- Daily visit reward (David, 2026-12-19): signed-in members get 3 scrolls on their first visit each day (New York day,
-- same clock as the daily battle). Visiting on consecutive days builds a visit streak; every 7th day in a row pays
-- +10 bonus scrolls. Missing a day resets the streak to 0.
-- The first visit of the day shows a popup with the reward and today's battle. Members can tick "Don't show this again"
-- (profiles.daily_popup_off): they still get the scrolls, see a small "+3 📜" note in the header instead, and can vote
-- in the battle by hand. Signed-out visitors get no popup.
-- PLACEHOLDERS for David: 3 a day (xp_rules daily_visit), +10 every 7 days (xp_rules visit_streak_7).
-- This streak is separate from the battle-vote streak (db/039).

alter table public.profiles add column if not exists daily_popup_off boolean not null default false;

create or replace function public.xp_rules() returns jsonb language sql immutable set search_path to 'public', 'pg_temp' as $$
  select jsonb_build_object('vote_character', 5, 'feedback_accepted', 25, 'invite_signup', 50, 'cards_100', 50, 'daily_battle', 5,
                            'streak_3', 10, 'streak_7', 25, 'streak_30', 100, 'first_alert', 25,
                            'daily_visit', 3, 'visit_streak_7', 10)
$$;

-- Consecutive visited days ending today (or yesterday, so it isn't shown as broken before today's visit counts).
create or replace function public.visit_streak(p_user uuid) returns int
language plpgsql stable security definer set search_path = public as $$
declare dd date := battle_day(); n int := 0;
begin
  if not exists (select 1 from xp_events where user_id = p_user and kind = 'daily_visit' and ref = dd::text) then dd := dd - 1; end if;
  while exists (select 1 from xp_events where user_id = p_user and kind = 'daily_visit' and ref = dd::text) loop
    n := n + 1; dd := dd - 1;
  end loop;
  return n;
end $$;
revoke all on function public.visit_streak(uuid) from public, anon, authenticated;

-- Called by acct.js on a signed-in page view (once a day per browser). Safe to call again: claimed is true only the
-- first time today, on any device.
create or replace function public.claim_daily_visit() returns jsonb
language plpgsql security definer set search_path = public as $$
declare d date := battle_day(); u uuid := auth.uid(); got int := 0; n int; bonus int := 0; r jsonb := xp_rules();
begin
  if u is null then raise exception 'sign in first'; end if;
  insert into xp_events(user_id, kind, ref) values (u, 'daily_visit', d::text) on conflict do nothing;
  get diagnostics got = row_count;
  n := visit_streak(u);
  if got > 0 and n > 0 and n % 7 = 0 then
    insert into xp_events(user_id, kind, ref) values (u, 'visit_streak_7', d::text) on conflict do nothing;
    bonus := (r->>'visit_streak_7')::int;
  end if;
  return jsonb_build_object('claimed', got > 0, 'day', d,
    'scrolls', (r->>'daily_visit')::int, 'bonus', bonus, 'bonus_scrolls', (r->>'visit_streak_7')::int,
    'streak', n, 'to_bonus', 7 - (n % 7),
    'popup_off', coalesce((select daily_popup_off from profiles where id = u), false),
    'battle_done', exists (select 1 from battle_votes where day = d and user_id = u));
end $$;
revoke all on function public.claim_daily_visit() from public, anon;
grant execute on function public.claim_daily_visit() to authenticated;

create or replace function public.set_daily_popup(p_off boolean) returns boolean
language sql security definer set search_path = public as $$
  update profiles set daily_popup_off = coalesce(p_off, false) where id = auth.uid() returning daily_popup_off
$$;
revoke all on function public.set_daily_popup(boolean) from public, anon;
grant execute on function public.set_daily_popup(boolean) to authenticated;

-- Scroll totals: add daily visits and visit-streak bonuses (everything else unchanged from the live version).
create or replace function public.user_xp(p_user uuid) returns jsonb
language sql stable security definer set search_path to 'public' as $function$
  with r as (select public.xp_rules() j),
  v as (select coalesce(array_agg(ref order by ref), '{}') chars from public.xp_events where user_id = p_user and kind = 'vote'),
  f as (select count(*)::int n from public.feedback where review = 'accepted' and credit_user = p_user),
  i as (select (public.invite_counts(p_user)->>'counted')::int n),
  m as (select exists (select 1 from public.xp_events where user_id = p_user and kind = 'milestone' and ref = 'cards_100') got,
               exists (select 1 from public.xp_events where user_id = p_user and kind = 'milestone' and ref = 'first_alert') fa),
  b as (select count(*) filter (where kind = 'battle')::int n,
               coalesce(sum(case kind when 'streak_3' then 1 else 0 end), 0)::int s3,
               coalesce(sum(case kind when 'streak_7' then 1 else 0 end), 0)::int s7,
               coalesce(sum(case kind when 'streak_30' then 1 else 0 end), 0)::int s30,
               count(*) filter (where kind = 'daily_visit')::int dv,
               count(*) filter (where kind = 'visit_streak_7')::int vs
        from public.xp_events where user_id = p_user
          and kind in ('battle', 'streak_3', 'streak_7', 'streak_30', 'daily_visit', 'visit_streak_7')),
  t as (select cardinality(v.chars) * (r.j->>'vote_character')::int + f.n * (r.j->>'feedback_accepted')::int
               + i.n * (r.j->>'invite_signup')::int + (case when m.got then (r.j->>'cards_100')::int else 0 end)
               + (case when m.fa then (r.j->>'first_alert')::int else 0 end)
               + b.n * (r.j->>'daily_battle')::int + b.s3 * (r.j->>'streak_3')::int + b.s7 * (r.j->>'streak_7')::int
               + b.s30 * (r.j->>'streak_30')::int
               + b.dv * (r.j->>'daily_visit')::int + b.vs * (r.j->>'visit_streak_7')::int xp,
               v.chars, f.n fn, i.n inv, m.got, m.fa, b.n bn, b.dv
        from r, v, f, i, m, b)
  select jsonb_build_object('xp', t.xp, 'points', t.xp, 'voted', to_jsonb(t.chars), 'feedback', t.fn, 'invites', t.inv,
                            'cards', public.logged_card_count(p_user), 'cards_100', t.got, 'battles', t.bn,
                            'streak', public.battle_streak(p_user), 'rules', r.j,
                            'visits', t.dv, 'visit_streak', public.visit_streak(p_user),
                            'first_alert', t.fa, 'wants_open', (select count(*) from public.wants_without_alert(p_user)))
         || public.xp_rank(t.xp)
  from t, r
$function$;
revoke all on function public.user_xp(uuid) from public, anon, authenticated;
