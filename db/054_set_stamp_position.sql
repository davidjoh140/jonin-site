-- F09 1st Edition guide (David, 2026-11-30): every main set has a 1st Edition / Unlimited split.
-- The 1st Edition stamp is on the bottom edge for sets 1-11 (sort 0-10) and top left for sets 12-28 (sort 11-27).
-- Applied live 2026-11-30.
alter table public.sets add column if not exists stamp_position text;
update public.sets set first_edition='Yes', unlimited='Yes', stamp_position='Bottom' where kind='Main' and sort between 0 and 10;
update public.sets set first_edition='Yes', unlimited='Yes', stamp_position='Top left' where kind='Main' and sort between 11 and 27;
