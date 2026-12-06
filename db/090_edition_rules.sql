-- Edition rules (David, 2026-12-05). Applied live 2026-12-05.
-- * Sets 26-28 were printed Unlimited only: cards lose 1st Edition; 1st-tagged sales, listings, collection rows,
--   slabs and alert wants move to Unlimited.
-- * Sets 13-25 boosters were printed 1st Edition only (Unlimited copies came from tins, theme decks and EU prints).
--   A title with no edition now counts as 1st Edition there (was: Unlimited). Sales that really look Unlimited
--   (title says so, or the known unstamped cards) go back to David's review queue (status pending).
-- * "1st Hokage" / "First Place" in a title is not an edition.
-- * sets.editions_note: the one-line Editions fact on set pages (wording is a PLACEHOLDER for David).
-- Every changed sale/listing row is kept in edition_fix_20261205 (old values) so this can be undone.

create table if not exists public.edition_fix_20261205 (
  tbl text, row_id text, old_edition text, old_status text, new_edition text, new_status text);
alter table public.edition_fix_20261205 enable row level security;

-- set page line
alter table public.sets add column if not exists editions_note text;
update public.sets set editions_note = '1st Edition · Unlimited only from tins and theme decks'
 where id in ('13','14','15','16','17','18','19','20','22','23');
update public.sets set editions_note = '1st Edition · Unlimited only from theme decks and European prints'
 where id in ('21','24','25');
update public.sets set first_edition = 'No', unlimited = 'Yes', editions_note = 'Unlimited only'
 where id in ('26','27','28');

-- 26-28 cards: Unlimited only
update public.cards set editions = array['Unlimited']
 where set_id in ('26','27','28') and '1st Edition' = any(editions);

-- sales: the ones that look Unlimited in 13-25 go to review
with s as (
  select x.id, x.edition, x.status,
         case when x.title ~* '\m(unlimited|unl)\M' then 'Unlimited' else x.edition end new_ed
  from public.sales x join public.cards k on k.id = x.card_id
  where k.set_id in ('13','14','15','16','17','18','19','20','21','22','23','24','25')
    and x.status in ('approved','pending')
    and (x.title ~* '\m(unlimited|unl)\M'
         or (k.number in ('J-517','M-466','J-594','M-500','N-645','N-707','N-777','N-912','N-1290','N-861','N-1077','N-1456','N-756')
             and x.edition = 'Unlimited'))),
  b as (insert into public.edition_fix_20261205 select 'sales', id::text, edition, status, new_ed, 'pending' from s returning row_id)
update public.sales x set status = 'pending', edition = s.new_ed,
       match_reason = coalesce(x.match_reason,'') || ', edition recheck: may be Unlimited (Dec 5)'
  from s where x.id = s.id;

-- sales: the rest of 13-25 with no edition named -> 1st Edition
with s as (
  select x.id, x.edition, x.status from public.sales x join public.cards k on k.id = x.card_id
  where k.set_id in ('13','14','15','16','17','18','19','20','21','22','23','24','25')
    and x.status in ('approved','pending') and coalesce(x.edition,'') in ('Unlimited','')
    and coalesce(x.title,'') !~* '\m(unlimited|unl)\M'
    and coalesce(x.match_reason,'') !~ 'edition recheck'),
  b as (insert into public.edition_fix_20261205 select 'sales', id::text, edition, status, '1st Edition', status from s returning row_id)
update public.sales x set edition = '1st Edition',
       match_reason = replace(coalesce(x.match_reason,''), 'assumed Unlimited', 'assumed 1st Edition') || ', sets 13-25 default 1st (Dec 5)'
  from s where x.id = s.id;

-- sales: 26-28 1st -> Unlimited
with s as (
  select x.id, x.edition, x.status from public.sales x join public.cards k on k.id = x.card_id
  where k.set_id in ('26','27','28') and x.edition = '1st Edition' and x.status in ('approved','pending')),
  b as (insert into public.edition_fix_20261205 select 'sales', id::text, edition, status, 'Unlimited', status from s returning row_id)
update public.sales x set edition = 'Unlimited',
       match_reason = coalesce(x.match_reason,'') || ', sets 26-28 Unlimited only (Dec 5)'
  from s where x.id = s.id;

-- listings
with s as (
  select l.id, l.edition from public.listings l join public.cards k on k.id = l.card_id
  where k.set_id in ('13','14','15','16','17','18','19','20','21','22','23','24','25')
    and l.edition = 'Unlimited' and coalesce(l.title,'') !~* '\m(unlimited|unl)\M'
    and coalesce(l.spec_edition,'') <> 'Unlimited'),
  b as (insert into public.edition_fix_20261205 select 'listings', id::text, edition, null, '1st Edition', null from s returning row_id)
