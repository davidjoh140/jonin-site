-- One-option guard (Dec 7, 2026). Applied directly in Supabase; kept here as history.
-- David: "the importer needs to check what the card allows". The Dec 6 change that made sets 13-25 1st Edition
-- only updated cards.editions but not sales/listings already saved, and new sales copied the old edition from
-- saved listings (e.g. sale 3027, 16:N-747). Rule now enforced in the database, so every importer and the Hub obey it:
--   * a card with exactly one edition  -> every sale/listing for it gets that edition
--   * a card with exactly one printing -> every sale/listing for it gets that printing (also replaces '?')
--   * when a card's editions/printings change to a single option, its sales and listings follow.
-- Cards with no editions listed are left alone (nothing to enforce).
-- Backups: sales_option_fix_20261207 (sales), listings_option_fix_20261207 (listings).
-- Held back for David: sale 2578 (a P-381 Shonen Jump promo filed on 12:M-381) and the 3 sales on 27:N-1618
-- (card lists Normal only, but the sales say foil) - those were fixed by hand / left as is, see harness note.

create or replace function public.force_single_option() returns trigger language plpgsql as $$
declare eds text[]; prs text[];
begin
  select editions, printings into eds, prs from public.cards where id = new.card_id;
  if cardinality(eds) = 1 and new.edition is distinct from eds[1] then new.edition := eds[1]; end if;
  if cardinality(prs) = 1 and new.printing is distinct from prs[1] then new.printing := prs[1]; end if;
  return new;
end $$;

drop trigger if exists sales_single_option on public.sales;
create trigger sales_single_option before insert or update of card_id, edition, printing on public.sales
  for each row execute function public.force_single_option();
drop trigger if exists listings_single_option on public.listings;
create trigger listings_single_option before insert or update of card_id, edition, printing on public.listings
  for each row execute function public.force_single_option();

create or replace function public.cascade_single_option() returns trigger language plpgsql as $$
begin
  if cardinality(new.editions) = 1 and new.editions is distinct from old.editions then
    update public.sales set edition = new.editions[1] where card_id = new.id and edition is distinct from new.editions[1];
    update public.listings set edition = new.editions[1] where card_id = new.id and edition is distinct from new.editions[1];
  end if;
  if cardinality(new.printings) = 1 and new.printings is distinct from old.printings then
    update public.sales set printing = new.printings[1] where card_id = new.id and printing is distinct from new.printings[1];
    update public.listings set printing = new.printings[1] where card_id = new.id and printing is distinct from new.printings[1];
  end if;
  return new;
end $$;

drop trigger if exists cards_single_option on public.cards;
create trigger cards_single_option after update of editions, printings on public.cards
  for each row execute function public.cascade_single_option();

-- one-time cleanup of listings (sales were cleaned the same way before this file)
create table if not exists public.listings_option_fix_20261207 as
select l.id, l.card_id, l.edition, l.printing from public.listings l join public.cards c on c.id = l.card_id
where (cardinality(c.editions) = 1 and l.edition is distinct from c.editions[1])
   or (cardinality(c.printings) = 1 and l.printing is distinct from c.printings[1]);
alter table public.listings_option_fix_20261207 enable row level security;
alter table public.sales_option_fix_20261207 enable row level security;
update public.listings set card_id = card_id
 where id in (select id from public.listings_option_fix_20261207);
