-- 049_trust_prices.sql — plan v2 Phase 2 "Trust the prices" (A02, A04), written 2026-11-29.
-- NOT APPLIED. David applies it after approving the PR (Supabase SQL editor, or Claude via apply_migration).
--
-- Changes no sale row: nothing is deleted, reclassified or re-statused. It only changes which approved sales
-- the price functions read, then rebuilds the derived tables (price_ranges, price_estimates, price_estimates_cond).
--
-- A02 (PLACEHOLDER, plan v2 decision 4): a sale price counts when it is a final sale, an accepted offer with a
--   known amount, or a sale David entered by hand. Asking prices ('listed': Best Offer sales whose accepted
--   amount we don't know), 'unconfirmed' and 'last_seen_bid' stay out. Same list as settings.SALE_PRICE_BASES.
-- A04: one eBay item counts once in the price math, even if two paths recorded it (oldest row wins).

begin;

-- ------------------------------------------------------------------ A02: what counts as a sale price
create or replace function public.sale_price_counts(p_basis text)
returns boolean language sql immutable set search_path to 'public' as $$
  select coalesce(p_basis, '') = any (array['final', 'offer_accepted', 'sold'])   -- PLACEHOLDER (A02)
$$;
comment on function public.sale_price_counts(text) is
  'A02 placeholder (2026-11-29): which sales.price_basis values count in estimates, ranges and price lists. Keep in step with pipeline/settings.py SALE_PRICE_BASES.';

-- ------------------------------------------------------------------ A04: one key per eBay sale
create or replace function public.sale_key(p_external_id text)
returns text language sql immutable set search_path to 'public' as $$
  -- 'ebay:v1|123|0', 'ebay:v1|123', 'ebay:123' -> 'ebay:123'; a variation keeps its id ('ebay:123|456').
  -- Same rule as prices.sale_key() in pipeline/prices.py.
  select case
    when p_external_id is null or p_external_id = '' then null
    when p_external_id not like 'ebay:%' then p_external_id
    else (with p as (select regexp_split_to_array(regexp_replace(substr(p_external_id, 6), '^v1\|', ''), '\|') a)
          select 'ebay:' || coalesce(a[1], '') ||
                 case when coalesce(a[2], '') in ('', '0') then '' else '|' || a[2] end from p)
  end
$$;

-- The sales the price math may use. Server-only: not readable with the publishable key.
create or replace view public.sales_for_prices with (security_invoker = true) as
select *
from (
  select s.*, row_number() over (partition by coalesce(public.sale_key(s.external_id), 'id:' || s.id) order by s.id) dup_rank
  from public.sales s
  where s.status = 'approved' and s.card_id is not null and s.price > 0
    and public.sale_price_counts(s.price_basis)
) x
where dup_rank = 1;
revoke all on public.sales_for_prices from public, anon, authenticated;
comment on view public.sales_for_prices is
  'Approved sales that count as a sale price (A02 placeholder), each eBay item once (A04). Read by the refresh_price_* functions.';

-- ------------------------------------------------------------------ price functions read the view
create or replace function public.refresh_price_ranges()
 returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare n int;
begin
  delete from price_ranges where true;
  with ranked as (
    select s.*, row_number() over (partition by card_id, printing, edition, grader, coalesce(grade,'')
                                   order by sold_at desc) rn,
           count(*) filter (where sold_at > now() - interval '180 days')
             over (partition by card_id, printing, edition, grader, coalesce(grade,'')) recent
    from sales_for_prices s
    where coalesce(printing,'') <> '?' and coalesce(edition,'') <> '?'
  ), used as (
    select * from ranked where (recent > 0 and sold_at > now() - interval '180 days') or (recent = 0 and rn <= 3)
  )
  insert into price_ranges (card_id, printing, edition, grader, grade, low, high, sales_count, last_sold_at)
  select card_id, coalesce(printing,''), coalesce(edition,''), coalesce(grader,'Raw'), coalesce(grade,''),
         round((case when count(*) >= 4 then percentile_cont(0.25) within group (order by price::float8) else min(price)::float8 end)::numeric, 2),
         round((case when count(*) >= 4 then percentile_cont(0.75) within group (order by price::float8) else max(price)::float8 end)::numeric, 2),
         count(*), max(sold_at)
  from used group by 1,2,3,4,5;
  get diagnostics n = row_count;
  perform public.refresh_price_estimates();
  perform public.refresh_price_estimates_cond();   -- Raw estimates split by condition (collection pricing)
  return n;
end $function$;

create or replace function public.refresh_price_estimates(half_life_days numeric default 30)
 returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare n int;
begin
  delete from price_estimates where true;
  with base as (
    select s.*, coalesce(printing,'') pr, coalesce(edition,'') ed, coalesce(grader,'Raw') gr, coalesce(grade,'') gd,
           row_number() over (partition by card_id, coalesce(printing,''), coalesce(edition,''), coalesce(grader,'Raw'), coalesce(grade,'') order by sold_at desc) rn,
           count(*) filter (where sold_at > now() - interval '365 days')
             over (partition by card_id, coalesce(printing,''), coalesce(edition,''), coalesce(grader,'Raw'), coalesce(grade,'')) recent
    from sales_for_prices s
    where coalesce(printing,'') <> '?' and coalesce(edition,'') <> '?'
  ), used as (
    select *, power(0.5, extract(epoch from (now() - sold_at)) / 86400.0 / half_life_days) w
    from base where (recent > 0 and sold_at > now() - interval '365 days') or (recent = 0 and rn <= 3)
  ), est as (
    select card_id, pr, ed, gr, gd,
           round((sum(price * w) / nullif(sum(w), 0))::numeric, 2) e,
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

create or replace function public.refresh_price_estimates_cond(half_life_days numeric default 30)
 returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare n int;
begin
  delete from price_estimates_cond where true;
  with base as (
    select s.*, coalesce(printing,'') pr, coalesce(edition,'') ed,
           row_number() over (partition by card_id, coalesce(printing,''), coalesce(edition,''), condition order by sold_at desc) rn,
           count(*) filter (where sold_at > now() - interval '365 days')
             over (partition by card_id, coalesce(printing,''), coalesce(edition,''), condition) recent
    from sales_for_prices s
    where coalesce(grader,'Raw') = 'Raw'
      and coalesce(printing,'') <> '?' and coalesce(edition,'') <> '?'
      and condition in ('NM','LP','MP','HP','DMG')
  ), used as (
    select *, power(0.5, extract(epoch from (now() - sold_at)) / 86400.0 / half_life_days) w
    from base where (recent > 0 and sold_at > now() - interval '365 days') or (recent = 0 and rn <= 3)
  )
  insert into price_estimates_cond (card_id, printing, edition, condition, estimate, sales_count, last_sold_at, last_price)
  select card_id, pr, ed, condition, round((sum(price * w) / nullif(sum(w), 0))::numeric, 2),
         count(*), max(sold_at), (array_agg(price order by sold_at desc))[1]
  from used group by 1,2,3,4;
  get diagnostics n = row_count;
  return n;
end $function$;

-- ------------------------------------------------------------------ price lists on the site use the same sales
-- (approved, counted price, each eBay item once). Same columns, limits and member check as before.
create or replace function public.recent_card_sales(p_card_id text)
 returns table(printing text, edition text, grader text, grade text, price numeric, sold_at timestamp with time zone, sale_type text, url text)
 language sql stable security definer set search_path to 'public'
as $function$
  select coalesce(s.printing,''), coalesce(s.edition,''), coalesce(s.grader,'Raw'), coalesce(s.grade,''),
         s.price, s.sold_at, s.sale_type, case when s.url ~ '^https://' then s.url end
  from sales_for_prices s
  where s.card_id = p_card_id
  order by s.sold_at desc
  limit case when auth.uid() is null then 5 else 10 end;
$function$;

create or replace function public.member_card_sales(p_card_id text)
 returns table(printing text, edition text, grader text, grade text, price numeric, sold_at timestamp with time zone, sale_type text, url text)
 language sql stable security definer set search_path to 'public'
as $function$
  select coalesce(s.printing,''), coalesce(s.edition,''), coalesce(s.grader,'Raw'), coalesce(s.grade,''),
         s.price, s.sold_at, s.sale_type, case when s.url ~ '^https://' then s.url end
  from sales_for_prices s
  where s.card_id = p_card_id
    and exists (select 1 from memberships m where m.user_id = auth.uid() and m.active and (m.until is null or m.until > now()))
  order by s.sold_at desc
  limit 200;
$function$;

create or replace function public.member_card_comps(p_card_id text)
 returns table(printing text, edition text, grader text, grade text, price numeric, sold_at timestamp with time zone, sale_type text, url text, condition text)
 language sql stable security definer set search_path to 'public'
as $function$
  select coalesce(s.printing,''), coalesce(s.edition,''), coalesce(s.grader,'Raw'), coalesce(s.grade,''),
         s.price, s.sold_at, s.sale_type, case when s.url ~ '^https://' then s.url end,
         case when coalesce(s.grader,'Raw') = 'Raw' and s.condition in ('NM','LP','MP','HP','DMG') then s.condition end
  from sales_for_prices s
  where s.card_id = p_card_id
    and exists (select 1 from memberships m where m.user_id = auth.uid() and m.active and (m.until is null or m.until > now()))
  order by s.sold_at desc
  limit 200;
$function$;

-- rebuild the derived price tables with the new rules (sales rows are untouched)
select public.refresh_price_ranges();

commit;
