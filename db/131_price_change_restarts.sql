-- Changing a slab listing's price restarts its 30 days (David, Dec 17 2026).
-- Works for both places a price can change: Jonin Hub (Featured slabs -> Edit / Edit price)
-- and a member's own listing (My collection -> Slabs -> Manage -> Save, via my_listing_action).
-- Only live listings that are still up (active, not sold) restart; pending ones get their 30 days when approved.
-- The old price is kept in prev_price (not shown anywhere yet; could power a "Price dropped" tag later).

alter table public.featured_slabs add column if not exists prev_price numeric;
alter table public.featured_slabs add column if not exists price_changed_at timestamptz;

create or replace function public.featured_slabs_price_restart()
returns trigger language plpgsql as $$
begin
  if new.price is distinct from old.price then
    new.prev_price := old.price;
    new.price_changed_at := now();
    if new.status = 'live' and new.active and not new.sold then
      new.expires_at := now() + interval '30 days';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists featured_slabs_price_restart on public.featured_slabs;
create trigger featured_slabs_price_restart before update of price on public.featured_slabs
  for each row execute function public.featured_slabs_price_restart();
