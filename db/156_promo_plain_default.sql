-- Promos with a plain and a foil version (PS001, PS003, PS004, PR005R, PR007R, PR008, PR009R). David, Dec 22 2026:
-- a title that doesn't mention foil counts as the plain version ("Promo") unless someone picks another one.
-- Twin of prices.parse_printing. Applied live Dec 22 2026.

-- 1. Listings: the seller's item details also win over a plain version that was only assumed.
create or replace function public.listings_keep_specs() returns trigger language plpgsql set search_path to 'public' as $function$
begin
  if coalesce(new.edition, '') = '?' and coalesce(new.spec_edition, '') not in ('', '?') then
    new.edition := new.spec_edition;
  end if;
  if (coalesce(new.printing, '') = '?' or new.match_reason ilike '%assumed Promo%') and coalesce(new.spec_printing, '') not in ('', '?') then
    new.printing := new.spec_printing;
  end if;
  return new;
end $function$;

-- 2. Sales waiting for review: "Non-Foil" was read as "foil" (that filed the $88 PS004 sale as Diamond foil).
--    Edits the live function in place; stops if its text is not what this expects.
do $do$
declare d text := pg_get_functiondef('public.settle_sale_version()'::regprocedure); n text;
begin
  n := replace(d, $a$'\m(1st|first)\s+(hokage|place|prize)\M', ' ', 'g');$a$,
    $b$'\m(1st|first)\s+(hokage|place|prize)\M', ' ', 'g');
  t := regexp_replace(t, '\mnon[\s-]?(foil|holo)s?\M', ' ', 'g');$b$);
  if n = d then raise exception 'settle_sale_version: title line not found'; end if;
  d := n;
  n := replace(d, $a$note := note || ', assumed Normal'; end if;$a$,
    $b$note := note || ', assumed Normal';
      elsif 'Promo' = any(prs) and t !~ '\mflat\M' then new.printing := 'Promo'; note := note || ', assumed Promo'; end if;$b$);
  if n = d then raise exception 'settle_sale_version: plain line not found'; end if;
  execute n;
end $do$;

-- 3. A listing fix can also go by exact title, for a card a seller keeps relisting (each relist gets a new eBay number).
alter table public.listing_card_fixes add column if not exists title text;
create or replace function public.listings_card_fix() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare f record;
begin
  select card_id, printing into f from listing_card_fixes
   where external_id = new.external_id or (title is not null and title = new.title)
   order by (external_id = new.external_id) desc limit 1;
  if found then new.card_id := f.card_id; new.printing := f.printing; end if;
  return new;
end $$;
insert into public.listing_card_fixes (external_id, card_id, printing, title, note) values
  ('title:ps001-extremely-rare', 'P:PS001', 'Diamond foil', 'EXTREMELY RARE Naruto Uzumaki promo PS 001',
   '$30,000 listing, relisted over and over; the photo shows Diamond foil, the title does not say it (Dec 22)')
on conflict (external_id) do nothing;
