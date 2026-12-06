-- Featured slabs ↔ member profiles (David, Dec 6 2026; applied live).
-- 1) featured_slabs_live also returns profile_url (/u/<share_slug>/) when the vendor's linked jonin.cards account has a public profile.
-- 2) vendor_add_slab's "waiting for you" email now points at Jonin Hub → Featured slabs instead of /admin/.
create or replace function public.featured_slabs_live(p_card_id text default null)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', f.id, 'card_id', f.card_id, 'name', c.name, 'number', c.number, 'set_id', c.set_id,
    'grader', f.grader, 'grade', f.grade, 'price', f.price, 'photo_url', f.photo_url, 'verified', f.psa_verified,
    'vendor_name', coalesce(v.name, f.vendor_name),
    'contact_kind', coalesce(v.contact_kind, 'instagram'),
    'contact_label', coalesce(case v.contact_kind when 'instagram' then '@' || v.contact when 'whatnot' then '@' || v.contact
                                                 when 'website' then regexp_replace(v.contact, '^https://(www\.)?([^/]+).*$', '\2') end,
                              '@' || f.vendor_ig),
    'contact_url', coalesce(featured_contact_url(v.contact_kind, v.contact), featured_contact_url('instagram', f.vendor_ig)),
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

do $$ declare d text; begin
  d := pg_get_functiondef('public.vendor_add_slab(text,text,text,text,numeric,text,text)'::regprocedure);
  d := replace(d, 'Approve or reject it: https://jonin.cards/admin/#fsl', 'Approve or reject it in Jonin Hub → Featured slabs: https://claude.ai/artifact/Ay7MPQfKNGMbU7xRVB6ucg#fslabs');
  execute d;
end $$;
