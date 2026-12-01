-- 076: free month of Jonin Club at Jonin rank (300 scrolls) only (David, 2026-12-01).
-- Before: check_reward_50() gave a free month at Chunin rank (100 scrolls) OR after logging 50 cards.
-- That rule was never in the repo (written straight to the live database); this file now holds it.
-- Now: Jonin rank (300 scrolls) only. The 50-card path is gone and there is no second month at Kage.
-- People who already got a free month keep it (reward_50 still blocks a second grant per account).
--
-- Paying members (memberships.source = 'paid'): adding days to `until` does nothing for them, because Stripe
-- still charges on the renewal date. David's rule (Dec 1) is a Stripe credit for their next month, which is
-- not built yet. Until it is, the grant is recorded as owed (granted = false, note 'Stripe credit owed') so it
-- can be applied by hand in Stripe. PLACEHOLDER until the automatic credit exists.
create or replace function public.check_reward_50(p_user uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare x int; pth text := 'Jonin rank'; m public.memberships; u timestamptz := now() + interval '30 days';
begin
  if p_user is null or exists (select 1 from public.reward_50 where user_id = p_user) then return; end if;
  if exists (select 1 from public.admins where user_id = p_user) then return; end if;
  if coalesce((select value from public.jonin_switches where key = 'reward_50_paused'), false) then return; end if;
  x := coalesce((public.user_xp(p_user)->>'xp')::int, 0);
  if x < 300 then return; end if;
  select * into m from public.memberships where user_id = p_user;
  if found and m.active and (m.until is null or m.until > now()) then
    if m.until is null then
      insert into public.reward_50(user_id, path, granted, note) values (p_user, pth, false, 'already had Club with no end date');
    elsif m.source = 'paid' then
      insert into public.reward_50(user_id, path, granted, note) values (p_user, pth, false, 'paying member: Stripe credit owed for next month');
    else
      update public.memberships set until = m.until + interval '30 days', upgrade_notice = 'premium' where user_id = p_user;
      insert into public.reward_50(user_id, path, granted, until, note) values (p_user, pth, true, m.until + interval '30 days', 'added 30 days to existing Club');
    end if;
    return;
  end if;
  insert into public.memberships(user_id, tier, founding, active, since, until, source, note, upgrade_notice)
    values (p_user, 'premium', false, true, now(), u, 'reward', 'Free month: ' || pth, 'premium')
    on conflict (user_id) do update set active = true, until = u, source = 'reward',
      note = 'Free month: ' || pth, since = now(), upgrade_notice = 'premium';
  insert into public.reward_50(user_id, path, granted, until, note) values (p_user, pth, true, u, 'free month');
exception when others then
  raise warning 'reward check failed for %: %', p_user, sqlerrm;  -- never block a member's action
end $function$;
