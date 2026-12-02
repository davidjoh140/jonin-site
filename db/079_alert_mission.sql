-- 079 Alert push (David, Dec 2 2026). Applied to Supabase on 2026-12-02 (migration alert_mission).
-- Nobody in Jonin Club had set an alert yet. David chose:
--   * a one-click "Alert me on my Wants" (my_alerts_from_wants), nothing turns on until the member clicks
--   * a new mission "Set your first alert": 25 scrolls, once (xp_rules.first_alert)
--   * Club members without an alert see it first in the profile menu's Next mission; free members don't see it.
-- The scrolls are logged in xp_events (milestone/first_alert) the first time a member has an alert, and kept even if
-- they delete it later, same as votes.

create or replace function public.xp_rules()
returns jsonb language sql immutable set search_path = public, pg_temp as $$
  select jsonb_build_object('vote_character', 5, 'feedback_accepted', 25, 'invite_signup', 50, 'cards_100', 50, 'daily_battle', 5,
                            'streak_3', 10, 'streak_7', 25, 'streak_30', 100, 'first_alert', 25)
$$;

create or replace function public.first_alert_xp()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into xp_events (user_id, kind, ref) values (new.user_id, 'milestone', 'first_alert') on conflict do nothing;
  return new;
end $$;
drop trigger if exists first_alert_xp on public.alert_wants;
create trigger first_alert_xp after insert on public.alert_wants for each row execute function public.first_alert_xp();

insert into public.xp_events (user_id, kind, ref, created_at)
select user_id, 'milestone', 'first_alert', min(created_at) from public.alert_wants group by user_id
on conflict do nothing;

-- Wants (card + version + edition) that no active alert covers yet. An alert covers a Want when it is on the same card
-- and its version / edition filters are empty or include the Want's.
create or replace function public.wants_without_alert(p_user uuid)
returns table (card_id text, printing text, edition text) language sql stable security definer set search_path = public as $$
  select distinct c.card_id, nullif(c.printing, ''), nullif(c.edition, '')
  from collection_items c
  where c.user_id = p_user and c.kind = 'want' and c.qty > 0
    and not exists (select 1 from alert_wants w where w.user_id = p_user and w.card_id = c.card_id and w.active
                      and (w.printings is null or nullif(c.printing, '') is null or c.printing = any (w.printings))
                      and (w.editions  is null or nullif(c.edition, '')  is null or c.edition  = any (w.editions)))
$$;
revoke all on function public.wants_without_alert(uuid) from public, anon, authenticated;

-- One click: an alert for every Want that doesn't have one, using the Want's version and edition, no other filters.
create or replace function public.my_alerts_from_wants()
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); have int; n int := 0; r record; first boolean;
begin
  if uid is null then raise exception 'sign in first'; end if;
  if not public.my_club_active() then raise exception 'Alerts are part of Jonin Club'; end if;
  first := not exists (select 1 from xp_events where user_id = uid and kind = 'milestone' and ref = 'first_alert');
  perform public.my_alert_prefs();
  select count(*) into have from alert_wants where user_id = uid;
  for r in select * from public.wants_without_alert(uid) loop
    exit when have + n >= 200;
    insert into alert_wants (user_id, card_id, active, from_want, printings, editions)
    values (uid, r.card_id, true, true,
            case when r.printing is null then null else array[r.printing] end,
            case when r.edition  is null then null else array[r.edition]  end);
    n := n + 1;
  end loop;
  return jsonb_build_object('added', n, 'left', (select count(*) from public.wants_without_alert(uid)),
                            'scrolls', case when first and n > 0 then (public.xp_rules()->>'first_alert')::int else 0 end);
end $$;
revoke all on function public.my_alerts_from_wants() from public, anon;
grant execute on function public.my_alerts_from_wants() to authenticated;

create or replace function public.user_xp(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with r as (select public.xp_rules() j),
  v as (select coalesce(array_agg(ref order by ref), '{}') chars from public.xp_events where user_id = p_user and kind = 'vote'),
  f as (select count(*)::int n from public.feedback where review = 'accepted' and credit_user = p_user),
  i as (select (public.invite_counts(p_user)->>'counted')::int n),
  m as (select exists (select 1 from public.xp_events where user_id = p_user and kind = 'milestone' and ref = 'cards_100') got,
               exists (select 1 from public.xp_events where user_id = p_user and kind = 'milestone' and ref = 'first_alert') fa),
  b as (select count(*) filter (where kind = 'battle')::int n,
               coalesce(sum(case kind when 'streak_3' then 1 else 0 end), 0)::int s3,
               coalesce(sum(case kind when 'streak_7' then 1 else 0 end), 0)::int s7,
               coalesce(sum(case kind when 'streak_30' then 1 else 0 end), 0)::int s30
        from public.xp_events where user_id = p_user and kind in ('battle', 'streak_3', 'streak_7', 'streak_30')),
  t as (select cardinality(v.chars) * (r.j->>'vote_character')::int + f.n * (r.j->>'feedback_accepted')::int
               + i.n * (r.j->>'invite_signup')::int + (case when m.got then (r.j->>'cards_100')::int else 0 end)
               + (case when m.fa then (r.j->>'first_alert')::int else 0 end)
               + b.n * (r.j->>'daily_battle')::int + b.s3 * (r.j->>'streak_3')::int + b.s7 * (r.j->>'streak_7')::int
               + b.s30 * (r.j->>'streak_30')::int xp,
               v.chars, f.n fn, i.n inv, m.got, m.fa, b.n bn
        from r, v, f, i, m, b)
  select jsonb_build_object('xp', t.xp, 'points', t.xp, 'voted', to_jsonb(t.chars), 'feedback', t.fn, 'invites', t.inv,
                            'cards', public.logged_card_count(p_user), 'cards_100', t.got, 'battles', t.bn,
                            'streak', public.battle_streak(p_user), 'rules', r.j,
                            'first_alert', t.fa, 'wants_open', (select count(*) from public.wants_without_alert(p_user)))
         || public.xp_rank(t.xp)
  from t, r
$$;
