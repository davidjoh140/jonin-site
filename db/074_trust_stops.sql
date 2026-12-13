-- 074_trust_stops.sql — Week 1 "trust stops" from the 2026-12-01 comprehensive analysis (David approved Dec 1).
-- NOT applied to prod yet: jonin-test first, prod only after David reviews the PR.
--
-- 1. One definition of "cards with a recorded sale": price_stats() = sales that count as a sale price (A02,
--    sales_for_prices) with a known printing and edition. Same cards as price_ranges / cards.json "pb" (the price
--    guide), so the homepage LIVE box, the price guide and the lists can't drift apart (Decision 2, David Dec 1).
-- 2. cards_tracked() "sales verified" reads price_stats(), so the 57 listed-basis (asking price) sales stop counting.
-- 3. Estimates come from sales only (Decision 3, David Dec 1): a cheaper live asking price no longer lowers the
--    estimate. listing_cap keeps the cheaper ask as context ("listed lower right now"), never as the value.
-- 4. listings get shipping and seller columns (collect_sales.py fills them as listings are seen again), and
--    card_listings() returns them plus confidence and total cost for the card page buy sequence.

begin;

-- ------------------------------------------------------------------ 1. one count definition
create or replace function public.price_stats()
returns json language sql stable security definer set search_path to 'public' as $$
  select json_build_object('sales', count(*), 'cards', count(distinct card_id))
  from public.sales_for_prices
  where coalesce(printing, '') <> '?' and coalesce(edition, '') <> '?'
$$;
comment on function public.price_stats() is
  'Canonical "cards with a recorded sale" (David, 2026-12-01): counted sales (A02, A04) of a known version. Same rule as export_cards.price_stats() and cards.json "stats".';
revoke all on function public.price_stats() from public;
grant execute on function public.price_stats() to anon, authenticated;

-- ------------------------------------------------------------------ 2. homepage LIVE box uses it
create or replace function public.cards_tracked() returns json
language sql stable security definer set search_path = public, auth as $$
  select json_build_object(
    'cards', coalesce((select sum(qty) from public.collection_items where qty > 0), 0)
             + (select count(*) from public.collection_slabs where not counted),
    'collectors', (select count(*) from auth.users),
    'sales', (public.price_stats() ->> 'sales')::int,
    'sale_cards', (public.price_stats() ->> 'cards')::int)
$$;
revoke all on function public.cards_tracked() from public;
grant execute on function public.cards_tracked() to anon, authenticated;

-- ------------------------------------------------------------------ 3. estimates from sales only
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
         est.e, est.c, est.ls, est.lp,                       -- Decision 3 (Dec 1): the estimate is the sales estimate
         av.a, est.e, case when ask.p < est.e then ask.p end -- cheaper live ask: context only
  from est
  left join av using (card_id, pr, ed, gr, gd)
  left join ask using (card_id, pr, ed, gr, gd);
  get diagnostics n = row_count;
  return n;
end $function$;
comment on column public.price_estimates.listing_cap is
  'Cheapest live NM / graded Buy It Now ask when it is below the sales estimate. Shown as "listed lower right now"; never lowers estimate (David, 2026-12-01).';

-- ------------------------------------------------------------------ 4. listing shipping + seller, card_listings()
alter table public.listings
  add column if not exists shipping numeric,          -- cheapest shipping to the US; null = eBay didn't say
  add column if not exists ship_type text,            -- eBay shippingCostType: FIXED / CALCULATED / ...
  add column if not exists seller_pct numeric,        -- seller positive feedback %, e.g. 99.8
  add column if not exists seller_score integer;      -- seller feedback score (count)

drop function if exists public.card_listings(text);
create function public.card_listings(p_card_id text)
 returns table(title text, price numeric, kind text, ends_at timestamptz, best_offer boolean, bids integer,
               printing text, edition text, grader text, grade text, item_id text, image_url text, condition text,
               first_seen_at timestamptz, confidence numeric, shipping numeric, total numeric,
               seller_pct numeric, seller_score integer)
 language sql stable security definer set search_path to 'public'
as $function$
  select l.title, l.price, l.kind, l.ends_at, coalesce(l.best_offer,false), coalesce(l.bids,0),
         coalesce(l.printing,''), coalesce(l.edition,''), coalesce(nullif(l.grader,''),'Raw'), coalesce(l.grade,''),
         substring(l.url from '/itm/(?:[^/?]*/)?(\d{9,13})'),
         case when l.image_url ~ '^https://i\.ebayimg\.com/' then l.image_url end,
         case when l.condition in ('NM','LP','MP','HP','DMG') then l.condition else '' end,
         l.first_seen_at,
         round(coalesce(l.confidence, 0), 2),
         l.shipping,
         case when l.shipping is not null then l.price + l.shipping end,   -- null total = shipping unknown
         l.seller_pct, l.seller_score
  from listings l
  where l.card_id = p_card_id and l.state = 'active' and l.price > 0
    and (l.ends_at is null or l.ends_at > now())
    and (l.kind = 'AUCTION' or l.seen_at > now() - interval '7 days')   -- 120 (Dec 13): LISTING_HIDE_AFTER PLACEHOLDER
    and l.url ~ '^https://(www\.)?ebay\.com/itm/'
  order by coalesce(l.price + l.shipping, l.price) asc
  limit 50;
$function$;
revoke all on function public.card_listings(text) from public;
grant execute on function public.card_listings(text) to anon, authenticated;

select public.refresh_price_estimates();

commit;
