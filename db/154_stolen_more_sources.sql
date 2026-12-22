-- Applied to Supabase on 2026-12-22 (migration stolen_more_sources). Kept here as the record.
-- Stolen slab matches (db/153) also from seller leads and, through the Discord scanner (jonin_stolen.py), Fanatics Collect and Alt.
alter table public.stolen_hits drop constraint if exists stolen_hits_source_check;
alter table public.stolen_hits add constraint stolen_hits_source_check
  check (source in ('ebay', 'ebay_sold', 'scan', 'collection', 'for_sale', 'sale_report', 'fanatics', 'alt', 'lead'));

-- Listings from other marketplaces the Discord scanner reads (Fanatics Collect, Alt).
-- p = [{source, ref, card_id, grader, grade, edition, title, url, price}]
create or replace function public.stolen_check_rows(p jsonb) returns int
language plpgsql security definer set search_path to 'public' as $$
declare n int;
begin
  insert into stolen_hits (stolen_id, kind, source, ref, title, url, price)
  select distinct on (t.id, r.source, r.ref) t.id,
      case when r.title ~ ('(^|[^0-9A-Za-z])0*' || stolen_key(t.cert) || '([^0-9A-Za-z]|$)') then 'confirmed' else 'possible' end,
      r.source, r.ref, left(r.title, 300), r.url, r.price
    from jsonb_to_recordset(p) r(source text, ref text, card_id text, grader text, grade text, edition text, title text, url text, price numeric)
    join stolen_certs t on t.status = 'listed' and (
      (length(stolen_key(t.cert)) >= 7 and r.title ~ ('(^|[^0-9A-Za-z])0*' || stolen_key(t.cert) || '([^0-9A-Za-z]|$)'))
      or (r.card_id = t.card_id and upper(r.grader) = upper(t.grader)
          and split_part(coalesce(r.grade, ''), ' ', 1) = split_part(trim(t.grade), ' ', 1)
          and (nullif(t.edition, '') is null or coalesce(r.edition, '') in ('', '?', t.edition))))
    where r.source in ('fanatics', 'alt') and r.ref is not null
    order by t.id, r.source, r.ref
  on conflict (stolen_id, source, ref) do nothing;
  get diagnostics n = row_count;
  if n > 0 then perform stolen_sweep(); end if;
  return n;
end $$;

-- Sellers offering cards to Jonin: a cert in their message is confirmed; a graded slab in their photos that is the same card,
-- grader and grade is possible (the photo reader sees the label but not the cert).
create or replace function public.stolen_check_leads() returns int
language plpgsql security definer set search_path to 'public' as $$
declare n int; n2 int;
begin
  insert into stolen_hits (stolen_id, kind, source, ref, title)
  select t.id, 'confirmed', 'lead', 'lead:' || l.id, left('Offered to Jonin by ' || coalesce(l.name, l.email, 'a seller'), 300)
    from stolen_certs t join sell_leads l on l.status is distinct from 'test' and length(stolen_key(t.cert)) >= 7
      and concat_ws(' ', l.about, l.selling) ~ ('(^|[^0-9A-Za-z])0*' || stolen_key(t.cert) || '([^0-9A-Za-z]|$)')
    where t.status = 'listed'
  on conflict (stolen_id, source, ref) do nothing;
  get diagnostics n = row_count;
  insert into stolen_hits (stolen_id, kind, source, ref, title)
  select t.id, 'possible', 'lead', 'photo:' || c.id, left('In a seller''s photos: ' || coalesce(l.name, l.email, 'a seller') || ' (' || (c.ai->>'graded') || ')', 300)
    from stolen_certs t join lead_scan_cards c on coalesce(c.card_id, c.guess_card_id) = t.card_id and c.status is distinct from 'removed'
      and upper(coalesce(nullif(c.grader, ''), c.ai->>'graded', '')) like upper(t.grader) || '%'
      and (substring(coalesce(nullif(c.grade, ''), c.ai->>'graded', '') from '(\d+(?:\.5)?)') is null
           or substring(coalesce(nullif(c.grade, ''), c.ai->>'graded', '') from '(\d+(?:\.5)?)') = split_part(trim(t.grade), ' ', 1))
      join sell_leads l on l.id = c.lead_id and l.status is distinct from 'test'
    where t.status = 'listed'
  on conflict (stolen_id, source, ref) do nothing;
  get diagnostics n2 = row_count;
  return n + n2;
end $$;

revoke all on function public.stolen_check_rows(jsonb), public.stolen_check_leads() from public, anon, authenticated;
grant execute on function public.stolen_check_rows(jsonb), public.stolen_check_leads() to service_role;
select cron.schedule('stolen-sweep', '*/5 * * * *', 'select public.stolen_check_leads(); select public.stolen_sweep()');
