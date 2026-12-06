-- 106: eBay must confirm every eBay sale actually sold (David, Dec 6 2026).
-- Card Ladder rows were added without asking eBay, so a listing the seller took down could count as a sale.
-- pipeline/ebay_check.py fills ebay_check; auto-approve now waits for it.

alter table public.sales add column if not exists ebay_check text
  check (ebay_check in ('sold', 'not_sold', 'missing'));
alter table public.sales add column if not exists ebay_checked_at timestamptz;

-- Sales the eBay collector / backfill recorded were settled from eBay's own record (GetItem): already confirmed.
-- Card Ladder rows ("via Card Ladder") stay null so the sweep in collect_sales checks them.
update public.sales
   set ebay_check = 'sold', ebay_checked_at = coalesce(created_at, now())
 where source = 'eBay' and ebay_check is null
   and coalesce(match_reason, '') not ilike '%via Card Ladder%'
   and coalesce(price_basis, '') <> 'last_seen_bid';

create index if not exists sales_ebay_unchecked on public.sales (sold_at) where source = 'eBay' and ebay_check is null;

-- Auto-approve: an eBay sale only once eBay said it sold.
create or replace function public.auto_approve_sales()
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare n int;
begin
  with c as (
    select s.id,
      case when coalesce(s.confidence, 0) >= 0.90 then 'auto v1' else 'auto v2 label read' end as note
    from sales s
    join cards k on k.id = s.card_id
    left join price_ranges r
      on r.card_id = s.card_id and r.printing = coalesce(s.printing, '') and r.edition = coalesce(s.edition, '')
     and r.grader = coalesce(s.grader, 'Raw') and r.grade = coalesce(s.grade, '')
    where s.status = 'pending'
      and (s.source is distinct from 'eBay' or s.ebay_check = 'sold')          -- 106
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
