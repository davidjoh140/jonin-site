-- 085 Accepted Best Offer prices, filled in automatically (David, Dec 4 2026).
-- Applied to Supabase on 2026-12-04 (migrations 085_offer_price_checks + 085b fix).
-- Best Offer sales are saved at the asking price (price_basis 'listed') because eBay hides the accepted amount.
-- Two free ways now fill in the real amount; nothing else changes (auto_approve_sales still decides approval):
--   1. Card Ladder: if cardladder_raw has the same eBay item as a 'Best Offer' sale, its price is correct (David)
--      and is used with no other check. fill_offer_prices_from_cardladder() runs every 15 minutes.
--   2. 130point, for the rest: a Tampermonkey script in David's own Chrome (tools/jonin-130point.user.js) searches
--      130point while he has it open. 130point blocks servers (Cloudflare), not his browser. It reads the queue with
--      offer_check_queue() and saves each result with offer_check_report(). Both need the key in app_secrets
--      ('offer_check_key'), so the public site key alone can't use them.
-- The asking price is kept in sale_price_checks.asking, so nothing is lost.

-- eBay item number from a sale's external_id ('ebay:v1|123|0', 'ebay:123') or URL.
create or replace function public.sale_item_id(p_external_id text, p_url text)
returns text language sql immutable as $$
  select coalesce(substring(coalesce(p_external_id, '') from '(\d{9,13})'),
                  substring(coalesce(p_url, '') from '/itm/(?:[^/?]*/)?(\d{9,13})'))
$$;

-- 1. Card Ladder fill-in.
create or replace function public.fill_offer_prices_from_cardladder()
returns integer language plpgsql security definer set search_path to 'public' as $$
#variable_conflict use_column
declare n int;
begin
  with m as (
    select s.id, s.price asking, c.price cl_price, c.item_id
    from sales s
    join cardladder_raw c on c.item_id = public.sale_item_id(s.external_id, s.url)
    where s.sale_type = 'best_offer' and s.price_basis = 'listed'
      and c.sale_type = 'Best Offer' and c.price > 0
  ), chk as (
    insert into sale_price_checks (sale_id, item_id, asking, found, result, snippet, tries, checked_at)
    select id, item_id, asking, cl_price, 'cardladder', null, 1, now() from m
    on conflict (sale_id) do update set found = excluded.found, result = 'cardladder', checked_at = now(),
      asking = coalesce(sale_price_checks.asking, excluded.asking)
  )
  update sales s set price = m.cl_price, price_basis = 'offer_accepted'
  from m where s.id = m.id;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.fill_offer_prices_from_cardladder() from public, anon, authenticated;

-- 2a. What the 130point script should look up next.
--     PLACEHOLDERS: 130point keeps ~90 days; up to 7 tries, at most one per 20 hours (130point often shows a
--     Best Offer as "Fixed Price" for a few days before the accepted amount appears); 60 per batch.
create or replace function public.offer_check_queue(p_key text)
returns table (sale_id bigint, item_id text, query text, query2 text, sold_at timestamptz)
language plpgsql security definer set search_path to 'public' as $$
begin
  if p_key is null or p_key <> (select value from app_secrets where name = 'offer_check_key') then
    raise exception 'bad key' using errcode = '42501';
  end if;
  return query
  select s.id, public.sale_item_id(s.external_id, s.url),
         trim(regexp_replace(coalesce(s.title, ''), '\s*(\.\.\.|…)\s*$', '')),
         trim('Naruto ' || coalesce(split_part(s.card_id, ':', 2), '')),
         s.sold_at
  from sales s
  left join sale_price_checks k on k.sale_id = s.id
  where s.sale_type = 'best_offer' and s.price_basis = 'listed'
    and s.status in ('pending', 'approved')
    and s.sold_at > now() - interval '90 days'
    and public.sale_item_id(s.external_id, s.url) is not null
    and not exists (select 1 from cardladder_raw c
                    where c.item_id = public.sale_item_id(s.external_id, s.url) and c.sale_type = 'Best Offer')
    and (k.sale_id is null or (k.tries < 7 and k.checked_at < now() - interval '20 hours'))
  order by s.sold_at desc
  limit 60;
end $$;
revoke all on function public.offer_check_queue(text) from public;
grant execute on function public.offer_check_queue(text) to anon, authenticated;

-- 2b. Save one 130point result. 'found' replaces the asking price with the accepted amount.
--     Results: found | not_yet (130point still shows the asking price) | not_found | other | blocked | error
--     Safety (PLACEHOLDER): an accepted offer above the asking price is not used (saved as 'other').
create or replace function public.offer_check_report(p_key text, p_sale_id bigint, p_result text,
                                                     p_price numeric, p_snippet text)
returns text language plpgsql security definer set search_path to 'public' as $$
#variable_conflict use_column
declare v_asking numeric; v_item text; v_result text := p_result;
begin
  if p_key is null or p_key <> (select value from app_secrets where name = 'offer_check_key') then
    raise exception 'bad key' using errcode = '42501';
  end if;
  if v_result not in ('found', 'not_yet', 'not_found', 'other', 'blocked', 'error') then
    raise exception 'bad result';
  end if;
  select price, public.sale_item_id(external_id, url) into v_asking, v_item
  from sales where id = p_sale_id and sale_type = 'best_offer' and price_basis = 'listed';
  if v_item is null then return 'skipped'; end if;
  if v_result = 'found' and (p_price is null or p_price <= 0 or p_price > v_asking) then v_result := 'other'; end if;

  insert into sale_price_checks (sale_id, item_id, asking, found, result, snippet, tries, checked_at)
  values (p_sale_id, v_item, v_asking, case when v_result = 'found' then p_price end, v_result,
          left(p_snippet, 600), case when v_result = 'blocked' then 0 else 1 end, now())
  on conflict (sale_id) do update set
    found = excluded.found, result = excluded.result, snippet = excluded.snippet, checked_at = now(),
    tries = sale_price_checks.tries + case when excluded.result = 'blocked' then 0 else 1 end;

  if v_result = 'found' then
    update sales set price = p_price, price_basis = 'offer_accepted' where id = p_sale_id;
  end if;
  return v_result;
end $$;
revoke all on function public.offer_check_report(text, bigint, text, numeric, text) from public;
grant execute on function public.offer_check_report(text, bigint, text, numeric, text) to anon, authenticated;

-- The key was made once, live, and is not in this public repo: app_secrets name = 'offer_check_key'.

-- Card Ladder fill-in every 15 minutes, a minute before auto_approve_sales (:01/:16/:31/:46).
select cron.schedule('offer-prices-cardladder', '0,15,30,45 * * * *',
  $$select public.run_logged('offer_prices_cardladder', 'select public.fill_offer_prices_from_cardladder()::text')$$);

-- 085c (Dec 4 2026, applied live): 130point allows logged-out browsers a limited number of searches a day
-- ("Daily search limit reached"). offer_check_report now records 'blocked' / 'error' without using up a try and
-- leaves the sale due right away (checked_at set a day back), so a hit limit never costs a sale its retries.
-- The 36 'error' rows from the first run (all the search limit) were deleted so they are queued again.