update public.listings l set edition = '1st Edition' from s where l.id = s.id;

with s as (
  select l.id, l.edition from public.listings l join public.cards k on k.id = l.card_id
  where k.set_id in ('26','27','28') and l.edition = '1st Edition'),
  b as (insert into public.edition_fix_20261205 select 'listings', id::text, edition, null, 'Unlimited', null from s returning row_id)
update public.listings l set edition = 'Unlimited' from s where l.id = s.id;

-- members' 26-28 collection rows, slabs and alert wants
delete from public.collection_items a
 where a.edition = '1st Edition' and a.card_id like any (array['26:%','27:%','28:%'])
   and exists (select 1 from public.collection_items b where b.user_id = a.user_id and b.card_id = a.card_id
               and b.printing = a.printing and b.kind = a.kind and b.edition = 'Unlimited');
update public.collection_items set edition = 'Unlimited'
 where edition = '1st Edition' and card_id like any (array['26:%','27:%','28:%']);
update public.collection_slabs set edition = 'Unlimited'
 where edition = '1st Edition' and card_id like any (array['26:%','27:%','28:%']);
update public.alert_wants set editions = array(select distinct case when e = '1st Edition' then 'Unlimited' else e end
                                               from unnest(editions) e)
 where '1st Edition' = any(editions) and card_id like any (array['26:%','27:%','28:%']);

-- new sales: same rules as pipeline/prices.py parse_edition
create or replace function public.settle_sale_version()
 returns trigger language plpgsql set search_path to 'public' as $function$
declare prs text[]; eds text[]; t text; foils text[]; pick text[]; note text := ''; sid text;
begin
  if new.status is distinct from 'pending' then return new; end if;
  -- "Gold Text Rare" / "Gold Foil Text" is the gold-stamped name on a regular rare, not a foil
  t := regexp_replace(lower(coalesce(new.title,'')), 'gold\s*(foil\s*)?text', ' ', 'g');
  -- "1st Hokage", "First Place" are not an edition (David, 2026-12-05)
  t := regexp_replace(t, '\m(1st|first)\s+(hokage|place|prize)\M', ' ', 'g');
  select k.printings, array_remove(k.editions, ''), k.set_id into prs, eds, sid from cards k where k.id = new.card_id;
  if prs is null then return new; end if;

  if coalesce(new.edition,'') = '?' or (coalesce(new.edition,'') = '' and coalesce(array_length(eds,1),0) > 1) then
    if coalesce(array_length(eds,1),0) = 1 then new.edition := eds[1];
    elsif coalesce(array_length(eds,1),0) = 0 then new.edition := '';
    elsif t ~ '\m(1st|first)\M' and '1st Edition' = any(eds) then new.edition := '1st Edition';
    elsif t ~ '\m(unlimited|unl)\M' and 'Unlimited' = any(eds) then new.edition := 'Unlimited';
    -- sets 13-25 boosters were 1st Edition only (David, 2026-12-05)
    elsif sid in ('13','14','15','16','17','18','19','20','21','22','23','24','25') and '1st Edition' = any(eds) then
      new.edition := '1st Edition'; note := note || ', assumed 1st Edition';
    elsif 'Unlimited' = any(eds) then
      new.edition := 'Unlimited'; note := note || ', assumed Unlimited';
    end if;
  end if;

  if coalesce(new.printing,'') in ('?','') then
    foils := array(select p from unnest(prs) p where p ilike '%foil%' and p <> 'Starter (no foil)');
    if array_length(prs,1) = 1 then new.printing := prs[1];
    elsif t !~ '(foil|holo|parallel|super ?rare|\msr\M|diamond|wavy|prism|spiral|black ?(&|and)? ?gold)' then
      if 'Normal' = any(prs) then new.printing := 'Normal'; note := note || ', assumed Normal'; end if;
    else
      pick := array(select p from unnest(foils) p where
           (t ~ 'diamond' and p = 'Diamond foil') or (t ~ 'wavy' and p = 'Wavy foil')
        or (t ~ '\mflat' and p = 'Flat foil') or (t ~ '(super ?rare|\msr\M)' and p = 'Super Rare foil')
        or (t ~ 'prism' and p = 'Prism foil') or (t ~ 'spiral' and p = 'Spiral foil')
        or (t ~ 'black ?(&|and)? ?gold' and p like 'Black & Gold%'));
      if array_length(pick,1) = 1 then new.printing := pick[1];
      elsif array_length(foils,1) = 1 then new.printing := foils[1];
      end if;
    end if;
  end if;

  if note <> '' and coalesce(new.match_reason,'') !~ 'assumed' then new.match_reason := coalesce(new.match_reason,'') || note; end if;
  return new;
end $function$;

select public.refresh_price_ranges();
