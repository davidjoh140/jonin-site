-- Applied to Supabase on 2026-12-06 (migration recent_sales_strip). Kept here as the record.
-- recent_sales_strip(): the newest verified sales for the homepage "Just sold" strip (David, Dec 6 2026: the strip
-- leads with real sales; slabs for sale follow, quieter and labelled as asking prices).
-- Same source and same public detail as recent_card_sales() (card pages already show exact recent sales to everyone).
-- PLACEHOLDER (David to confirm): last 14 days, $50 and up, newest 24.
create or replace function public.recent_sales_strip(p_limit integer default 24, p_min numeric default 50, p_days integer default 14)
returns table(card_id text, name text, number text, printing text, edition text, grader text, grade text,
              price numeric, sold_at timestamptz, img text)
language sql stable security definer set search_path to 'public'
as $$
  select s.card_id, c.name, c.number, coalesce(s.printing,''), coalesce(s.edition,''), coalesce(s.grader,'Raw'),
         coalesce(s.grade,''), s.price, s.sold_at, i.url
  from sales_for_prices s
  join cards c on c.id = s.card_id
  left join site_card_images i on i.card_id = s.card_id
  where s.sold_at > now() - make_interval(days => least(greatest(coalesce(p_days, 14), 1), 60))
    and s.price >= coalesce(p_min, 50)
  order by s.sold_at desc
  limit least(greatest(coalesce(p_limit, 24), 1), 60);
$$;
revoke all on function public.recent_sales_strip(integer, numeric, integer) from public;
grant execute on function public.recent_sales_strip(integer, numeric, integer) to anon, authenticated;
