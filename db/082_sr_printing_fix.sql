-- Audit cleanup (Dec 4, 2026). Applied directly in Supabase; kept here as history.
-- Super Rares only come in foil (David). 26 approved sales on 5 Super Rares whose only printing is "Full art" were
-- stored as "Normal" (from before the checklist was corrected), so card pages headlined a non-foil value for a version
-- that doesn't exist. They now carry the card's only printing. Old values are kept in sr_printing_fix_20261204 to undo:
--   update sales s set printing = f.old_printing from sr_printing_fix_20261204 f where s.id = f.sale_id;
create table if not exists public.sr_printing_fix_20261204 as
select s.id as sale_id, s.card_id, s.printing as old_printing, c.printings[1] as new_printing, now() as fixed_at
from sales s join cards c on c.id = s.card_id
where s.status = 'approved' and c.rarity = 'Super Rare' and array_length(c.printings, 1) = 1
  and c.printings[1] <> 'Normal' and s.printing = 'Normal';
alter table public.sr_printing_fix_20261204 enable row level security;
update sales s set printing = f.new_printing from public.sr_printing_fix_20261204 f where s.id = f.sale_id and s.printing = 'Normal';
