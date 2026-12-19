-- Raw scans count once per card (David, Dec 19 2026). The raw scanner keeps reading while a card is under the camera,
-- so one card held up for a few seconds was making 3-6 card_snaps rows, each counted as a scan (a tester's 6 cards = 18
-- counted reads). Now a read counts only when it is a NEW card or a NEW COPY for that member:
--   ok:   the phone marked the read fresh (read._fresh: a new card, or the same card held up again after the camera
--         saw an empty outline, i.e. another copy; David, Dec 19: "if people scan multiple copies in a row we account
--         for that"), or no ok/pick row of the same member for the same card in the REPEAT_MIN minutes before;
--   pick: no pick row of the same member with the same first candidate in the REPEAT_MIN minutes before.
-- Blank reads (no_match) never counted and still don't. PLACEHOLDER: REPEAT_MIN = 10.
-- scan_allowance() is db/142's with only the raw count line changed.

create or replace function public.raw_scans_counted(p_uid uuid, p_since timestamptz)
returns table (at timestamptz) language sql stable security definer set search_path to 'public' as $$
  with r as (
    select s.at, s.status, coalesce(s.card_id, s.candidates[1]) k, coalesce((s.read->>'_fresh')::boolean, false) fresh
      from card_snaps s
     where s.user_id = p_uid and s.at >= p_since - interval '10 minutes' and s.status in ('ok', 'pick'))
  select r.at from r
   where r.at >= p_since
     and ((r.status = 'ok' and r.fresh) or not exists (select 1 from r q where q.k = r.k and q.at < r.at and q.at >= r.at - interval '10 minutes'
                       and (r.status = 'ok' or q.status = 'pick')))
$$;
revoke all on function public.raw_scans_counted(uuid, timestamptz) from public, anon, authenticated;

-- p_on overrides the switch (testing only; normal callers leave it out).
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
    from raw_scans_counted(p_uid, least(m0, d0));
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

