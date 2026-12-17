-- Share image styles (David, Dec 17 2026). Members pick A / B / C in the Share panel; their Story download and their
-- jonin.cards/@handle link preview both use it. Never picked = B ("Sumi + shu").
--   A  New-sale look  (blurred foil art, Baloo 2 + Barlow Condensed capitals, vermilion)
--   B  Sumi + shu     (ink black, vermilion frame and seal, Shippori Mincho name)
--   C  Hero foil      (the member's first showcase pick big, the rest in a strip)
-- pipeline/profile_cards.py draws all three whenever what they show changes, so switching style is instant.
alter table public.profiles add column if not exists share_style text not null default 'B';
do $$ begin
  alter table public.profiles add constraint profiles_share_style_chk check (share_style in ('A', 'B', 'C'));
exception when duplicate_object then null; end $$;

-- {"A": {"og": key, "story": key}, "B": {...}, "C": {...}}  (og_key / story_key stay = style B, for anything older)
alter table public.profile_cards add column if not exists keys jsonb;

-- Same as db/128 plus 'v3' in the state hash (everyone redraws once, in the new styles) and the keys.
drop function if exists public.profile_card_jobs(uuid);
create function public.profile_card_jobs(only_user uuid default null)
returns table (user_id uuid, slug text, handle text, title text, badge text, fav_character text, cards int, copies int,
               foils int, slabs int, showcase jsonb, state text, drawn_state text, og_key text, story_key text, keys jsonb)
language sql stable security definer set search_path = public as $$
  with base as (
    select p.id, p.share_slug, p.handle, p.title, p.fav_character, p.show_slabs,
      case when m.active and (m.until is null or m.until > now()) then case when m.founding then 'founding' else 'premium' end end badge,
      (select count(distinct i.card_id) from collection_items i where i.user_id = p.id and i.kind = 'have' and i.qty > 0)::int cards,
      (select coalesce(sum(i.qty),0) from collection_items i where i.user_id = p.id and i.kind = 'have')::int copies,
      (select coalesce(sum(i.qty),0) from collection_items i where i.user_id = p.id and i.kind = 'have'
         and coalesce(i.printing,'') ~* 'foil|Super Rare|Gold|Full art')::int foils,
      case when p.show_slabs then (select count(*) from collection_slabs s where s.user_id = p.id) else 0 end::int slabs,
      (select coalesce(jsonb_agg(jsonb_build_object('card_id', r.card_id, 'printing', r.printing, 'edition', r.edition,
                 'grader', r.grader, 'grade', r.grade, 'front', r.front) order by r.pos), '[]'::jsonb)
         from _showcase_rows(p.id, p.show_slabs) r) showcase
    from profiles p left join memberships m on m.user_id = p.id
    where p.sharing and p.share_slug is not null and (only_user is null or p.id = only_user)
  )
  select b.id, b.share_slug, b.handle, b.title, b.badge, b.fav_character, b.cards, b.copies, b.foils, b.slabs, b.showcase,
         md5(concat_ws('|', 'v3', b.handle, b.title, b.badge, b.fav_character, b.cards, b.foils, b.slabs, b.showcase::text)),
         pc.state, pc.og_key, pc.story_key, pc.keys
  from base b left join profile_cards pc on pc.user_id = b.id
$$;
revoke all on function public.profile_card_jobs(uuid) from public, anon, authenticated;

-- jonin.cards/@handle: og_key / story_key are now the member's chosen style.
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
    coalesce(pc.keys -> p.share_style ->> 'og', pc.og_key), coalesce(pc.keys -> p.share_style ->> 'story', pc.story_key), null::text
    from (select 1) one left join profile_cards pc on pc.user_id = p.id;
end $$;
grant execute on function public.profile_page(text) to anon, authenticated;

-- Share panel: chosen style's keys + all three (for the style picker's previews).
drop function if exists public.my_profile_card();
create function public.my_profile_card()
returns table (og_key text, story_key text, drawn_at timestamptz, current boolean, style text, keys jsonb)
language sql stable security definer set search_path = public as $$
  select coalesce(pc.keys -> p.share_style ->> 'og', pc.og_key), coalesce(pc.keys -> p.share_style ->> 'story', pc.story_key),
         pc.drawn_at, pc.state = (select j.state from profile_card_jobs(auth.uid()) j), p.share_style, pc.keys
  from profile_cards pc join profiles p on p.id = pc.user_id where pc.user_id = auth.uid()
$$;
revoke all on function public.my_profile_card() from public, anon;
grant execute on function public.my_profile_card() to authenticated;
