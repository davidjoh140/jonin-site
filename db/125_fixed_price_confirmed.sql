-- 125 (Dec 16 2026, applied live): David's rule: when 130point shows a Best Offer sale as "Fixed Price" at the
-- same price we have, that price is confirmed and goes into price data on its own, as long as the card check in
-- auto_approve_sales() passes (no change there).
--
-- Placeholder (to revisit with David): only once the sale is at least 7 days old, so a late "Best Offer accepted"
-- update on 130point still has time to show up. So far none of ~100 rechecked "Fixed Price" sales ever changed.
-- Only the checked sale itself, not other copies of a multi-copy listing (each copy can sell differently).

create or replace function public.confirm_fixed_price_offers()
returns integer language plpgsql security definer set search_path to 'public' as $$
declare n int;
begin
  with c as (
    select s.id
    from sales s
    join sale_price_checks pc on pc.sale_id = s.id
    where s.sale_type = 'best_offer' and s.price_basis = 'listed' and s.price > 0
      and s.status in ('pending', 'approved')
      and pc.result = 'not_yet'
      and pc.checked_at >= s.sold_at + interval '7 days'
      and pc.snippet ~ 'Fixed Price'
      and replace(substring(pc.snippet from '\$([0-9,]+\.[0-9]{2}) USD Fixed Price'), ',', '')::numeric = s.price
  )
  update sales s set price_basis = 'final',
         review_note = trim(coalesce(s.review_note || ' · ', '') || '130point fixed price confirmed')
  from c where s.id = c.id;
  get diagnostics n = row_count;
  update sale_price_checks pc set result = 'fixed_price'
  from sales s where s.id = pc.sale_id and pc.result = 'not_yet' and s.price_basis = 'final';
  if n > 0 then perform refresh_price_ranges(); end if;
  return n;
end $$;
revoke all on function public.confirm_fixed_price_offers() from public, anon, authenticated;

-- Runs right before auto_approve_sales (:01/:16/:31/:46), which does the card check and refreshes prices.
select cron.schedule('offer-prices-fixed', '0,15,30,45 * * * *',
  $$select public.run_logged('offer_prices_fixed', 'select public.confirm_fixed_price_offers()::text')$$);
