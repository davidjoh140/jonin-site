-- 160: slab estimates = market-adjusted weighted average (David, Dec 31 2026). Applied live as migration
-- slab_estimates_market_adjusted. Raw cards, and slabs with under 3 sales in 90 days, keep the db/156 rules.
-- Slab with 3+ sales in 90 days: the last sale counts at full price; each older sale is moved to the last sale's date by
-- the slab market's drift (same-version resales, last 30 days), then averaged (on logs) with weights 1/2, 1/4, 1/8...
-- Backtest on 198 slab sales, last 90 days: typical miss 24% (was 30%), lean +11% (was +16%).
-- The four settings marked PLACEHOLDER are David's to tune; lower the last sale's share as the market settles.
-- Prices before the change: harness.estimates_before_market_adj_20261231. Undo: re-run the db/156 rule, then refresh.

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
  from est
  left join av using (card_id, pr, ed, gr, gd)
  left join ask using (card_id, pr, ed, gr, gd);
  get diagnostics n = row_count;
  return n;
end $function$;

select public.refresh_price_estimates();
