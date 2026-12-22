-- 155: one call for the card page's sales section (card page redesign, David Dec 22 2026).
-- Adds what the old sales calls leave out: raw condition, photo and bids. Same access as before: signed-out visitors
-- get the newest 5 sales and the total count; members (has_club) get every sale (newest 400) plus the estimates.
-- Dates are Eastern days, like the rest of the site. Private sales carry no photo and no link. Read-only and additive: recent_card_sales / member_card_sales stay as they are.
create or replace function public.card_page_sales(p_card_id text)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  with me as (select public.has_club(auth.uid()) as ok),
  s as (
    select x.* from sales_for_prices x where x.card_id = p_card_id
  ),
  pick as (
    select * from s order by sold_at desc, id desc limit (select case when ok then 400 else 5 end from me)
  )
  select jsonb_build_object(
    'member', (select ok from me),
    'total', (select count(*) from s),
    'since', (select (min(sold_at) at time zone 'America/New_York')::date from s),
    'sales', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'price', price, 'sold', (sold_at at time zone 'America/New_York')::date, 'type', lower(coalesce(sale_type, '')), 'bids', bids,
        'printing', coalesce(printing, ''), 'edition', coalesce(edition, ''),
        'grader', coalesce(nullif(grader, ''), 'Raw'), 'grade', coalesce(grade, ''),
        'cond', case when coalesce(nullif(grader, ''), 'Raw') = 'Raw' and condition in ('NM','LP','MP','HP','DMG') then condition end,
        'url', case when lower(coalesce(sale_type, '')) <> 'private' and url ~ '^https://' then url end,
        'img', case when lower(coalesce(sale_type, '')) <> 'private' and image_url ~ '^https://' then image_url end
      ) order by sold_at desc, id desc) from pick), '[]'::jsonb),
    'est', case when (select ok from me) then coalesce((select jsonb_agg(jsonb_build_object(
        'printing', coalesce(printing, ''), 'edition', coalesce(edition, ''), 'grader', coalesce(nullif(grader, ''), 'Raw'),
        'grade', coalesce(grade, ''), 'v', estimate, 'n', sales_count)) from price_estimates where card_id = p_card_id), '[]'::jsonb) end,
    'cond', case when (select ok from me) then coalesce((select jsonb_agg(jsonb_build_object(
        'printing', coalesce(printing, ''), 'edition', coalesce(edition, ''), 'cond', condition,
        'v', estimate, 'n', sales_count)) from price_estimates_cond where card_id = p_card_id), '[]'::jsonb) end
  );
$$;
revoke all on function public.card_page_sales(text) from public;
grant execute on function public.card_page_sales(text) to anon, authenticated, service_role;
