-- Price confirmation follows the Dec 5 edition rules (David, 2026-12-05). Applied live 2026-12-05.
-- * Any sale saved as approved (Hub review, auto-approve, Card Ladder import, hand-entered):
--     sets 26-28 -> edition forced to Unlimited; sets 13-25 with no edition, or only "assumed Unlimited", -> 1st Edition.
-- * auto_approve_sales() no longer approves a set 13-25 sale tagged Unlimited, or one marked "edition recheck":
--   those wait for David (13-25 Unlimited copies only came from tins, theme decks and EU prints).
-- * The 4 "edition recheck" sales auto-approved at 02:46 UTC go back to pending.

create or replace function public.sales_edition_rules()
 returns trigger language plpgsql set search_path to 'public' as $function$
declare sid text;
begin
  if new.status is distinct from 'approved' or new.card_id is null then return new; end if;
  select set_id into sid from cards where id = new.card_id;
  if sid in ('26','27','28') and coalesce(new.edition,'') <> 'Unlimited' then
    new.edition := 'Unlimited';
    new.match_reason := coalesce(new.match_reason,'') || ', sets 26-28 Unlimited only';
  elsif sid in ('13','14','15','16','17','18','19','20','21','22','23','24','25')
        and (coalesce(new.edition,'') in ('','?')
             or (tg_op = 'INSERT' and new.edition = 'Unlimited' and coalesce(new.match_reason,'') ilike '%assumed Unlimited%')) then
    -- no edition named (or only guessed Unlimited by an import) = 1st Edition in sets 13-25
    new.edition := '1st Edition';
    new.match_reason := coalesce(new.match_reason,'') || ', sets 13-25 default 1st';
  end if;
  return new;
end $function$;

drop trigger if exists sales_edition_rules on public.sales;
create trigger sales_edition_rules before insert or update of status, edition, card_id on public.sales
  for each row execute function public.sales_edition_rules();

create or replace function public.auto_approve_sales()
 returns integer language plpgsql security definer set search_path to 'public' as $function$
declare n int;
begin
  -- v1: match confidence >= 0.90. v2 (Dec 4, David): slab label read, card number read, name 100%.
  -- Both need a real sold price, a known printing/edition, and a price inside 1/3 low .. 3x high of the current range (placeholder guard).
  -- Dec 5 (David): set 13-25 Unlimited sales and "edition recheck" sales always wait for David.
  with c as (
    select s.id,
      case when coalesce(s.confidence, 0) >= 0.90 then 'auto v1' else 'auto v2 label read' end as note
    from sales s
    join cards k on k.id = s.card_id
    left join price_ranges r
      on r.card_id = s.card_id and r.printing = coalesce(s.printing, '') and r.edition = coalesce(s.edition, '')
     and r.grader = coalesce(s.grader, 'Raw') and r.grade = coalesce(s.grade, '')
    where s.status = 'pending'
      and (coalesce(s.confidence, 0) >= 0.90
           or (s.match_reason ilike 'photo: label read%'
               and s.match_reason ~ 'number [A-Za-z0-9-]+, name 100%'
               and s.match_reason not ilike '%changed by%'))
      and s.price_basis in ('final', 'offer_accepted')
      and coalesce(s.printing, '') <> '?' and coalesce(s.edition, '') <> '?'
      and coalesce(s.match_reason, '') not like '%edition recheck%'
      and not (k.set_id in ('13','14','15','16','17','18','19','20','21','22','23','24','25') and s.edition = 'Unlimited')
      and s.price > 0
      and (r.high is null or (s.price <= 3 * r.high and s.price >= r.low / 3))
  )
  update sales s set status = 'approved', reviewed_at = now(), review_note = trim(coalesce(s.review_note || ' · ', '') || c.note)
  from c where s.id = c.id;
  get diagnostics n = row_count;
  if n > 0 then perform refresh_price_ranges(); end if;
  return n;
end $function$;

update public.sales set status = 'pending', reviewed_at = null,
       review_note = regexp_replace(coalesce(review_note,''), ' · auto v1$', '')
 where match_reason like '%edition recheck%' and status = 'approved' and review_note like '%auto v1';

select public.refresh_price_ranges();
