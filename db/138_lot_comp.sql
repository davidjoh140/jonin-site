-- Shared lot comp on vendor lot pages (David OK 2026-12-18).
-- One comp per lot: the vendor's private lot page (jonin.cards/lot/?t=) shows and edits the same lead_comp rows
-- David works in Jonin Hub. The lot-view Edge Function (service key) reads/writes them; vendors never touch tables.
--
-- lot_comp_est(card ids): the prices the Hub's comp table uses, in the Hub's shape (cpEstQ):
--   k='g'  Jonin estimate (price_estimates), raw or grader+grade
--   k='l'  lowest active raw NM (or no condition) eBay Buy It Now, English only, confidence >= 0.8
create or replace function public.lot_comp_est(p_ids text[])
returns table (k text, card_id text, printing text, edition text, g1 text, g2 text, estimate numeric, sales_count int, last_sold_at timestamptz, url text)
language sql stable security definer set search_path to 'public' as $$
  select 'g', e.card_id, e.printing, e.edition, e.grader, e.grade::text, e.estimate::numeric, e.sales_count::int, e.last_sold_at::timestamptz, null::text
    from price_estimates e where e.card_id = any(p_ids)
  union all
  select 'l', l.card_id, coalesce(l.printing,''), coalesce(l.edition,''), 'Raw', '', min(l.price)::numeric, count(*)::int, null::timestamptz,
         (array_agg(l.url order by l.price))[1]
    from listings l
   where l.card_id = any(p_ids) and l.state='active' and l.kind='FIXED_PRICE' and l.price>0 and coalesce(l.confidence,0)>=0.8
     and (l.ends_at is null or l.ends_at>now()) and coalesce(nullif(l.grader,''),'Raw')='Raw' and l.condition in ('NM','?')
     and l.title !~* '(french|fran[cç]ais|japanese|japan|german|deutsch|italian|spanish|espa[nñ]ol|korean|chinese)'
   group by l.card_id, coalesce(l.printing,''), coalesce(l.edition,'')
$$;
revoke all on function public.lot_comp_est(text[]) from public, anon, authenticated;
grant execute on function public.lot_comp_est(text[]) to service_role;
