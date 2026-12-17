-- Seller shops + For Sale filters (David, Dec 17 2026).
-- Every seller with slabs on Jonin gets a shop page at jonin.cards/shop/<slug>/ they can put in their Instagram bio.
-- PLACEHOLDER slug rule: the seller's Instagram handle when Instagram is how buyers reach them, otherwise their Jonin
-- username; hand-added vendor rows (no member account) use their vendor_ig. Lowercase, only a-z 0-9 . _ -
-- Additive only: featured_slab_json gains shop_slug, printing, edition (from the member's collection slab).
-- The site works without this (featured-slabs.js works the slug out the same way and reads printing/edition from the
-- slab's note); with it, slabs listed from a collection with no note still filter by foil type and edition.

create or replace function public.seller_shop_slug(p profiles, f featured_slabs) returns text
language sql stable set search_path to 'public' as $$
  select nullif(lower(regexp_replace(coalesce(
    case when p.id is not null and seller_contact_kind(p) = 'instagram' then seller_contact(p) end,
    p.handle, f.vendor_ig, f.vendor_name), '[^A-Za-z0-9._-]', '', 'g')), '')
$$;

create or replace function public.featured_slab_json(f featured_slabs)
 returns jsonb language sql stable security definer set search_path to 'public'
as $function$
  select jsonb_build_object(
    'id', f.id, 'card_id', f.card_id, 'name', c.name, 'number', c.number, 'set_id', c.set_id,
    'set_name', s.name, 'set_kind', s.kind, 'set_released', s.released,
    'rarity', c.rarity, 'rarity_code', c.rarity_code, 'character', c.character, 'printings', c.printings, 'editions', c.editions,
    'grader', f.grader, 'grade', f.grade, 'price', f.price, 'photo_url', f.photo_url, 'verified', f.psa_verified,
    'pop', f.pop, 'pop_higher', f.pop_higher,
    'vendor_name', coalesce(p.handle, f.vendor_name, 'Seller'),
    'vendor_title', p.title,
    'vendor_avatar', coalesce(p.sell_avatar_url, f.vendor_avatar),
    'seller_verified', case when f.user_id is null then true else coalesce(p.seller_verified, false) end,
    'contact_kind', coalesce(seller_contact_kind(p), 'instagram'),
    'contact_label', case coalesce(seller_contact_kind(p), 'instagram')
                       when 'website' then regexp_replace(seller_contact(p), '^https://(www\.)?([^/]+).*$', '\2')
                       else '@' || coalesce(seller_contact(p), f.vendor_ig) end,
    'contact_url', case when p.id is not null then featured_contact_url(seller_contact_kind(p), seller_contact(p))
                        else featured_contact_url('instagram', f.vendor_ig) end,
    'vendor_link', case when p.id is not null then featured_profile_url(seller_contact_kind(p), seller_contact(p))
                        when f.vendor_ig is not null then featured_profile_url('instagram', f.vendor_ig) end,
    'profile_url', case when p.sharing and p.share_slug is not null then '/u/' || p.share_slug || '/' end,
    'vendor_ig', coalesce(f.vendor_ig, ''), 'note', f.note, 'added', coalesce(f.approved_at, f.created_at),
    'sold', f.sold, 'sold_price', f.sold_price, 'sold_at', f.sold_at,
    'shop_slug', seller_shop_slug(p, f), 'printing', cs.printing, 'edition', cs.edition)
  from cards c left join sets s on s.id = c.set_id left join profiles p on p.id = f.user_id
    left join collection_slabs cs on cs.id = f.collection_slab_id
  where c.id = f.card_id;
$function$;
