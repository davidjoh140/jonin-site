-- Slab values (David, Dec 12 2026): each slab is valued from exact sales only:
-- same card, printing, edition, grader and grade. No edition/grade fallback.
--   value = average of the most recent 3 exact sales (PLACEHOLDER: David can change the 3).
--   last  = the most recent exact sale (price, date, link).
--   near  = when there is no exact sale: the most recent sale of the same card + printing + edition at the
--           closest other grade (same grader first). Shown as a hint only, never counted in the value.
-- Own slabs: my_slab_values(). Public profiles: shared_slab_values(slug), same rules as shared_slabs
-- (sharing + show_slabs on, never cert numbers).

create or replace function public._slab_value_rows(p_uid uuid)
returns table(id bigint, card_id text, printing text, edition text, grader text, grade text, verified boolean, front text,
              created_at timestamptz, value numeric, n int, last_price numeric, last_at timestamptz, last_url text,
              near_grader text, near_grade text, near_price numeric, near_at timestamptz)
language sql stable security definer set search_path to 'public' as $$
  with sl as (
    select s.*, coalesce(nullif(s.edition,''),'-') ed, lower(btrim(coalesce(s.grade,''))) gr,
           nullif(substring(s.grade from '^\s*(\d+(?:\.\d+)?)'),'')::numeric gnum
    from collection_slabs s where s.user_id = p_uid
  ),
  sp as (
    select x.card_id, coalesce(x.printing,'') pr, coalesce(nullif(x.edition,''),'-') ed, x.grader,
           x.grade, lower(btrim(coalesce(x.grade,''))) gr,
           nullif(substring(x.grade from '^\s*(\d+(?:\.\d+)?)'),'')::numeric gnum,
           x.price, x.sold_at, case when x.url ~ '^https://' then x.url end url
    from sales_for_prices x
    where x.grader is not null and x.grader <> 'Raw' and x.card_id in (select card_id from sl)
  )
  select sl.id, sl.card_id, sl.printing, sl.edition, sl.grader, sl.grade, sl.psa_status = 'verified', sl.psa_front, sl.created_at,
         ex.value, coalesce(ex.n,0), ls.price, ls.sold_at, ls.url,
         nr.grader, nr.grade, nr.price, nr.sold_at
  from sl
  left join lateral (
    select round(avg(price) filter (where rk <= 3), 2) value, count(*)::int n from (
      select sp.price, row_number() over (order by sp.sold_at desc) rk from sp
      where sp.card_id = sl.card_id and sp.pr = coalesce(sl.printing,'') and sp.ed = sl.ed
        and sp.grader = sl.grader and sp.gr = sl.gr) e
  ) ex on true
  left join lateral (
    select sp.price, sp.sold_at, sp.url from sp
    where sp.card_id = sl.card_id and sp.pr = coalesce(sl.printing,'') and sp.ed = sl.ed
      and sp.grader = sl.grader and sp.gr = sl.gr
    order by sp.sold_at desc limit 1
  ) ls on true
  left join lateral (
    select sp.grader, sp.grade, sp.price, sp.sold_at from sp
    where coalesce(ex.n,0) = 0 and sp.card_id = sl.card_id and sp.pr = coalesce(sl.printing,'') and sp.ed = sl.ed
    order by (sp.grader = sl.grader) desc, abs(coalesce(sp.gnum,0) - coalesce(sl.gnum,0)), sp.sold_at desc
    limit 1
  ) nr on true
  order by sl.created_at
$$;
revoke all on function public._slab_value_rows(uuid) from public, anon, authenticated;

create or replace function public.my_slab_values()
returns table(id bigint, value numeric, n int, last_price numeric, last_at timestamptz, last_url text,
              near_grader text, near_grade text, near_price numeric, near_at timestamptz)
language sql stable security definer set search_path to 'public' as $$
  select r.id, r.value, r.n, r.last_price, r.last_at, r.last_url, r.near_grader, r.near_grade, r.near_price, r.near_at
  from _slab_value_rows(auth.uid()) r where auth.uid() is not null
$$;
revoke all on function public.my_slab_values() from public, anon;
grant execute on function public.my_slab_values() to authenticated;

create or replace function public.shared_slab_values(slug text)
returns table(card_id text, printing text, edition text, grader text, grade text, verified boolean, front text,
              value numeric, n int, last_price numeric, last_at timestamptz, last_url text,
              near_grader text, near_grade text, near_price numeric, near_at timestamptz)
language sql stable security definer set search_path to 'public' as $$
  select r.card_id, r.printing, r.edition, r.grader, r.grade, r.verified, r.front,
         r.value, r.n, r.last_price, r.last_at, r.last_url, r.near_grader, r.near_grade, r.near_price, r.near_at
  from profiles p, _slab_value_rows(p.id) r
  where p.share_slug = slug and p.sharing and p.show_slabs
$$;
grant execute on function public.shared_slab_values(text) to anon, authenticated;

-- Collection value total follows the same rule (exact sales only, average of the last 3), so the
-- slab value stat matches the per-slab numbers.
create or replace function public.my_collection_value()
returns table(raw numeric, raw_n int, raw_all int, slab numeric, slab_n int, slab_all int)
language sql stable security definer set search_path to 'public' as $$
  with me as (select auth.uid() uid),
  copies as (
    select ci.card_id, coalesce(ci.printing,'') pr, coalesce(nullif(ci.edition,''),'Unlimited') ed,
           coalesce(case when (ci.conds)[g] = any(array['NM','LP','MP','HP','DMG']) then (ci.conds)[g] end, 'NM') cond
    from collection_items ci, me, generate_series(1, greatest(ci.qty,0)) g
    where ci.user_id = me.uid and ci.kind = 'have'
  ),
  priced as (
    select c.*, (select e.estimate from price_estimates_cond e
                 where e.card_id = c.card_id and coalesce(e.printing,'') = c.pr
                   and coalesce(nullif(e.edition,''),'Unlimited') = c.ed and e.condition = c.cond limit 1) est
    from copies c
  ),
  slabs as (select r.value est from me, _slab_value_rows(me.uid) r)
  select (select coalesce(sum(est),0) from priced), (select count(est)::int from priced), (select count(*)::int from priced),
         (select coalesce(sum(est),0) from slabs), (select count(est)::int from slabs), (select count(*)::int from slabs)
  where (select uid from me) is not null;
$$;
