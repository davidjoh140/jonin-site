-- Applied to Supabase on 2026-12-12 (migration collectors_directory). Kept here as the record.
-- Browse collectors (David, 2026-12-12): /collectors/ lists every member who turned on sharing, and card pages show
--   "Collectors who own this card". Only shared profiles appear; slabs only count/show when the member has show_slabs on.
-- PLACEHOLDERS for David: "best cards" = their 4 highest-value cards (slab value if the slab is shown, else NM raw
--   estimate for the exact version they own); "% of all cards" = distinct cards owned / every card in the database.

create or replace function public.collectors_directory()
returns jsonb language sql stable security definer set search_path = public as $$
  with s as (
    select p.id, p.share_slug slug, p.handle, p.avatar, p.fav_character fav, p.title, p.created_at joined, p.show_slabs,
      case when m.active and (m.until is null or m.until > now()) then case when m.founding then 'founding' else 'premium' end end badge
    from profiles p left join memberships m on m.user_id = p.id
    where p.sharing and p.share_slug is not null
  ),
  have as (
    select ci.user_id, ci.card_id, max(e.estimate) v
    from collection_items ci join s on s.id = ci.user_id
    left join price_estimates_cond e on e.card_id = ci.card_id and e.condition = 'NM'
      and coalesce(e.printing,'') = coalesce(ci.printing,'')
      and coalesce(nullif(e.edition,''),'Unlimited') = coalesce(nullif(ci.edition,''),'Unlimited')
    where ci.kind = 'have' and ci.qty > 0
    group by ci.user_id, ci.card_id
  ),
  slab as (
    select s.id user_id, r.card_id, r.value v from s cross join lateral _slab_value_rows(s.id) r where s.show_slabs
  ),
  best as (
    select user_id, card_id, max(v) v from (select * from have union all select * from slab) x group by user_id, card_id
  ),
  top as (
    select user_id, jsonb_agg(jsonb_build_object('id', card_id, 'img', img) order by v desc nulls last, card_id) cards
    from (select b.*, i.url img, row_number() over (partition by b.user_id order by b.v desc nulls last, b.card_id) rn
          from best b left join site_card_images i on i.card_id = b.card_id) t
    where rn <= 4 group by user_id
  ),
  total as (select count(*)::int n from cards)
  select jsonb_build_object('total_cards', (select n from total), 'collectors', coalesce(jsonb_agg(jsonb_build_object(
      'slug', s.slug, 'handle', s.handle, 'avatar', s.avatar, 'fav', s.fav, 'title', s.title, 'badge', s.badge, 'joined', s.joined,
      'cards', (select count(distinct card_id) from have h where h.user_id = s.id),
      'slabs', case when s.show_slabs then (select count(*) from collection_slabs cs where cs.user_id = s.id) end,
      'xp', (user_xp(s.id)->>'xp')::int, 'rank', user_xp(s.id)->>'rank',
      'top', coalesce((select cards from top where top.user_id = s.id), '[]'::jsonb))), '[]'::jsonb))
  from s;
$$;
revoke all on function public.collectors_directory() from public;
grant execute on function public.collectors_directory() to anon, authenticated;

-- Shared collectors who own a card (raw copy, or a shown slab). Newest scrolls first; returns up to p_limit plus the total.
create or replace function public.card_owners(p_card text, p_limit integer default 24)
returns jsonb language sql stable security definer set search_path = public as $$
  with o as (
    select p.id, p.share_slug slug, p.handle, p.avatar, p.fav_character fav, p.title,
      case when m.active and (m.until is null or m.until > now()) then case when m.founding then 'founding' else 'premium' end end badge,
      exists (select 1 from collection_items ci where ci.user_id = p.id and ci.card_id = p_card and ci.kind = 'have' and ci.qty > 0) raw,
      case when p.show_slabs then (select string_agg(distinct cs.grader || ' ' || cs.grade, ', ') from collection_slabs cs
                                   where cs.user_id = p.id and cs.card_id = p_card) end slabs
    from profiles p left join memberships m on m.user_id = p.id
    where p.sharing and p.share_slug is not null
  ),
  r as (select o.*, (user_xp(o.id)->>'xp')::int xp from o where raw or slabs is not null)
  select jsonb_build_object('total', (select count(*) from r),
    'owners', coalesce((select jsonb_agg(jsonb_build_object('slug', slug, 'handle', handle, 'avatar', avatar, 'fav', fav,
        'title', title, 'badge', badge, 'slabs', slabs) order by xp desc nulls last, handle)
      from (select * from r order by xp desc nulls last, handle limit least(greatest(coalesce(p_limit, 24), 1), 60)) t), '[]'::jsonb));
$$;
revoke all on function public.card_owners(text, integer) from public;
grant execute on function public.card_owners(text, integer) to anon, authenticated;

-- Speed (same day): the live build takes ~1.4s (prices every owned card), so the page reads a snapshot that pg_cron
-- refreshes every 10 minutes. New profiles/cards show up within 10 minutes.
alter function public.collectors_directory() rename to collectors_directory_build;
revoke all on function public.collectors_directory_build() from public, anon, authenticated;
create table if not exists public.collectors_snapshot (id int primary key default 1 check (id = 1), data jsonb not null, built_at timestamptz not null default now());
alter table public.collectors_snapshot enable row level security;
create or replace function public.refresh_collectors_snapshot() returns void language sql security definer set search_path = public as $$
  insert into collectors_snapshot (id, data, built_at) values (1, collectors_directory_build(), now())
  on conflict (id) do update set data = excluded.data, built_at = excluded.built_at;
$$;
revoke all on function public.refresh_collectors_snapshot() from public, anon, authenticated;
create or replace function public.collectors_directory() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select data || jsonb_build_object('built_at', built_at) from collectors_snapshot where id = 1), '{"collectors":[]}'::jsonb);
$$;
revoke all on function public.collectors_directory() from public;
grant execute on function public.collectors_directory() to anon, authenticated;
select public.refresh_collectors_snapshot();
select cron.schedule('collectors-snapshot', '*/10 * * * *', 'select public.refresh_collectors_snapshot()');
