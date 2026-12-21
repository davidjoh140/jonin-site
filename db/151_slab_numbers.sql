-- Graded listings whose title has no card number (David, Dec 21 2026): what pipeline/slab_numbers.py found out, so each
-- listing is looked up once. Private: only the collector (service key) reads or writes it.
create table if not exists public.slab_numbers (
  external_id text primary key,
  title text,
  status text not null check (status in ('found', 'psa', 'retry', 'unknown')),  -- psa = waiting for a PSA lookup
  extra text,          -- number, set, edition and foil added to the title for matching
  source text,         -- 'eBay item details' or 'PSA label'
  cert text,
  card_id text,
  tries integer not null default 0,
  checked_at timestamptz not null default now()
);
alter table public.slab_numbers enable row level security;
revoke all on public.slab_numbers from anon, authenticated;
grant select, insert, update, delete on public.slab_numbers to service_role;
