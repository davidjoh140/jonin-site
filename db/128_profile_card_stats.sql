-- Share-image stats match the profile page (David, Dec 17 2026): foil copies use the page's rule
-- (isFoilP in home.js: printing contains foil / Super Rare / Gold / Full art). 'v2' in the state hash redraws everyone once.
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
         and coalesce(i.printing,'') ~* 'foil|Super Rare|Gold|Full art')::int foils,
      case when p.show_slabs then (select count(*) from collection_slabs s where s.user_id = p.id) else 0 end::int slabs,
      (select coalesce(jsonb_agg(jsonb_build_object('card_id', r.card_id, 'printing', r.printing, 'edition', r.edition,
                 'grader', r.grader, 'grade', r.grade, 'front', r.front) order by r.pos), '[]'::jsonb)
         from _showcase_rows(p.id, p.show_slabs) r) showcase
    from profiles p left join memberships m on m.user_id = p.id
    where p.sharing and p.share_slug is not null and (only_user is null or p.id = only_user)
  )
  select b.id, b.share_slug, b.handle, b.title, b.badge, b.fav_character, b.cards, b.copies, b.foils, b.slabs, b.showcase,
         md5(concat_ws('|', 'v2', b.handle, b.title, b.badge, b.fav_character, b.cards, b.foils, b.slabs, b.showcase::text)),
         pc.state, pc.og_key, pc.story_key
  from base b left join profile_cards pc on pc.user_id = b.id
$$;
revoke all on function public.profile_card_jobs(uuid) from public, anon, authenticated;
