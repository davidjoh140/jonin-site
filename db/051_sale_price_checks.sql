-- 051: 130point check for best-offer sales stored at asking price (plan v2 Phase 2; David 2026-11-29: free GitHub job).
-- One row per sale the job has looked up. The asking price is kept here, so nothing is lost when the sale's
-- price is replaced with the real accepted-offer price. Internal only: RLS on, no policies.

create table if not exists public.sale_price_checks (
  sale_id    bigint primary key references public.sales(id) on delete cascade,
  item_id    text not null,
  asking     numeric,
  found      numeric,
  result     text not null,          -- found | not_found | unparsed | too_old | blocked | error
  snippet    text,                   -- short page text around the match, for fixing the parser
  tries      int not null default 1,
  checked_at timestamptz not null default now()
);
alter table public.sale_price_checks enable row level security;
revoke all on public.sale_price_checks from anon, authenticated;
