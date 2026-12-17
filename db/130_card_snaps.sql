-- Raw card Snap scanner (David, Dec 17 2026): one row per snap, for the per-member allowance and for tuning.
-- Written only by the card-identify Edge Function (service role); members can read their own rows. Applied live Dec 17.
create table if not exists public.card_snaps (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now(),
  status text not null,            -- ok | pick | no_match | gemini_error | bad_reply
  models text,                     -- e.g. 'lite' or 'lite+flash'
  ms int,
  read jsonb,                      -- what Gemini read (name, number, edition, foil...)
  card_id text,
  how text,
  candidates text[]
);
create index if not exists card_snaps_user_at on public.card_snaps (user_id, at desc);
alter table public.card_snaps enable row level security;
drop policy if exists "own snaps" on public.card_snaps;
create policy "own snaps" on public.card_snaps for select to authenticated using (user_id = auth.uid());
