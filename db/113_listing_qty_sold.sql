-- Multi-copy listings (David 2026-12-08): how many copies of a listing we've already recorded as sales,
-- so copies sold while the listing stays up (or before it sells out) are each counted once.
alter table public.listings add column if not exists qty_sold integer not null default 0;
