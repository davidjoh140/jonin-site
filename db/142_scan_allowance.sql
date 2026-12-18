-- Scan allowance for the Jonin Club launch (David, Dec 18 2026).
-- One paid tier: Jonin Club, $5/month or $50/year. Founders keep Club free for life (memberships with until = null).
--   Free members: 10 scans a month, raw reads and new PSA certs counted together.
--   Club members: raw scans unlimited (hidden abuse guard 3,000 a day); 300 new PSA certs a month.
--   Admins: no limits. Certs Jonin already looked up never count (psa-lookup answers from psa_certs first).
-- Counts: raw = card_snaps rows with status ok/pick (a read that found a card); graded = psa_requests rows (one per real
-- PSA call). Months and days are UTC.
-- Launch switch jonin_switches.scan_paywall (off until David launches): while off, the old rules stay
-- (free 20 raw a day, members 5,000 a month, 10 PSA lookups a day).
-- PLACEHOLDERS, all in scan_allowance(): 10 free, 3,000/day guard, 300 graded, UTC months.

insert into public.jonin_switches (key, value, note)
values ('scan_paywall', false, 'New scan allowance (db/142): free 10/month shared, Club unlimited raw + 300 PSA/month. Turn on at Jonin Club launch.')
on conflict (key) do nothing;

-- p_on overrides the switch (testing only; normal callers leave it out).
drop function if exists public.scan_allowance(uuid);
create or replace function public.scan_allowance(p_uid uuid, p_on boolean default null) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare
  free_month  constant int := 10;     -- PLACEHOLDER: free scans a month, raw + graded together
  club_guard  constant int := 3000;   -- PLACEHOLDER: hidden daily raw ceiling for Club (bots, shared logins)
  club_graded constant int := 300;    -- PLACEHOLDER: new PSA certs a month for Club
  on_ boolean := coalesce(p_on, (select value from jonin_switches where key = 'scan_paywall'), false);
  m0 timestamptz := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  d0 timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  paid boolean; raw_m int; raw_d int; gr_m int; gr_d int;
begin
  if p_uid is null then return null; end if;
  if exists (select 1 from admins where user_id = p_uid) then
    return jsonb_build_object('paid', true, 'admin', true, 'raw_limit', null, 'raw_used', 0, 'raw_period', 'none',
                              'graded_limit', null, 'graded_used', 0, 'graded_period', 'none', 'shared', false);
  end if;
  paid := exists (select 1 from memberships where user_id = p_uid and active and (until is null or until > now()));
  select count(*) filter (where at >= m0), count(*) filter (where at >= d0) into raw_m, raw_d
    from card_snaps where user_id = p_uid and at >= least(m0, d0) and status in ('ok', 'pick');
  select count(*) filter (where at >= m0), count(*) filter (where at >= d0) into gr_m, gr_d
    from psa_requests where user_id = p_uid and at >= least(m0, d0);

  if not on_ then   -- old rules, unchanged until launch
    return jsonb_build_object('paid', paid, 'shared', false,
      'raw_limit', case when paid then 5000 else 20 end, 'raw_used', case when paid then raw_m else raw_d end,
      'raw_period', case when paid then 'month' else 'day' end,
      'graded_limit', 10, 'graded_used', gr_d, 'graded_period', 'day');
  end if;
  if paid then
    return jsonb_build_object('paid', true, 'shared', false,
      'raw_limit', club_guard, 'raw_used', raw_d, 'raw_period', 'guard',   -- 'guard': the site shows no count
      'graded_limit', club_graded, 'graded_used', gr_m, 'graded_period', 'month');
  end if;
  return jsonb_build_object('paid', false, 'shared', true,
    'raw_limit', free_month, 'raw_used', raw_m + gr_m, 'raw_period', 'month',
    'graded_limit', free_month, 'graded_used', raw_m + gr_m, 'graded_period', 'month');
end $$;
revoke all on function public.scan_allowance(uuid, boolean) from public, anon, authenticated;

-- The signed-in member's own allowance (for the scanner and Club page).
create or replace function public.my_scan_allowance() returns jsonb
language sql stable security definer set search_path to 'public' as $$ select public.scan_allowance(auth.uid()) $$;
grant execute on function public.my_scan_allowance() to authenticated;

-- PSA claim now asks scan_allowance for the member's graded pool. Returns 'limit' over the new pool,
-- 'daily_cap' under the old rules (what the site already understands).
create or replace function public.psa_member_claim(p_user uuid, p_cert text) returns text
language plpgsql security definer set search_path to 'public' as $$
declare a jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('psa_member'), hashtext(p_user::text));
  a := scan_allowance(p_user);
  if (a->>'graded_limit') is not null and (a->>'graded_used')::int >= (a->>'graded_limit')::int then
    return case when a->>'graded_period' = 'day' then 'daily_cap' else 'limit' end;
  end if;
  if exists (select 1 from psa_certs where cert = p_cert and status = 'error' and fetched_at > now() - interval '10 minutes') then
    return 'busy';
  end if;
  begin
    insert into psa_inflight(cert, at) values (p_cert, now())
      on conflict (cert) do update set at = now() where psa_inflight.at < now() - interval '2 minutes';
    if not found then return 'busy'; end if;
    if not psa_take(1, 0) then raise exception 'psa_limit' using errcode = 'JN001'; end if;
    insert into psa_requests(user_id, cert) values (p_user, p_cert);
    return 'go';
  exception when sqlstate 'JN001' then return 'psa_limit';
  end;
end $$;
