-- Vendor lot links (David OK 2026-12-07).
-- A private link per (lead, vendor): jonin.cards/lot/?t=<token> shows the chosen seller photos, David's note
-- and the rough value. Never any seller contact info. The vendor answers with an offer, a pass or "need more photos".
-- The Hub (Leads) creates rows and picks up answers. Only the lot-view Edge Function (service key) reads it;
-- anon/authenticated have no access (RLS on, no policies).
create table if not exists public.lot_shares (
  id            bigserial primary key,
  token         text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  sell_lead_id  bigint references public.sell_leads(id) on delete set null,
  hub_lead_id   text not null,
  vendor_id     text,                 -- Hub contacts doc id
  vendor_name   text,
  title         text,                 -- short headline David writes, e.g. "Diamond holo lot + PSA 9 Sasuke"
  note          text,
  value_range   text,
  photo_ns      int[] not null default '{}',
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null default now() + interval '14 days',  -- PLACEHOLDER link life, David to set
  revoked_at    timestamptz,
  first_viewed_at timestamptz,
  view_count    int not null default 0,
  response      text check (response in ('offer','pass','more_photos')),
  offer_amount  numeric(12,2),
  response_note text,
  responded_at  timestamptz,
  response_count int not null default 0,
  synced_at     timestamptz           -- when the Hub last copied the answer into the lead
);
create index if not exists lot_shares_hub_lead on public.lot_shares(hub_lead_id);
alter table public.lot_shares enable row level security;
revoke all on public.lot_shares from anon, authenticated;
