-- Dec 31 2026 (David): graded comps matter most to the community, so the 130point Best Offer line checks slabs first.
-- Applied live Dec 31. Same function as before; only the "slab" column and the final order changed.
CREATE OR REPLACE FUNCTION public.offer_check_queue(p_key text)
 RETURNS TABLE(sale_id bigint, item_id text, query text, query2 text, sold_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if p_key is null or p_key <> (select value from app_secrets where name = 'offer_check_key') then
    raise exception 'bad key' using errcode = '42501';
  end if;
  return query
  select q.id, q.item, q.q1, q.q2, q.sold_at from (  -- Dec 31 (David): slabs first
    select distinct on (public.sale_item_id(s.external_id, s.url))
           s.id, public.sale_item_id(s.external_id, s.url) item,
           trim(regexp_replace(coalesce(s.title, ''), '\s*(\.\.\.|…)\s*$', '')) q1,
           trim('Naruto ' || coalesce(split_part(s.card_id, ':', 2), '')) q2,
           s.sold_at, (coalesce(s.grader, 'Raw') <> 'Raw') slab
    from sales s
    left join sale_price_checks k on k.sale_id = s.id
    where s.sale_type = 'best_offer' and s.price_basis = 'listed'
      and s.status in ('pending', 'approved')
      and s.sold_at > now() - interval '90 days'
      and s.sold_at < now() - interval '2 days'
      and public.sale_item_id(s.external_id, s.url) is not null
      and not exists (select 1 from cardladder_raw c
                      where c.item_id = public.sale_item_id(s.external_id, s.url) and c.sale_type = 'Best Offer')
      and (k.sale_id is null or (k.tries < 7 and k.checked_at < now() - interval '20 hours'))
    order by public.sale_item_id(s.external_id, s.url), s.sold_at asc
  ) q
  order by q.slab desc, q.sold_at asc
  limit 60;
end $function$;
