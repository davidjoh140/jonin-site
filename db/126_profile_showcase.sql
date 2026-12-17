-- Collection showcase + jonin.cards/@handle profile links (David, Dec 17 2026).
--
-- * profile_showcase: up to 8 cards/slabs a member pins to the top of their public profile.
--   No pins = Jonin picks automatically (showcase_auto). Pins = only the pins are shown.
-- * handle_history: old handles keep forwarding to the member's new @ address for 30 days.
-- * profile_cards: the share images (link preview + Story) drawn by pipeline/profile_cards.py
--   (GitHub Actions, every 15 minutes) and stored in R2.
-- * profile_page(handle): what functions/_middleware.js needs to serve jonin.cards/@handle.
--
-- PLACEHOLDERS to revisit with David:
--   showcase size 8 (showcase_max); auto order (showcase_rank): Alt Art /20 and prize cards first, then
--   Prism > Diamond > Wavy > Spiral > Super Rare > Black & Gold > Promo > Flat foil > the rest; slabs before raw;
--   ties broken by value; one spot per card; old handles forward for 30 days (handle_forward_days).

create or replace function public.showcase_max() returns int language sql immutable as $$ select 8 $$;
create or replace function public.handle_forward_days() returns int language sql immutable as $$ select 30 $$;

create or replace function public.showcase_rank(p text) returns int language sql immutable as $$
  select case coalesce(p,'')
    when 'Alt Art /20' then 1
    when '1st Place prize' then 2
    when 'Shonen Jump Championship prize' then 2
    when 'Prism foil' then 3
    when 'Diamond foil' then 4
    when 'Wavy foil' then 5
    when 'Spiral foil' then 6
    when 'Super Rare' then 7
    when 'Black & Gold foil' then 8
    when 'Black & Gold' then 9
    when 'Promo' then 10
    when 'Flat foil' then 11
    else 20 end
$$;

