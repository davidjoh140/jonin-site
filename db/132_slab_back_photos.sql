-- Back photos for slab listings (David, Dec 17 2026).
-- PSA's new API (developer.collectors.com) sends front AND back photos in the same answer, labelled imageSide 'Back'.
-- psa-lookup only read the old labels, so psa_certs.back stayed empty even though the full answer was saved in info.raw.
-- This fills the backs in from what's already saved (no PSA calls), and lets sellers add a back photo for other slabs.
--   featured_slabs.back_url: a back photo uploaded by the seller or in the Hub (optional)
--   featured_slab_json 'back_url': the uploaded one, else PSA's back for a PSA-verified slab
--   set_my_listing_back(id, url): a member sets or clears the back photo on their own listing

alter table public.featured_slabs add column if not exists back_url text;

-- PSA backs from the saved answers ("Original" size, like the fronts).
update public.psa_certs pc set back = x.url
from (
  select c.cert, (select d->>'imageUrl' from jsonb_array_elements(c.info->'raw'->'imageDetails') d
                  where d->>'imageSide' = 'Back' and coalesce(d->>'imageSize', 'Original') = 'Original' limit 1) url
  from public.psa_certs c
  where c.back is null and jsonb_typeof(c.info->'raw'->'imageDetails') = 'array'
) x
where pc.cert = x.cert and x.url ~ '^https://';

update public.collection_slabs s set psa_back = pc.back
from public.psa_certs pc
where s.psa_back is null and s.psa_status = 'verified' and pc.cert = s.cert and pc.status = 'ok' and pc.back is not null;

create or replace function public.featured_slab_json(f featured_slabs)
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select jsonb_build_object(
    'id', f.id, 'card_id', f.card_id, 'name', c.name, 'number', c.number, 'set_id', c.set_id,
    'set_name', s.name, 'set_kind', s.kind, 'set_released', s.released,
    'rarity', c.rarity, 'rarity_code', c.rarity_code, 'character', c.character, 'printings', c.printings, 'editions', c.editions,
    'grader', f.grader, 'grade', f.grade, 'price', f.price, 'photo_url', f.photo_url, 'verified', f.psa_verified,
    'back_url', coalesce(f.back_url, case when f.grader = 'PSA' and f.psa_verified then coalesce(cs.psa_back, pc.back) end),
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
    left join psa_certs pc on pc.cert = f.cert and pc.status = 'ok'
  where c.id = f.card_id;
$function$;

-- A member's own listings: include the back photo so Manage can show it.
create or replace function public.my_listings()
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select jsonb_build_object(
    'verified', p.seller_verified,
    'contact_kind', seller_contact_kind(p), 'contact', seller_contact(p),
    'contact_url', featured_contact_url(seller_contact_kind(p), seller_contact(p)),
    'listings', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'slab_id', f.collection_slab_id, 'card_id', f.card_id,
        'status', f.status, 'price', f.price, 'note', f.note, 'sold', f.sold, 'sold_price', f.sold_price, 'active', f.active,
        'ended', f.ended, 'expires_at', f.expires_at, 'review_note', f.review_note, 'created_at', f.created_at,
        'back_url', f.back_url, 'psa_back', featured_slab_json(f)->>'back_url',
        'live', f.status = 'live' and f.active and not f.sold and f.expires_at > now(),
        'clicks', (select count(*) from site_events e where e.kind = 'featured-slab-click' and e.term = f.id::text))
      order by f.created_at desc), '[]'::jsonb) from featured_slabs f where f.user_id = p.id))
  from profiles p where p.id = auth.uid();
$function$;

-- Set (or clear with null) the back photo on your own listing. Photos must be your own uploads in the featured-slabs bucket.
create or replace function public.set_my_listing_back(p_id bigint, p_url text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare f featured_slabs;
begin
  select * into f from featured_slabs where id = p_id and user_id = auth.uid();
  if auth.uid() is null or f.id is null then raise exception 'Not your listing.'; end if;
  if f.sold or not f.active then raise exception 'This listing has ended.'; end if;
  if nullif(p_url, '') is not null and p_url !~ ('^https://cfzpayanhvvqtkuqfgof\.supabase\.co/storage/v1/object/public/featured-slabs/u' || auth.uid()::text || '/') then
    raise exception 'Upload the photo first.';
  end if;
  update featured_slabs set back_url = nullif(p_url, '') where id = p_id;
end $$;
revoke all on function public.set_my_listing_back(bigint, text) from public, anon;
grant execute on function public.set_my_listing_back(bigint, text) to authenticated;
