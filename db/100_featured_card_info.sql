-- Basic card info on the featured slab preview (David, Dec 6 2026).
-- featured_slabs_live also returns the card's set (name, kind, release), rarity, character and the printings /
-- editions the card comes in, so the big slab preview can show Set, Rarity, Card #, Character, Printing and Edition.
-- Printing/edition of the slab itself still comes from the slab's note (e.g. "1st Edition · Diamond foil"); when the
-- card only exists in one printing or edition, the preview fills that in on its own.
-- Every row in that box is a link (rarity_code feeds the homepage filter #rars=<code>).

create or replace function public.featured_slabs_live(p_card_id text default null)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', f.id, 'card_id', f.card_id, 'name', c.name, 'number', c.number, 'set_id', c.set_id,
    'set_name', s.name, 'set_kind', s.kind, 'set_released', s.released,
    'rarity', c.rarity, 'rarity_code', c.rarity_code, 'character', c.character, 'printings', c.printings, 'editions', c.editions,
    'grader', f.grader, 'grade', f.grade, 'price', f.price, 'photo_url', f.photo_url, 'verified', f.psa_verified,
    'pop', f.pop, 'pop_higher', f.pop_higher,
    'vendor_name', coalesce(v.name, f.vendor_name),
    'vendor_avatar', v.avatar_url,
    'contact_kind', coalesce(v.contact_kind, 'instagram'),
    'contact_label', coalesce(case v.contact_kind when 'instagram' then '@' || v.contact when 'whatnot' then '@' || v.contact
                                                 when 'website' then regexp_replace(v.contact, '^https://(www\.)?([^/]+).*$', '\2') end,
                              '@' || f.vendor_ig),
    'contact_url', coalesce(featured_contact_url(v.contact_kind, v.contact), featured_contact_url('instagram', f.vendor_ig)),
    'vendor_link', coalesce(featured_profile_url(v.contact_kind, v.contact), case when f.vendor_ig is not null then featured_profile_url('instagram', f.vendor_ig) end),
    'profile_url', case when p.sharing and p.share_slug is not null then '/u/' || p.share_slug || '/' end,
    'vendor_ig', coalesce(f.vendor_ig, ''), 'note', f.note, 'added', f.created_at)
    order by f.sort, f.created_at desc), '[]'::jsonb)
  from featured_slabs f join cards c on c.id = f.card_id
  left join sets s on s.id = c.set_id
  left join featured_vendors v on v.id = f.vendor_id
  left join profiles p on p.id = v.user_id
  where f.status = 'live' and f.active and not f.sold and f.expires_at > now()
    and (v.id is null or v.active)
    and (p_card_id is null or f.card_id = p_card_id);
$$;
grant execute on function public.featured_slabs_live(text) to anon, authenticated;
