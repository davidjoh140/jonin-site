-- Applied to Supabase on 2026-12-01 (migration cards_tracked_sales). Kept here as the record.
-- cards_tracked() now also returns the "sales verified" number for the homepage Live card (David, Dec 1):
--   sales      = approved sales only (pending and rejected not counted)
--   sale_cards = how many different cards those approved sales are on (shown as "on N cards")
-- PLACEHOLDER choices to revisit with David: all-time count (no date window), sealed sales not included
-- (public.sales only), the "on N cards" sub-line.
create or replace function public.cards_tracked() returns json
language sql stable security definer set search_path = public, auth as $$
  select json_build_object(
    'cards', coalesce((select sum(qty) from public.collection_items where qty > 0), 0)
             + (select count(*) from public.collection_slabs where not counted),
    'collectors', (select count(*) from auth.users),
    'sales', (select count(*) from public.sales where status = 'approved'),
    'sale_cards', (select count(distinct card_id) from public.sales where status = 'approved'))
$$;
revoke all on function public.cards_tracked() from public;
grant execute on function public.cards_tracked() to anon, authenticated;
