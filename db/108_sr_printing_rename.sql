-- Super Rare printing rename (Dec 7, 2026). Applied directly in Supabase; kept here as history.
-- David: "Full art" describes some Super Rares, it isn't a printing (sets 19+ also have non-full-art SRs), and
-- every Super Rare has exactly one printing. So both old names, "Full art" (sets 19-28) and "Super Rare foil"
-- (sets 1-18, tournament packs, starter SRs), become just "Super Rare". Black & Gold printings are unchanged.
--
-- Each card had only one of the two old names, so the backup only needs the cards. Undo:
--   for every table below: set printing = (case when 'Full art' = any(b.old_printings) then 'Full art' else 'Super Rare foil' end)
--   where printing = 'Super Rare' and card_id = b.card_id (join sr_printing_rename_20261207 b), then restore cards.printings.

begin;

create table if not exists public.sr_printing_rename_20261207 (card_id text primary key, old_printings text[] not null);
alter table public.sr_printing_rename_20261207 enable row level security;
insert into public.sr_printing_rename_20261207
select id, printings from cards where printings && array['Full art', 'Super Rare foil']
on conflict do nothing;

create or replace function pg_temp.sr(a text[]) returns text[] language sql immutable as $$
  select array(select case when x in ('Full art', 'Super Rare foil') then 'Super Rare' else x end from unnest(a) x) $$;

update cards set printings = pg_temp.sr(printings) where printings && array['Full art', 'Super Rare foil'];

update scans                set printing = 'Super Rare' where printing in ('Full art', 'Super Rare foil');
update enhanced_scans       set printing = 'Super Rare' where printing in ('Full art', 'Super Rare foil');
update sales                set printing = 'Super Rare' where printing in ('Full art', 'Super Rare foil');
update listings             set printing = 'Super Rare' where printing in ('Full art', 'Super Rare foil');
update listings             set spec_printing = 'Super Rare' where spec_printing in ('Full art', 'Super Rare foil');
update collection_items     set printing = 'Super Rare' where printing in ('Full art', 'Super Rare foil');
update collection_slabs     set printing = 'Super Rare' where printing in ('Full art', 'Super Rare foil');
update sale_scan_queue      set printing = 'Super Rare' where printing in ('Full art', 'Super Rare foil');
update private_sale_reports set printing = 'Super Rare' where printing in ('Full art', 'Super Rare foil');
update price_ranges         set printing = 'Super Rare' where printing in ('Full art', 'Super Rare foil');
update price_estimates      set printing = 'Super Rare' where printing in ('Full art', 'Super Rare foil');
update price_estimates_cond set printing = 'Super Rare' where printing in ('Full art', 'Super Rare foil');
update alert_wants          set printings = pg_temp.sr(printings) where printings && array['Full art', 'Super Rare foil'];

commit;

-- settle_sale_version(): "super rare"/"SR" in a title now picks the 'Super Rare' printing, and 'Super Rare' counts as
-- a foil (it has no "foil" in its name), so an SR + Black & Gold card isn't settled as Black & Gold by default.
-- Applied with the same body as before apart from those two lines (see pg_get_functiondef).
