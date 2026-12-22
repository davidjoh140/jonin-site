-- Listings whose title names the wrong card (seller mistakes, checked by photo). The collector refiles by title on every
-- run, so the fix is kept here and applied on every write. Applied live Dec 22 2026.
create table if not exists public.listing_card_fixes (
  external_id text primary key,
  card_id text not null references public.cards(id) on update cascade on delete cascade,
  printing text not null,
  note text,
  created_at timestamptz not null default now()
);
alter table public.listing_card_fixes enable row level security;
revoke all on public.listing_card_fixes from anon, authenticated;

create or replace function public.listings_card_fix() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare f record;
begin
  select card_id, printing into f from listing_card_fixes where external_id = new.external_id;
  if found then new.card_id := f.card_id; new.printing := f.printing; end if;
  return new;
end $$;
revoke all on function public.listings_card_fix() from public, anon, authenticated;

drop trigger if exists listings_card_fix on public.listings;
create trigger listings_card_fix before insert or update on public.listings for each row execute function public.listings_card_fix();
