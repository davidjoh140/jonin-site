-- db/143 (Dec 18, David): Hub → Growth → Scanner.
-- 1) site_events accepts scanner opens and Raw/Graded switches (theme.js logScan), so the Hub can see opens without a scan.
alter table public.site_events drop constraint site_events_kind_check;
alter table public.site_events add constraint site_events_kind_check
  check (kind = any (array['view','search','card','ebay','card-scan-open','card-scan-mode']));

-- 2) hub_scanner_json(days, include_admin): the Scanner tab's numbers (applied live Dec 18 as hub_scanner_json + hub_scanner_json_people_order).
-- Dec 18: Hub > Growth > Scanner. Raw scans (card_snaps), graded lookups (psa_requests + psa_certs), PSA calls vs cap,
-- scanner opens (site_events card-scan-*) and eBay clicks from scan results (site_events kind ebay, term raw-scan_/slab-scan_).
-- Admin scans (public.admins) are left out unless p_admin = true. Days are Eastern time.
-- eBay clicks and opens can't be split by account (site_events has no user), so they always include admin.
create or replace function public.hub_scanner_json(p_days int default 30, p_admin boolean default false)
returns jsonb language sql stable security definer set search_path to 'public' as $$
with w as (select ((now() at time zone 'America/New_York')::date - (greatest(1,least(365,p_days)) - 1)) s,
                  (now() at time zone 'America/New_York')::date e),
adm as (select user_id from admins where not p_admin),
rs as (select s.*, (s.at at time zone 'America/New_York')::date d from card_snaps s, w
        where s.at >= (w.s::timestamp at time zone 'America/New_York') and s.user_id not in (select user_id from adm)),
gr as (select r.*, (r.at at time zone 'America/New_York')::date d, coalesce(c.status,'pending') st, c.card_id, c.grade_label
         from psa_requests r left join psa_certs c on c.cert = r.cert, w
        where r.at >= (w.s::timestamp at time zone 'America/New_York') and r.user_id not in (select user_id from adm)),
ev as (select e.*, (e.at at time zone 'America/New_York')::date d from site_events e, w
        where e.at >= (w.s::timestamp at time zone 'America/New_York')
          and (e.kind like 'card-scan%' or (e.kind = 'ebay' and (e.term like 'raw-scan\_%' or e.term like 'slab-scan\_%')))),
days as (select generate_series(w.s, w.e, interval '1 day')::date d from w)
select jsonb_build_object(
 'days', p_days, 'admin', p_admin, 'psaLimit', psa_daily_limit(),
 'first', (select min(at)::date from card_snaps),
 'cur', jsonb_build_object(
   'raw', (select count(*) from rs), 'ok', (select count(*) from rs where status='ok'),
   'pick', (select count(*) from rs where status='pick'), 'miss', (select count(*) from rs where status='no_match'),
   'err', (select count(*) from rs where status not in ('ok','pick','no_match')),
   'msMed', (select percentile_cont(0.5) within group (order by ms) from rs where ms is not null),
   'graded', (select count(*) from gr), 'gradedOk', (select count(*) from gr where st='ok'),
   'gradedErr', (select count(*) from gr where st not in ('ok','pending')),
   'users', (select count(distinct user_id) from (select user_id from rs union all select user_id from gr) u),
   'opens', (select count(*) from ev where kind='card-scan-open'),
   'eclicksRaw', (select count(*) from ev where kind='ebay' and term like 'raw-scan\_%'),
   'eclicksSlab', (select count(*) from ev where kind='ebay' and term like 'slab-scan\_%'),
   'earn', (select coalesce(sum(earnings),0) from epn_tx_attributed, w where event_date >= w.s and spot in ('raw-scan','slab-scan')),
   'psaCalls', (select coalesce(sum(calls),0) from psa_usage, w where day >= w.s)),
 'daily', (select jsonb_agg(jsonb_build_object('d', dd.d,
     'ok', (select count(*) from rs where rs.d=dd.d and status='ok'),
     'pick', (select count(*) from rs where rs.d=dd.d and status='pick'),
     'miss', (select count(*) from rs where rs.d=dd.d and status not in ('ok','pick')),
     'raw', (select count(*) from rs where rs.d=dd.d),
     'graded', (select count(*) from gr where gr.d=dd.d),
     'users', (select count(distinct user_id) from (select user_id from rs where rs.d=dd.d union all select user_id from gr where gr.d=dd.d) u),
     'hit', (select round(100.0*count(*) filter (where status in ('ok','pick'))/nullif(count(*),0)) from rs where rs.d=dd.d),
     'ms', (select round(avg(ms)) from rs where rs.d=dd.d and ms is not null),
     'psa', (select calls from psa_usage where day=dd.d),
     'eclicks', (select count(*) from ev where ev.d=dd.d and kind='ebay'),
     'opens', (select count(*) from ev where ev.d=dd.d and kind='card-scan-open')) order by dd.d) from days dd),
 'misses', (select jsonb_agg(x) from (
     select coalesce(nullif(read->>'name',''), 'Couldn''t read the card') nm, read->>'number' num, count(*) n,
            count(distinct user_id) users, max(at) last
       from rs where status not in ('ok','pick') group by 1,2 order by 3 desc, 5 desc limit 15) x),
 'picks', (select jsonb_agg(x) from (
     select rs.card_id, c.number, c.name, st.name set_name, count(*) n,
            round(avg(coalesce(array_length(rs.candidates,1),0)),1) opts
       from rs left join cards c on c.id=rs.card_id left join sets st on st.id=c.set_id
      where rs.status='pick' group by 1,2,3,4 order by 5 desc limit 10) x),
 'recent', (select jsonb_agg(x) from (
     select * from (
       select 'raw' t, rs.at, coalesce(p.handle,'(no handle)') who, rs.status st, rs.ms, rs.how,
              coalesce(c.number||' '||c.name, nullif(rs.read->>'name','')) card, null::text grade
         from rs left join profiles p on p.id=rs.user_id left join cards c on c.id=rs.card_id
       union all
       select 'graded', gr.at, coalesce(p.handle,'(no handle)'), gr.st, null, null,
              coalesce(c.number||' '||c.name, gr.card_id), gr.grade_label
         from gr left join profiles p on p.id=gr.user_id left join cards c on c.id=gr.card_id) a
     order by at desc limit 40) x),
 'people', (select jsonb_agg(x order by x.raw + x.graded desc, x.last desc) from (
     select coalesce(p.handle,'(no handle)') who, sum(raw)::int raw, sum(hits)::int hits, sum(g)::int graded, max(last) last,
            bool_or(exists (select 1 from memberships m where m.user_id=u.user_id and m.active and (m.until is null or m.until>now()))) paid
       from (select user_id, 1 raw, (status in ('ok','pick'))::int hits, 0 g, at last from rs
             union all select user_id, 0, 0, 1, at from gr) u
       left join profiles p on p.id=u.user_id group by p.handle limit 30) x)
);
$$;
revoke all on function public.hub_scanner_json(int, boolean) from public, anon, authenticated;