-- ---------------------------------------------------------------- pins
create table if not exists public.profile_showcase (
  user_id uuid not null references public.profiles(id) on delete cascade,
  pos smallint not null check (pos between 1 and 8),
  card_id text not null,
  printing text not null default '',
  edition text not null default '',
  slab_id bigint references public.collection_slabs(id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (user_id, pos)
);
alter table public.profile_showcase enable row level security;
drop policy if exists "own showcase" on public.profile_showcase;
create policy "own showcase" on public.profile_showcase for all
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Replace all pins in one go. items = [{card_id, printing, edition, slab_id}] in display order; [] = back to automatic.
create or replace function public.set_showcase(items jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); n int := 0; it jsonb;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if jsonb_typeof(items) <> 'array' then raise exception 'Bad showcase'; end if;
  delete from profile_showcase where user_id = uid;
  for it in select value from jsonb_array_elements(items) loop
    exit when n >= showcase_max();
    if nullif(it->>'slab_id','') is not null then
      if not exists (select 1 from collection_slabs s where s.id = (it->>'slab_id')::bigint and s.user_id = uid) then continue; end if;
    elsif not exists (select 1 from collection_items i where i.user_id = uid and i.kind = 'have' and i.qty > 0
                        and i.card_id = it->>'card_id' and coalesce(i.printing,'') = coalesce(it->>'printing','')
                        and coalesce(i.edition,'') = coalesce(it->>'edition','')) then continue; end if;
    n := n + 1;
    insert into profile_showcase (user_id, pos, card_id, printing, edition, slab_id)
    select uid, n, coalesce(s.card_id, it->>'card_id'), coalesce(s.printing, it->>'printing', ''), coalesce(s.edition, it->>'edition', ''), s.id
    from (select 1) one left join collection_slabs s on s.id = nullif(it->>'slab_id','')::bigint;
  end loop;
  return n;
end $$;
revoke all on function public.set_showcase(jsonb) from public, anon;
grant execute on function public.set_showcase(jsonb) to authenticated;

-- ---------------------------------------------------------------- showcase rows
-- Everything a member could show, best first (the automatic order). with_slabs = false hides slabs (public view of a
-- member who keeps slabs private).
create or replace function public._showcase_pool(p_uid uuid, with_slabs boolean)
returns table (card_id text, printing text, edition text, slab_id bigint, grader text, grade text, front text, value numeric, rk int)
language sql stable security definer set search_path = public as $$
  with slabs as (
    select r.card_id, coalesce(r.printing,'') printing, coalesce(r.edition,'') edition, r.id slab_id, r.grader, r.grade,
           r.front, r.value, 0 tier, showcase_rank(r.printing) pr
    from _slab_value_rows(p_uid) r where with_slabs
  ), raw as (
    select i.card_id, coalesce(i.printing,'') printing, coalesce(i.edition,'') edition, null::bigint slab_id, null::text grader,
           null::text grade, null::text front,
           (select e.estimate from price_estimates_cond e where e.card_id = i.card_id and coalesce(e.printing,'') = coalesce(i.printing,'')
              and coalesce(nullif(e.edition,''),'Unlimited') = coalesce(nullif(i.edition,''),'Unlimited') and e.condition = 'NM' limit 1) value,
           1 tier, showcase_rank(i.printing) pr
    from collection_items i where i.user_id = p_uid and i.kind = 'have' and i.qty > 0
  ), allr as (select * from slabs union all select * from raw)
  select card_id, printing, edition, slab_id, grader, grade, front, value,
         (row_number() over (order by tier, pr, value desc nulls last, card_id))::int rk
  from allr
$$;
revoke all on function public._showcase_pool(uuid, boolean) from public, anon, authenticated;

-- What a profile shows: the pins if there are any, otherwise the automatic best (one spot per card).
create or replace function public._showcase_rows(p_uid uuid, with_slabs boolean)
returns table (pos int, card_id text, printing text, edition text, slab_id bigint, grader text, grade text, front text, value numeric, pinned boolean)
language sql stable security definer set search_path = public as $$
  with pool as materialized (select * from _showcase_pool(p_uid, true)),
  pins as (
    select ps.pos::int pos, ps.card_id, ps.printing, ps.edition, ps.slab_id, s.grader, s.grade,
           case when s.psa_status = 'verified' then s.psa_front end front,
           (select p.value from pool p where p.slab_id is not distinct from ps.slab_id and p.card_id = ps.card_id
              and p.printing = ps.printing and p.edition = ps.edition limit 1) value
    from profile_showcase ps left join collection_slabs s on s.id = ps.slab_id
    where ps.user_id = p_uid and (ps.slab_id is null or with_slabs)
  ), auto as (
    select (row_number() over (order by rk))::int pos, card_id, printing, edition, slab_id, grader, grade, front, value
    from (select distinct on (card_id) * from pool where with_slabs or slab_id is null order by card_id, rk) d
    order by rk limit showcase_max()
  )
  select pos, card_id, printing, edition, slab_id, grader, grade, front, value, true from pins
  union all
  select pos, card_id, printing, edition, slab_id, grader, grade, front, value, false from auto
  where not exists (select 1 from profile_showcase where user_id = p_uid)
  order by 1
$$;
revoke all on function public._showcase_rows(uuid, boolean) from public, anon, authenticated;

create or replace function public.shared_showcase(slug text)
returns table (pos int, card_id text, printing text, edition text, grader text, grade text, front text, value numeric, pinned boolean)
language sql stable security definer set search_path = public as $$
  select r.pos, r.card_id, r.printing, r.edition, r.grader, r.grade, r.front, r.value, r.pinned
  from profiles p, _showcase_rows(p.id, p.show_slabs) r
  where p.share_slug = slug and p.sharing
$$;
grant execute on function public.shared_showcase(text) to anon, authenticated;

-- The signed-in member's own showcase (slabs included, whatever their slab privacy) + the pick list for the editor.
create or replace function public.my_showcase()
returns table (pos int, card_id text, printing text, edition text, slab_id bigint, grader text, grade text, front text, value numeric, pinned boolean)
language sql stable security definer set search_path = public as $$
  select * from _showcase_rows(auth.uid(), true) where auth.uid() is not null
$$;
create or replace function public.my_showcase_pool()
returns table (card_id text, printing text, edition text, slab_id bigint, grader text, grade text, value numeric, rk int)
language sql stable security definer set search_path = public as $$
  select card_id, printing, edition, slab_id, grader, grade, value, rk from _showcase_pool(auth.uid(), true)
  where auth.uid() is not null order by rk limit 3000
$$;
revoke all on function public.my_showcase() from public, anon;
revoke all on function public.my_showcase_pool() from public, anon;
grant execute on function public.my_showcase(), public.my_showcase_pool() to authenticated;

-- ---------------------------------------------------------------- old handles forward
create table if not exists public.handle_history (
  old_handle text primary key,            -- lower(handle)
  user_id uuid not null references public.profiles(id) on delete cascade,
  changed_at timestamptz not null default now()
);
alter table public.handle_history enable row level security;   -- no policies: read only through profile_page()

create or replace function public.profiles_log_handle() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.handle is not null and new.handle is distinct from old.handle then
    insert into handle_history (old_handle, user_id, changed_at) values (lower(old.handle), new.id, now())
    on conflict (old_handle) do update set user_id = excluded.user_id, changed_at = excluded.changed_at;
  end if;
  return new;
end $$;
drop trigger if exists profiles_log_handle on public.profiles;
create trigger profiles_log_handle after update of handle on public.profiles for each row execute function public.profiles_log_handle();

-- ---------------------------------------------------------------- share images
create table if not exists public.profile_cards (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  state text not null,                    -- hash of what the images show; changes = redraw
  og_key text,                            -- R2 key, 1200x630 link preview
  story_key text,                         -- R2 key, 1080x1920 Story image
  drawn_at timestamptz not null default now()
);
alter table public.profile_cards enable row level security;   -- service key only (pipeline) + profile_page()

-- Everything the share-image job needs, one row per sharing member. state changes whenever the picture would.
create or replace function public.profile_card_jobs(only_user uuid default null)
returns table (user_id uuid, slug text, handle text, title text, badge text, fav_character text, cards int, copies int,
               foils int, slabs int, showcase jsonb, state text, drawn_state text, og_key text, story_key text)
language sql stable security definer set search_path = public as $$
  with base as (
    select p.id, p.share_slug, p.handle, p.title, p.fav_character, p.show_slabs,
      case when m.active and (m.until is null or m.until > now()) then case when m.founding then 'founding' else 'premium' end end badge,
      (select count(distinct i.card_id) from collection_items i where i.user_id = p.id and i.kind = 'have' and i.qty > 0)::int cards,
      (select coalesce(sum(i.qty),0) from collection_items i where i.user_id = p.id and i.kind = 'have')::int copies,
      (select coalesce(sum(i.qty),0) from collection_items i where i.user_id = p.id and i.kind = 'have'
         and coalesce(i.printing,'') not in ('','Normal','Starter (no foil)'))::int foils,
      case when p.show_slabs then (select count(*) from collection_slabs s where s.user_id = p.id) else 0 end::int slabs,
      (select coalesce(jsonb_agg(jsonb_build_object('card_id', r.card_id, 'printing', r.printing, 'edition', r.edition,
                 'grader', r.grader, 'grade', r.grade, 'front', r.front) order by r.pos), '[]'::jsonb)
         from _showcase_rows(p.id, p.show_slabs) r) showcase
    from profiles p left join memberships m on m.user_id = p.id
    where p.sharing and p.share_slug is not null and (only_user is null or p.id = only_user)
  )
  select b.id, b.share_slug, b.handle, b.title, b.badge, b.fav_character, b.cards, b.copies, b.foils, b.slabs, b.showcase,
         md5(concat_ws('|', 'v1', b.handle, b.title, b.badge, b.fav_character, b.cards, b.foils, b.slabs, b.showcase::text)),
         pc.state, pc.og_key, pc.story_key
  from base b left join profile_cards pc on pc.user_id = b.id
$$;
revoke all on function public.profile_card_jobs(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- jonin.cards/@handle
-- status: 'ok' | 'private' | 'moved' (redirect_to = new handle) | 'missing'
create or replace function public.profile_page(h text)
returns table (status text, handle text, slug text, title text, cards int, slabs int, og_key text, story_key text, redirect_to text)
language plpgsql stable security definer set search_path = public as $$
declare p profiles; hh handle_history;
begin
  select * into p from profiles where lower(profiles.handle) = lower(h);
  if not found then
    select * into hh from handle_history where old_handle = lower(h)
      and changed_at > now() - make_interval(days => handle_forward_days());
    if found then
      return query select 'moved'::text, pr.handle, null::text, null::text, null::int, null::int, null::text, null::text, pr.handle
        from profiles pr where pr.id = hh.user_id;
      if found then return; end if;
    end if;
    return query select 'missing'::text, null::text, null::text, null::text, null::int, null::int, null::text, null::text, null::text;
    return;
  end if;
  if not coalesce(p.sharing, false) then
    return query select 'private'::text, p.handle, null::text, null::text, null::int, null::int, null::text, null::text, null::text;
    return;
  end if;
  return query select 'ok'::text, p.handle, p.share_slug, p.title,
    (select count(distinct i.card_id) from collection_items i where i.user_id = p.id and i.kind = 'have' and i.qty > 0)::int,
    case when p.show_slabs then (select count(*) from collection_slabs s where s.user_id = p.id)::int else 0 end,
    pc.og_key, pc.story_key, null::text
    from (select 1) one left join profile_cards pc on pc.user_id = p.id;
end $$;
grant execute on function public.profile_page(text) to anon, authenticated;

-- My own share-image keys (for the Share panel's Story download).
create or replace function public.my_profile_card()
returns table (og_key text, story_key text, drawn_at timestamptz, current boolean)
language sql stable security definer set search_path = public as $$
  select pc.og_key, pc.story_key, pc.drawn_at,
         pc.state = (select j.state from profile_card_jobs(auth.uid()) j)
  from profile_cards pc where pc.user_id = auth.uid()
$$;
revoke all on function public.my_profile_card() from public, anon;
grant execute on function public.my_profile_card() to authenticated;
