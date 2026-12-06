-- PSA pop on featured slabs (David, Dec 6 2026; applied live). Hand-entered for now (PSA's API still refuses Jonin):
-- pop = how many at this slab's grade, pop_higher = how many graded higher (empty = not known; a 10 has none higher).
alter table public.featured_slabs add column if not exists pop integer check (pop is null or pop >= 0),
  add column if not exists pop_higher integer check (pop_higher is null or pop_higher >= 0);

create or replace function public.featured_slabs_live(p_card_id text default null)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', f.id, 'card_id', f.card_id, 'name', c.name, 'number', c.number, 'set_id', c.set_id,
    'grader', f.grader, 'grade', f.grade, 'price', f.price, 'photo_url', f.photo_url, 'verified', f.psa_verified,
    'pop', f.pop, 'pop_higher', f.pop_higher,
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

-- Vendors can send pop with a slab (optional). Old 7-argument version replaced; callers use named arguments.
drop function if exists public.vendor_add_slab(text, text, text, text, numeric, text, text);
create or replace function public.vendor_add_slab(p_card_id text, p_grader text, p_grade text, p_cert text,
  p_price numeric, p_photo_url text, p_note text, p_pop integer default null, p_pop_higher integer default null) returns bigint
language plpgsql security definer set search_path to 'public' as $$
declare vid bigint; v featured_vendors; pc psa_certs; v_cert text; new_id bigint; ok boolean := false; cname text;
begin
  vid := my_vendor_id();
  if vid is null then raise exception 'Only invited vendors can list slabs.'; end if;
  select * into v from featured_vendors where id = vid;
  if not exists (select 1 from cards where id = p_card_id) then raise exception 'Pick the card from the list.'; end if;
  v_cert := nullif(regexp_replace(coalesce(p_cert, ''), '\D', '', 'g'), '');
  if coalesce(p_grader, 'PSA') = 'PSA' and v_cert is not null then
    select * into pc from psa_certs where psa_certs.cert = v_cert and status = 'ok';
    ok := pc.cert is not null and pc.card_id = p_card_id;
  end if;
  if p_price is not null and p_price <= 0 then raise exception 'Price must be above 0 (leave it empty for "Ask").'; end if;
  if coalesce(p_pop, 0) < 0 or coalesce(p_pop_higher, 0) < 0 then raise exception 'Pop can''t be negative.'; end if;
  insert into featured_slabs (card_id, grader, grade, cert, price, photo_url, note, vendor_id, status, psa_verified, submitted_by, active, pop, pop_higher)
  values (p_card_id, coalesce(nullif(p_grader, ''), 'PSA'),
          coalesce(case when ok then pc.grade end, nullif(trim(coalesce(p_grade, '')), ''), ''),
          v_cert, p_price,
          coalesce(nullif(p_photo_url, ''), case when ok then pc.front end),
          left(nullif(trim(coalesce(p_note, '')), ''), 90), vid, 'pending', ok, auth.uid(), true, p_pop, p_pop_higher)
  returning id into new_id;
  if (select photo_url from featured_slabs where id = new_id) is null then
    raise exception 'Add a slab photo (or a PSA cert so we can use PSA''s photo).';
  end if;
  select name || ' ' || number into cname from cards where id = p_card_id;
  insert into email_outbox (subject, body_text)
  values ('Featured slab waiting for you: ' || v.name || ' · ' || cname,
          v.name || ' sent a slab to feature on jonin.cards:' || chr(10) || chr(10) ||
          cname || ' · ' || coalesce(nullif(p_grader, ''), 'PSA') || ' ' || coalesce(case when ok then pc.grade end, p_grade, '') ||
          ' · ' || coalesce('$' || p_price::text, 'Ask') || coalesce(' · pop ' || p_pop::text, '') ||
          case when ok then ' · PSA cert verified' else '' end || chr(10) || chr(10) ||
          'Approve or reject it in Jonin Hub → Featured slabs: https://claude.ai/artifact/Ay7MPQfKNGMbU7xRVB6ucg#fslabs');
  return new_id;
end $$;
revoke execute on function public.vendor_add_slab(text, text, text, text, numeric, text, text, integer, integer) from public, anon;
grant execute on function public.vendor_add_slab(text, text, text, text, numeric, text, text, integer, integer) to authenticated;

update public.featured_slabs set pop = 2, pop_higher = 0 where card_id = '3:N-119' and cert = '151765305';
update public.featured_slabs set pop = 3, pop_higher = 0 where card_id = 'TP4:N-1338' and cert = '102605506';
