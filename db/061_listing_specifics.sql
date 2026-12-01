-- A05 exact identity (plan v2, David OK 2026-12-01): fill a live listing's unknown edition or foil from what the
-- seller put in eBay's item details ("Edition: 1st Edition", "Finish: ...") or, for PSA slabs, from the PSA cert.
-- collect_sales.py writes spec_edition / spec_printing; the title still wins when it says the edition or foil itself.
-- The hourly sweep re-saves every listing with the title's reading ("?" when the title doesn't say), so the trigger
-- puts the item-details answer back each time instead of letting it be wiped.
alter table public.listings add column if not exists spec_edition text;
alter table public.listings add column if not exists spec_printing text;
alter table public.listings add column if not exists spec_cert text;
alter table public.listings add column if not exists specs_checked_at timestamptz;
alter table public.listings add column if not exists psa_checked_at timestamptz;

create or replace function public.listings_keep_specs() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if coalesce(new.edition, '') = '?' and coalesce(new.spec_edition, '') not in ('', '?') then
    new.edition := new.spec_edition;
  end if;
  if coalesce(new.printing, '') = '?' and coalesce(new.spec_printing, '') not in ('', '?') then
    new.printing := new.spec_printing;
  end if;
  return new;
end $$;

drop trigger if exists listings_keep_specs on public.listings;
create trigger listings_keep_specs before insert or update on public.listings
  for each row execute function public.listings_keep_specs();

-- The queue collect_sales reads: live listings still missing an edition or foil, not looked at yet.
create index if not exists listings_specs_todo_idx on public.listings (price desc)
  where state = 'active' and specs_checked_at is null and (edition = '?' or printing = '?');
