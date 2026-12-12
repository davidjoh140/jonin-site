-- Applied to Supabase on 2026-12-12 (migration title_reveal). Kept here as the record.
-- Title reveal (David, 2026-12-12): when an admin gives a member a title (e.g. "Diamond King"), the member gets a sealed
--   scroll to open on their next visit to jonin.cards. Opening it is remembered per account (works across devices).
--   Members who already had a title before this (Adsil_cs) get to open it too. #1 Shinobi does not get a scroll.

-- The title the member has opened. When profiles.title differs from this, the scroll shows.
alter table public.profiles add column if not exists title_seen text;

-- Called by acct.js when the member breaks the seal.
create or replace function public.open_title()
returns text language sql security definer set search_path = public as $$
  update public.profiles set title_seen = title where id = auth.uid() returning title
$$;
revoke all on function public.open_title() from public, anon;
grant execute on function public.open_title() to authenticated;
