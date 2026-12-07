-- No-fee lots (David OK 2026-12-07): fee_mode 'none' = no finder's fee on this lot, and it doesn't use up
-- the vendor's free first deal. Lot page just says "No finder's fee on this lot."
alter table public.lot_shares drop constraint lot_shares_fee_mode_check;
alter table public.lot_shares add constraint lot_shares_fee_mode_check check (fee_mode in ('free','scale','none'));
