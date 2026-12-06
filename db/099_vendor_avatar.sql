-- Vendor profile pictures on featured slabs (David, Dec 6 2026).
-- David uploads each vendor's profile picture in /admin/ → Featured slabs → Vendors (Instagram photo links expire,
-- so the picture is stored in our own featured-slabs bucket under avatars/). On the slab preview and slab cards the
-- picture and @handle link to the vendor's profile (instagram.com/<handle>, their Whatnot page or their website);
-- the "Message to buy" button still opens the DM.

alter table public.featured_vendors add column if not exists avatar_url text;
alter table public.featured_vendors drop constraint if exists featured_vendors_avatar_url_check;
alter table public.featured_vendors add constraint featured_vendors_avatar_url_check
  check (avatar_url is null or avatar_url like 'https://cfzpayanhvvqtkuqfgof.supabase.co/storage/v1/object/public/featured-slabs/%');

-- Profile page (not the DM link): where the picture and @handle go.
create or replace function public.featured_profile_url(p_kind text, p_contact text)
returns text language sql immutable as $$
  select case p_kind
    when 'instagram' then 'https://www.instagram.com/' || regexp_replace(coalesce(p_contact, ''), '[^A-Za-z0-9._]', '', 'g') || '/'
    when 'whatnot' then 'https://www.whatnot.com/user/' || regexp_replace(coalesce(p_contact, ''), '[^A-Za-z0-9._-]', '', 'g')
    else case when p_contact ~ '^https://' then p_contact end end
$$;

create or replace function public.featured_slabs_live(p_card_id text default null)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', f.id, 'card_id', f.card_id, 'name', c.name, 'number', c.number, 'set_id', c.set_id,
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
  left join featured_vendors v on v.id = f.vendor_id
  left join profiles p on p.id = v.user_id
  where f.status = 'live' and f.active and not f.sold and f.expires_at > now()
    and (v.id is null or v.active)
    and (p_card_id is null or f.card_id = p_card_id);
$$;
-- admin_featured_slabs() returns to_jsonb(v), so it already includes avatar_url.
