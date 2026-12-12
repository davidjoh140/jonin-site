-- Applied to Supabase on 2026-12-12 (migration value_tracked_ticker). Kept here as the record.
-- Homepage LIVE box: "value tracked" = what every member's collection is worth, added together (David, Dec 12).
--   raw haves = each copy priced like my_collection_value(): card + printing + edition + condition estimate
--   slabs     = each slab's exact-sale value like _slab_value_rows() (average of the last 3 exact sales)
--   a slab that also added a have (counted) takes that have copy out of the raw side, so it isn't valued twice
-- The full sum takes ~1s, so a pg_cron job saves it every 15 minutes and cards_tracked() just reads the saved row.
-- PLACEHOLDER choices to revisit with David: haves + slabs only (wants not counted); cards/slabs with no price
-- count as $0; admin/test accounts included; rounded to whole dollars; refresh every 15 minutes.

create table if not exists public.value_tracked (
  id int primary key default 1 check (id = 1),
  value numeric not null default 0,
  raw_value numeric not null default 0,
  slab_value numeric not null default 0,
  priced int not null default 0,     -- copies + slabs that had a price
  total int not null default 0,      -- all copies + slabs
  computed_at timestamptz not null default now()
);
alter table public.value_tracked enable row level security;   -- no policies: only security definer functions read it
revoke all on public.value_tracked from anon, authenticated;

create or replace function public.refresh_value_tracked() returns text
language sql volatile security definer set search_path to 'public' as $$
  with cs as (
    select user_id, card_id, coalesce(printing,'') pr, coalesce(nullif(edition,''),'Unlimited') ed, count(*) n
    from collection_slabs where counted group by 1,2,3,4
  ),
  items as (
    select ci.user_id, ci.card_id, coalesce(ci.printing,'') pr, coalesce(nullif(ci.edition,''),'Unlimited') ed, ci.qty, ci.conds
    from collection_items ci where ci.kind = 'have' and ci.qty > 0
  ),
  copies as (
    select i.card_id, i.pr, i.ed,
           coalesce(case when (i.conds)[g] = any(array['NM','LP','MP','HP','DMG']) then (i.conds)[g] end, 'NM') cond
    from items i
    left join cs on cs.user_id = i.user_id and cs.card_id = i.card_id and cs.pr = i.pr and cs.ed = i.ed,
    generate_series(1, greatest(i.qty - coalesce(cs.n,0), 0)) g
  ),
  raw as (
    select coalesce(sum(est),0) v, count(est)::int n, count(*)::int t from (
      select (select e.estimate from price_estimates_cond e
              where e.card_id = c.card_id and coalesce(e.printing,'') = c.pr
                and coalesce(nullif(e.edition,''),'Unlimited') = c.ed and e.condition = c.cond limit 1) est
      from copies c) x
  ),
  slab as (
    select coalesce(sum(r.value),0) v, count(r.value)::int n, count(*)::int t
    from (select distinct user_id from collection_slabs) u, _slab_value_rows(u.user_id) r
  ),
  up as (
    insert into value_tracked (id, value, raw_value, slab_value, priced, total, computed_at)
    select 1, round(raw.v + slab.v), raw.v, slab.v, raw.n + slab.n, raw.t + slab.t, now() from raw, slab
    on conflict (id) do update set value = excluded.value, raw_value = excluded.raw_value, slab_value = excluded.slab_value,
      priced = excluded.priced, total = excluded.total, computed_at = excluded.computed_at
    returning value
  )
  select value::text from up
$$;
revoke all on function public.refresh_value_tracked() from public, anon, authenticated;

-- cards_tracked(): same as 072 (what prod runs) plus value / value_n (number of priced copies + slabs).
create or replace function public.cards_tracked() returns json
language sql stable security definer set search_path = public, auth as $$
  select json_build_object(
    'cards', coalesce((select sum(qty) from public.collection_items where qty > 0), 0)
             + (select count(*) from public.collection_slabs where not counted),
    'collectors', (select count(*) from auth.users),
    'sales', (select count(*) from public.sales where status = 'approved'),
    'sale_cards', (select count(distinct card_id) from public.sales where status = 'approved'),
    'value', (select value from public.value_tracked where id = 1),
    'value_n', (select priced from public.value_tracked where id = 1))
$$;
revoke all on function public.cards_tracked() from public;
grant execute on function public.cards_tracked() to anon, authenticated;

select public.refresh_value_tracked();
select cron.schedule('value-tracked', '9,24,39,54 * * * *',
  $$select public.run_logged('value_tracked', 'select public.refresh_value_tracked()')$$);
