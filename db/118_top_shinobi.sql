-- Applied to Supabase on 2026-12-12 (migration top_shinobi). Kept here as the record.
-- "#1 Shinobi" (David, 2026-12-12): whoever is #1 on the scroll leaderboard wears an automatic "#1 Shinobi" title.
--   It moves the moment someone passes them. Ties for #1 share it (same as the leaderboard's shared places).
--   Shown next to any custom title (both pills), on the leaderboard, the public profile and the header profile button.
--   Same pool as scroll_leaderboard: members with profile sharing on and at least 1 scroll.

create or replace function public.top_shinobi_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  with s as (
    select p.id, (public.user_xp(p.id)->>'xp')::int xp
    from public.profiles p
    where p.sharing
  )
  select id from s where xp > 0 and xp = (select max(xp) from s)
$$;
revoke all on function public.top_shinobi_ids() from public, anon;

-- my_xp: + top (feeds the header profile button)
create or replace function public.my_xp()
returns jsonb language sql stable security definer set search_path = public as $$
  select public.user_xp(auth.uid())
         || jsonb_build_object('top', auth.uid() is not null and auth.uid() in (select public.top_shinobi_ids()))
$$;

-- shared_profile: + top (public profile page)
drop function if exists public.shared_profile(text);
create function public.shared_profile(slug text)
returns table(handle text, instagram text, fav_character text, avatar text, badge text, show_slabs boolean,
              joined timestamptz, rank text, xp integer, title text, top boolean)
language sql stable security definer set search_path = public as $$
  select p.handle, p.instagram, p.fav_character, p.avatar,
    case when m.active and (m.until is null or m.until > now()) then case when m.founding then 'founding' else 'premium' end end,
    p.show_slabs, p.created_at, x->>'rank', (x->>'xp')::int, p.title,
    p.id in (select public.top_shinobi_ids())
  from public.profiles p
  left join public.memberships m on m.user_id = p.id
  cross join lateral (select public.user_xp(p.id) x) xx
  where p.share_slug = slug and p.sharing
$$;
revoke all on function public.shared_profile(text) from public;
grant execute on function public.shared_profile(text) to anon, authenticated;
