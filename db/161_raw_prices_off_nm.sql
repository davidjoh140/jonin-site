-- 161: raw prices come off the Near Mint price (David, Dec 31 2026). Already applied live, as migrations raw_cond_nm_sales_only,
-- raw_nm_floor_and_main_raw and raw_nm_prices_drop_n1677_holdout. Slab prices are unchanged (db/160).
-- raw_nm_prices(): NM = NM sales only (middle of last 3, or an average favoring the newest). If a worse copy sold after the
-- last NM for MORE, NM is that same price until another NM sells. A worse sale is never divided up.
-- LP 60, MP 38, HP 24, DMG 18 percent of NM. No NM sale: each condition keeps the price from its own sales.
-- Main Raw estimate = the NM price when there is one, still never above the cheapest NM copy listed.
-- Backtest (raw $20+, a worse copy had sold above NM): miss on the next NM sale 27%, against 39% holding the old NM price
-- and 100% dividing up (35 sales).
-- Prices before: harness.estimates_cond_before_nm_base_20261231, harness.estimates_before_raw_nm_20261231.

CREATE OR REPLACE FUNCTION public.raw_nm_prices(half_life_days numeric DEFAULT 30)
 RETURNS TABLE(card_id text, pr text, ed text, e numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with b as (
    select s.id, s.card_id, coalesce(s.printing,'') pr, coalesce(s.edition,'') ed, s.condition, s.price, s.sold_at
    from sales_for_prices s
    where coalesce(s.grader,'Raw') = 'Raw' and coalesce(s.printing,'') <> '?' and coalesce(s.edition,'') <> '?'
      and s.condition in ('NM','LP','MP','HP','DMG')
  ), nm0 as (
    select *, row_number() over (partition by card_id, pr, ed order by sold_at desc, id desc) rn,
           count(*) filter (where sold_at > now() - interval '365 days') over (partition by card_id, pr, ed) recent
    from b where condition = 'NM'
  ), nm1 as (
    select *, power(0.5, extract(epoch from (now() - sold_at)) / 86400.0 / half_life_days) w
    from nm0 where (recent > 0 and sold_at > now() - interval '365 days') or (recent = 0 and rn <= 3)
  ), nm as (
    select card_id, pr, ed, max(sold_at) last_nm,
           (case when max(recent) >= 3 then percentile_cont(0.5) within group (order by price::float8) filter (where rn <= 3)
                 else (sum(price * w) / nullif(sum(w), 0))::float8 end)::numeric e
    from nm1 group by 1,2,3
  )
  select nm.card_id, nm.pr, nm.ed, coalesce(up.price, nm.e)
  from nm left join lateral (
    select b.price from b
    where b.card_id = nm.card_id and b.pr = nm.pr and b.ed = nm.ed and b.condition <> 'NM'
      and b.sold_at > nm.last_nm and b.price > nm.e
    order by b.sold_at desc, b.id desc limit 1) up on true
$function$
;

CREATE OR REPLACE FUNCTION public.refresh_price_estimates(half_life_days numeric DEFAULT 30)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  n int;
  slab_days  constant int    := 90;    -- PLACEHOLDER: slab sales this recent count
  last_w     constant float8 := 0.5;   -- PLACEHOLDER: each older sale counts this much of the one after it
  drift_max  constant int    := 60;    -- PLACEHOLDER: never adjust a sale for more than this many days of market move
  drift_min  constant int    := 30;    -- PLACEHOLDER: fewer resale pairs than this = no market adjustment
  drift float8;                        -- slab market move per day (log), from same-version resales in the last 30 days
begin
  select case when count(*) >= drift_min then sum(lr) / sum(gap) else 0 end into drift
  from (
    select sold_at,
           greatest(-1, least(1, ln(price::float8 / lag(price::float8) over w))) lr,
           extract(epoch from sold_at - lag(sold_at) over w)::float8 / 86400 gap
    from sales_for_prices
    where coalesce(grader,'Raw') <> 'Raw' and price > 0 and coalesce(printing,'') <> '?' and coalesce(edition,'') <> '?'
    window w as (partition by card_id, coalesce(printing,''), coalesce(edition,''), grader, coalesce(grade,'') order by sold_at, id)
  ) x
  where lr is not null and gap between 1 and 60 and sold_at >= now() - interval '30 days';
  drift := coalesce(drift, 0);

  delete from price_estimates where true;
  with base as (
    select s.*, coalesce(printing,'') pr, coalesce(edition,'') ed, coalesce(grader,'Raw') gr, coalesce(grade,'') gd,
           row_number() over v rn,
           first_value(sold_at) over v last_at,
           count(*) filter (where sold_at > now() - interval '365 days')
             over (partition by card_id, coalesce(printing,''), coalesce(edition,''), coalesce(grader,'Raw'), coalesce(grade,'')) recent,
           count(*) filter (where sold_at > now() - make_interval(days => slab_days) and price > 0)
             over (partition by card_id, coalesce(printing,''), coalesce(edition,''), coalesce(grader,'Raw'), coalesce(grade,'')) recent_slab
    from sales_for_prices s
    where coalesce(printing,'') <> '?' and coalesce(edition,'') <> '?'
    window v as (partition by card_id, coalesce(printing,''), coalesce(edition,''), coalesce(grader,'Raw'), coalesce(grade,'') order by sold_at desc, id desc)
  ), used as (
    select *, power(0.5, extract(epoch from (now() - sold_at)) / 86400.0 / half_life_days) w,
           case when gr <> 'Raw' and recent_slab >= 3 and price > 0 and sold_at > now() - make_interval(days => slab_days)
                then power(last_w, rn::float8) end sw,
           case when price > 0 then ln(price::float8)
                + drift * least(extract(epoch from (last_at - sold_at))::float8 / 86400, drift_max) end adj
    from base where (recent > 0 and sold_at > now() - interval '365 days') or (recent = 0 and rn <= 3)
  ), est as (
    select card_id, pr, ed, gr, gd,
           round((case when count(sw) >= 3 then exp(sum(adj * sw) / sum(sw))
                        when max(recent) >= 3 then percentile_cont(0.5) within group (order by price::float8) filter (where rn <= 3)
                        else (sum(price * w) / nullif(sum(w), 0))::float8 end)::numeric, 2) e,
           count(*) c, max(sold_at) ls, (array_agg(price order by sold_at desc))[1] lp
    from used group by 1,2,3,4,5
  ), av as (
    select card_id, pr, ed, gr, gd, round(avg(price)::numeric, 2) a from base group by 1,2,3,4,5
  ), ask as (
    select card_id, coalesce(printing,'') pr, coalesce(edition,'') ed, coalesce(nullif(grader,''),'Raw') gr, coalesce(grade,'') gd,
           min(price) p
    from listings
    where state = 'active' and kind = 'FIXED_PRICE' and price > 0 and coalesce(confidence,0) >= 0.8
      and (ends_at is null or ends_at > now()) and card_id is not null
      and (coalesce(nullif(grader,''),'Raw') <> 'Raw' or condition = 'NM')
      and title !~* '(french|fran[cç]ais|japanese|japan|german|deutsch|italian|spanish|espa[nñ]ol|korean|chinese)'
    group by 1,2,3,4,5
  )
  insert into price_estimates (card_id, printing, edition, grader, grade, estimate, sales_count, last_sold_at, last_price,
                               avg_price, sales_estimate, listing_cap)
  select est.card_id, est.pr, est.ed, est.gr, est.gd,
         least(est.e, coalesce(ask.p, est.e)), est.c, est.ls, est.lp,
         av.a, est.e, case when ask.p < est.e then ask.p end
  from (select x.card_id, x.pr, x.ed, x.gr, x.gd, coalesce(round(q.e, 2), x.e) e, x.c, x.ls, x.lp   -- main Raw price = NM price when there is one (David, Dec 31 2026)
        from est x left join raw_nm_prices(half_life_days) q on x.gr = 'Raw' and q.card_id = x.card_id and q.pr = x.pr and q.ed = x.ed) est
  left join av using (card_id, pr, ed, gr, gd)
  left join ask using (card_id, pr, ed, gr, gd);
  get diagnostics n = row_count;
  return n;
end $function$
;

CREATE OR REPLACE FUNCTION public.refresh_price_estimates_cond(half_life_days numeric DEFAULT 30)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
-- David, Dec 31 2026: NM comes from raw_nm_prices(). When a version has an NM price, the other conditions are a percent of it.
-- A worse condition is never divided up. No NM sale: each condition keeps the price from its own sales.
declare n int;
begin
  delete from price_estimates_cond where true;
  with pct(condition, f) as (
    values ('NM', 1.0), ('LP', 0.60), ('MP', 0.38), ('HP', 0.24), ('DMG', 0.18)   -- David's, Dec 31 2026
  ), base as (
    select s.*, coalesce(printing,'') pr, coalesce(edition,'') ed,
           row_number() over (partition by card_id, coalesce(printing,''), coalesce(edition,''), condition order by sold_at desc, id desc) rn,
           count(*) filter (where sold_at > now() - interval '365 days')
             over (partition by card_id, coalesce(printing,''), coalesce(edition,''), condition) recent
    from sales_for_prices s
    where coalesce(grader,'Raw') = 'Raw'
      and coalesce(printing,'') <> '?' and coalesce(edition,'') <> '?'
      and condition in ('NM','LP','MP','HP','DMG')
  ), used as (
    select *, power(0.5, extract(epoch from (now() - sold_at)) / 86400.0 / half_life_days) w
    from base where (recent > 0 and sold_at > now() - interval '365 days') or (recent = 0 and rn <= 3)
  ), own as (
    select card_id, pr, ed, condition,
           (case when max(recent) >= 3 then percentile_cont(0.5) within group (order by price::float8) filter (where rn <= 3)
                 else (sum(price * w) / nullif(sum(w), 0))::float8 end)::numeric e,
           count(*) c, max(sold_at) ls, (array_agg(price order by sold_at desc))[1] lp
    from used group by 1,2,3,4
  )
  insert into price_estimates_cond (card_id, printing, edition, condition, estimate, sales_count, last_sold_at, last_price)
  select o.card_id, o.pr, o.ed, o.condition, round(coalesce(nm.e * p.f, o.e), 2), o.c, o.ls, o.lp
  from own o join pct p using (condition)
  left join raw_nm_prices(half_life_days) nm on nm.card_id = o.card_id and nm.pr = o.pr and nm.ed = o.ed;
  get diagnostics n = row_count;
  return n;
end $function$
;

revoke all on function public.raw_nm_prices(numeric) from public, anon, authenticated;
