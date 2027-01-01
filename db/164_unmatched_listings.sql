-- Listings that look like one English Bandai Naruto card but match nothing in the card list (David, Jan 1 2027).
-- They used to be thrown away, so a card or printing we were missing never showed up. Written hourly by
-- pipeline/unmatched.py (service role); read in the Hub / by Claude through the unmatched_cards view.
create table if not exists public.unmatched_listings (
  external_id text primary key,
  title text not null,
  num text,                       -- the card number read from the title ("N-912", "1439"), groups the same card
  reason text,                    -- why nothing matched
  price numeric, url text, image_url text,
  first_seen_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  status text not null default 'new' check (status in ('new','added','ignored'))
);
create index if not exists unmatched_listings_num on public.unmatched_listings (num) where status = 'new';
alter table public.unmatched_listings enable row level security;   -- service role / connector only

create or replace view public.unmatched_cards with (security_invoker = true) as
  select num, count(*) listings, max(price) top_price, min(first_seen_at) first_seen_at, max(seen_at) seen_at,
         (array_agg(title order by price desc nulls last))[1:3] titles, (array_agg(url order by price desc nulls last))[1:3] urls,
         (array_agg(image_url order by price desc nulls last) filter (where image_url is not null))[1:3] images,
         (array_agg(distinct reason)) reasons
  from public.unmatched_listings where status = 'new' group by num;
revoke all on public.unmatched_listings, public.unmatched_cards from anon, authenticated;
