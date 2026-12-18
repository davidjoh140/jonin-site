-- 136: confirmed raw-scan photos (David, Dec 18 2026).
-- When a member confirms a scanned card on jonin.cards (taps its version, + List or + Collection), the phone photo is
-- kept with the card and version they chose: a real-photo test set for the scanner (the eBay test set is ~60% stock
-- scans, which show no 1st Edition stamp or foil). Private bucket, service role only. On account deletion the photo
-- stays but is no longer linked to the member (user_id set null); the privacy page says so.
-- Written by card-identify {save}. PLACEHOLDER: daily cap per member (in card-identify).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('scan-photos', 'scan-photos', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

create table if not exists public.scan_photos (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  user_id    uuid references auth.users(id) on delete set null,
  card_id    text not null,          -- what the member confirmed
  printing   text,                   -- confirmed foil type
  edition    text,                   -- confirmed edition ('' when the card has none)
  scanned    text,                   -- what the scanner said (null if it gave a pick list)
  corrected  boolean generated always as (scanned is distinct from card_id) stored,
  how        text,                   -- version | list | collection
  read       jsonb,                  -- Gemini's read of the photo (name, number, edition, foil)
  path       text not null,          -- scan-photos/<path>
  kb         int,
  used       boolean not null default true   -- false = left out of the test set (blurry, not a card, ...)
);
create index if not exists scan_photos_user_at on public.scan_photos(user_id, at);
alter table public.scan_photos enable row level security;
