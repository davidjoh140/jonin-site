-- Lead blast + finder's fee on lot links (David OK 2026-12-07).
-- A lead now goes to every picked vendor at once (one lot_shares row each). The lot page shows the fee:
-- a vendor's first deal is free, after that the sliding scale (10% first $1k, 7% $1k-5k, 5% above $5k, of what
-- the vendor pays the seller). Making an offer = accepting it. answer_by = offer deadline shown on the page.
alter table public.lot_shares
  add column if not exists fee_mode   text check (fee_mode in ('free','scale')),
  add column if not exists answer_by  timestamptz,
  add column if not exists fee_amount numeric(12,2);
