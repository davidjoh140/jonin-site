-- Slabs for sale from collections (David, Dec 6 2026). Replaces the invited-vendor setup (db/095, db/097, db/099).
--   * Any signed-in member can list a slab from their collection ("List for sale"). Every listing waits for David's
--     approval in Jonin Hub → Featured slabs. Verified sellers (profiles.seller_verified, set only by David) land in his
--     main queue; unverified sellers land in a separate queue grouped by person so he can check them first.
--   * No per-seller limit. Listings stay up 30 days after approval (PLACEHOLDER), then the owner renews.
--   * Sellers need a contact (Instagram / Whatnot / website) on their profile before listing (PLACEHOLDER rule).
--   * Owner "sold" or "take down" just ends the listing (ended = 'sold_elsewhere' / 'removed'). Only David marks a sale
--     "Sold through Jonin" (sold = true), which shows it in the Sold tab and adds a Private sale to his price review.
--   * Sellers without a Jonin account (added by hand by David) keep using vendor_name / vendor_ig / vendor_avatar.
--   featured_vendors is no longer used (kept for history).

-- 1) Profiles: seller fields. seller_verified and sell_avatar_url can only be changed by David (admin or SQL from the Hub).
alter table public.profiles
  add column if not exists seller_verified boolean not null default false,
  add column if not exists seller_verified_at timestamptz,
  add column if not exists sell_contact_kind text check (sell_contact_kind in ('instagram', 'whatnot', 'website')),
  add column if not exists sell_contact text,
  add column if not exists sell_avatar_url text;

create or replace function public.profiles_guard_seller() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.seller_verified := false; new.seller_verified_at := null; new.sell_avatar_url := null;
    else
      new.seller_verified := old.seller_verified; new.seller_verified_at := old.seller_verified_at; new.sell_avatar_url := old.sell_avatar_url;
    end if;
  elsif tg_op = 'UPDATE' and new.seller_verified and not old.seller_verified then
    new.seller_verified_at := now();
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard_seller on public.profiles;
create trigger profiles_guard_seller before insert or update on public.profiles
  for each row execute function public.profiles_guard_seller();

-- 2) Listings link to the member and the collection slab.
alter table public.featured_slabs
  add column if not exists user_id uuid references auth.users(id) on delete set null,
  add column if not exists collection_slab_id bigint references public.collection_slabs(id) on delete set null,
  add column if not exists ended text check (ended in ('removed', 'sold_elsewhere')),
  add column if not exists vendor_avatar text,
  add column if not exists approved_at timestamptz;
create unique index if not exists featured_slabs_one_open on public.featured_slabs (collection_slab_id)
  where collection_slab_id is not null and not sold and active and status in ('pending', 'live');

-- No more per-vendor limit or vendor lookups.
drop trigger if exists featured_slab_limit on public.featured_slabs;
drop trigger if exists featured_slab_vendor_fill on public.featured_slabs;
drop function if exists public.featured_slab_limit();
drop function if exists public.featured_slab_vendor_fill();

-- Deleting a slab from your collection takes its open listing down.
create or replace function public.collection_slab_unlist() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  update featured_slabs set active = false, ended = 'removed'
   where collection_slab_id = old.id and not sold and active;
  return old;
end $$;
drop trigger if exists collection_slab_unlist on public.collection_slabs;
create trigger collection_slab_unlist before delete on public.collection_slabs
  for each row execute function public.collection_slab_unlist();

-- 3) Seller contact helpers.
create or replace function public.seller_contact_kind(p profiles) returns text language sql stable as $$
  select case when p.sell_contact is not null then p.sell_contact_kind when nullif(p.instagram, '') is not null then 'instagram' end $$;
create or replace function public.seller_contact(p profiles) returns text language sql stable as $$
  select coalesce(p.sell_contact, nullif(regexp_replace(coalesce(p.instagram, ''), '^@', ''), '')) $$;

create or replace function public.set_sell_contact(p_kind text, p_contact text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare c text := trim(coalesce(p_contact, ''));
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if p_kind not in ('instagram', 'whatnot', 'website') then raise exception 'Pick Instagram, Whatnot or website.'; end if;
  if p_kind = 'website' then
    if c !~ '^https://[^ ]+\.[^ ]+$' then raise exception 'Website links need to start with https://'; end if;
  else
    c := regexp_replace(c, '^@', '');
    c := regexp_replace(c, '^https?://(www\.)?(instagram\.com|whatnot\.com/user)/', '', 'i');
    c := regexp_replace(c, '[/?#].*$', '');
    if c !~ '^[A-Za-z0-9._-]{1,40}$' then raise exception 'That doesn''t look like a handle.'; end if;
  end if;
  update profiles set sell_contact_kind = p_kind, sell_contact = c where id = auth.uid();
  return jsonb_build_object('kind', p_kind, 'contact', c, 'url', featured_contact_url(p_kind, c));
end $$;

-- 4) Member side: my listings, list a slab, act on a listing.
create or replace function public.my_listings() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'verified', p.seller_verified,
    'contact_kind', seller_contact_kind(p), 'contact', seller_contact(p),
    'contact_url', featured_contact_url(seller_contact_kind(p), seller_contact(p)),
    'listings', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'slab_id', f.collection_slab_id, 'card_id', f.card_id,
        'status', f.status, 'price', f.price, 'note', f.note, 'sold', f.sold, 'sold_price', f.sold_price, 'active', f.active,
        'ended', f.ended, 'expires_at', f.expires_at, 'review_note', f.review_note, 'created_at', f.created_at,
        'live', f.status = 'live' and f.active and not f.sold and f.expires_at > now(),
        'clicks', (select count(*) from site_events e where e.kind = 'featured-slab-click' and e.term = f.id::text))
      order by f.created_at desc), '[]'::jsonb) from featured_slabs f where f.user_id = p.id))
  from profiles p where p.id = auth.uid();
$$;

create or replace function public.list_my_slab(p_slab bigint, p_price numeric, p_note text default null, p_photo_url text default null,
  p_pop integer default null, p_pop_higher integer default null) returns bigint
language plpgsql security definer set search_path to 'public' as $$
declare s collection_slabs; p profiles; new_id bigint; cname text; photo text; ok boolean;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  select * into s from collection_slabs where id = p_slab and user_id = auth.uid();
  if s.id is null then raise exception 'That slab isn''t in your collection.'; end if;
  select * into p from profiles where id = auth.uid();
  if seller_contact(p) is null then raise exception 'Add how buyers can reach you first (Instagram, Whatnot or website).'; end if;
  if exists (select 1 from featured_slabs where collection_slab_id = s.id and not sold and active and status in ('pending', 'live')) then
    raise exception 'This slab is already listed.'; end if;
  if p_price is not null and p_price <= 0 then raise exception 'Price must be above 0 (leave it empty for "Make offer").'; end if;
  if coalesce(p_pop, 0) < 0 or coalesce(p_pop_higher, 0) < 0 then raise exception 'Pop can''t be negative.'; end if;
  photo := coalesce(case when s.psa_front ~ '^https://' then s.psa_front end,
                    case when p_photo_url ~ ('^https://cfzpayanhvvqtkuqfgof\.supabase\.co/storage/v1/object/public/featured-slabs/u' || auth.uid()::text || '/') then p_photo_url end);
  if photo is null then raise exception 'Add a photo of the front of the slab.'; end if;
  ok := coalesce(s.psa_status = 'verified', false);
  insert into featured_slabs (card_id, grader, grade, cert, price, photo_url, note, status, psa_verified, submitted_by, user_id,
                              collection_slab_id, active, pop, pop_higher, expires_at)
  values (s.card_id, s.grader, s.grade, s.cert, p_price, photo,
          left(coalesce(nullif(trim(coalesce(p_note, '')), ''),
                        nullif(concat_ws(' · ', nullif(s.edition, ''), case when s.printing <> 'Normal' then s.printing end), '')), 90),
          'pending', ok, auth.uid(), auth.uid(), s.id, true, p_pop, p_pop_higher, now() + interval '30 days')
  returning id into new_id;
  select name || ' ' || number into cname from cards where id = s.card_id;
  insert into email_outbox (subject, body_text)
  values ('Slab listing waiting for you: ' || coalesce(p.handle, 'member') || case when p.seller_verified then '' else ' (unverified seller)' end || ' · ' || cname,
          coalesce(p.handle, 'A member') || case when p.seller_verified then ' (verified seller)' else ' (not verified yet)' end ||
          ' listed a slab for sale on jonin.cards:' || chr(10) || chr(10) ||
          cname || ' · ' || s.grader || ' ' || s.grade || ' · ' || coalesce('$' || p_price::text, 'Make offer') ||
          case when ok then ' · PSA cert verified' else '' end || chr(10) || chr(10) ||
          'Approve or reject it in Jonin Hub → Featured slabs: https://claude.ai/artifact/Ay7MPQfKNGMbU7xRVB6ucg#fslabs');
  return new_id;
end $$;

create or replace function public.my_listing_action(p_id bigint, p_action text, p_price numeric default null, p_note text default null)
returns void language plpgsql security definer set search_path to 'public' as $$
declare f featured_slabs;
begin
  select * into f from featured_slabs where id = p_id and user_id = auth.uid();
  if auth.uid() is null or f.id is null then raise exception 'Not your listing.'; end if;
  if f.sold or not f.active then raise exception 'This listing has ended.'; end if;
  if p_action = 'edit' then
    if p_price is not null and p_price <= 0 then raise exception 'Price must be above 0 (leave it empty for "Make offer").'; end if;
    update featured_slabs set price = p_price, note = left(nullif(trim(coalesce(p_note, '')), ''), 90) where id = p_id;
  elsif p_action = 'renew' then
    if f.status <> 'live' then raise exception 'Only approved listings can be renewed.'; end if;
    update featured_slabs set expires_at = now() + interval '30 days' where id = p_id;   -- PLACEHOLDER 30 days
  elsif p_action = 'remove' then
    update featured_slabs set active = false, ended = 'removed' where id = p_id;
  elsif p_action = 'sold' then
    update featured_slabs set active = false, ended = 'sold_elsewhere' where id = p_id;
  else raise exception 'Unknown action';
  end if;
end $$;

-- 5) Public feeds.
create or replace function public.featured_slab_json(f featured_slabs) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'id', f.id, 'card_id', f.card_id, 'name', c.name, 'number', c.number, 'set_id', c.set_id,
    'set_name', s.name, 'set_kind', s.kind, 'set_released', s.released,
    'rarity', c.rarity, 'rarity_code', c.rarity_code, 'character', c.character, 'printings', c.printings, 'editions', c.editions,
    'grader', f.grader, 'grade', f.grade, 'price', f.price, 'photo_url', f.photo_url, 'verified', f.psa_verified,
    'pop', f.pop, 'pop_higher', f.pop_higher,
    'vendor_name', coalesce(p.handle, f.vendor_name, 'Seller'),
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
    'sold', f.sold, 'sold_price', f.sold_price, 'sold_at', f.sold_at)
  from cards c left join sets s on s.id = c.set_id left join profiles p on p.id = f.user_id
  where c.id = f.card_id;
$$;

create or replace function public.featured_slabs_live(p_card_id text default null)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(featured_slab_json(f) order by f.sort, coalesce(f.approved_at, f.created_at) desc), '[]'::jsonb)
  from featured_slabs f
  where f.status = 'live' and f.active and not f.sold and f.expires_at > now()
    and (p_card_id is null or f.card_id = p_card_id);
$$;

-- Sold tab: slabs David marked "Sold through Jonin". Shows the sold price (PLACEHOLDER: could hide it).
create or replace function public.featured_slabs_sold(p_limit integer default 60)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(j order by (j->>'sold_at') desc nulls last), '[]'::jsonb) from (
    select featured_slab_json(f) j from featured_slabs f where f.sold
    order by f.sold_at desc nulls last limit least(greatest(coalesce(p_limit, 60), 1), 200)) x;
$$;
grant execute on function public.featured_slabs_live(text), public.featured_slabs_sold(integer) to anon, authenticated;
grant execute on function public.my_listings(), public.list_my_slab(bigint, numeric, text, text, integer, integer),
  public.my_listing_action(bigint, text, numeric, text), public.set_sell_contact(text, text) to authenticated;
revoke execute on function public.featured_slab_json(featured_slabs) from public, anon, authenticated;

-- 6) Sale record uses the seller's name.
create or replace function public.featured_record_sale(p_id bigint, p_price numeric) returns bigint
language plpgsql security definer set search_path to 'public' as $$
declare f featured_slabs; v_sale bigint; who text;
begin
  select * into f from featured_slabs where id = p_id;
  if f.id is null then raise exception 'No slab %', p_id; end if;
  select coalesce((select handle from profiles where id = f.user_id), f.vendor_name, 'seller') into who;
  if p_price is not null and p_price > 0 then
    insert into sales (card_id, title, price, sold_at, source, sale_type, price_basis, printing, edition, grader, grade,
                       status, match_reason, confidence, cert, image_url, review_note)
    values (f.card_id, 'Jonin listing sale · ' || who, p_price, now(), 'Private', 'Private', 'sold',
            coalesce((select printing from collection_slabs where id = f.collection_slab_id), '?'),
            coalesce(nullif((select edition from collection_slabs where id = f.collection_slab_id), ''), '?'),
            f.grader, f.grade, 'pending', 'slab listing sold through Jonin', 1, f.cert, f.photo_url, 'Slab listing #' || f.id)
    returning id into v_sale;
  end if;
  update featured_slabs set sold = true, sold_price = p_price, sold_at = now(), ended = null, sale_id = coalesce(v_sale, sale_id) where id = p_id;
  return v_sale;
end $$;

-- 7) Hub: listings with seller info, plus every seller with a listing or a verified badge.
create or replace function public.admin_featured_slabs() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return jsonb_build_object(
    'slabs', (select coalesce(jsonb_agg(to_jsonb(f) || jsonb_build_object('name', c.name, 'number', c.number,
        'seller', coalesce(p.handle, f.vendor_name), 'seller_verified', case when f.user_id is null then true else coalesce(p.seller_verified, false) end,
        'seller_contact', case when p.id is not null then featured_profile_url(seller_contact_kind(p), seller_contact(p)) else featured_profile_url('instagram', f.vendor_ig) end,
        'clicks', (select count(*) from site_events e where e.kind = 'featured-slab-click' and e.term = f.id::text),
        'clicks_7d', (select count(*) from site_events e where e.kind = 'featured-slab-click' and e.term = f.id::text and e.at > now() - interval '7 days'),
        'notified', (select count(*) from featured_slab_notices n where n.slab_id = f.id))
      order by (f.status = 'pending') desc, f.sold, f.active desc, f.sort, f.created_at desc), '[]'::jsonb)
      from featured_slabs f join cards c on c.id = f.card_id left join profiles p on p.id = f.user_id),
    'sellers', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'handle', p.handle, 'verified', p.seller_verified,
        'verified_at', p.seller_verified_at, 'email', u.email, 'joined', p.created_at, 'last_seen', p.last_seen_at,
        'avatar_url', p.sell_avatar_url,
        'contact', featured_profile_url(seller_contact_kind(p), seller_contact(p)), 'contact_kind', seller_contact_kind(p), 'contact_handle', seller_contact(p),
        'profile_url', case when p.sharing and p.share_slug is not null then 'https://jonin.cards/u/' || p.share_slug || '/' end,
        'slabs', (select count(*) from collection_slabs s where s.user_id = p.id),
        'cards', (select count(distinct card_id) from collection_items i where i.user_id = p.id and i.kind = 'have' and i.qty > 0),
        'listed', (select count(*) from featured_slabs f where f.user_id = p.id),
        'sold', (select count(*) from featured_slabs f where f.user_id = p.id and f.sold))
      order by p.seller_verified desc, p.handle), '[]'::jsonb)
      from profiles p join auth.users u on u.id = p.id
      where p.seller_verified or exists (select 1 from featured_slabs f where f.user_id = p.id)));
end $$;

-- 8) Retire the invited-vendor functions and the vendor upload folder; members upload to featured-slabs/u<user id>/.
drop function if exists public.vendor_add_slab(text, text, text, text, numeric, text, text, integer, integer);
drop function if exists public.vendor_add_slab(text, text, text, text, numeric, text, text);
drop function if exists public.vendor_slab_action(bigint, text, numeric, text);
drop function if exists public.vendor_me();
drop policy if exists featured_slabs_vendor_upload on storage.objects;
drop function if exists public.my_vendor_id();
drop policy if exists featured_slabs_member_upload on storage.objects;
create policy featured_slabs_member_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'featured-slabs' and (storage.foldername(name))[1] = 'u' || auth.uid()::text);

-- 9) Alert DMs/emails and the on-site inbox name the member seller (applied by text replacement on the live functions).
do $$ declare d text; begin
  d := pg_get_functiondef('public.featured_alert_outbox(integer)'::regprocedure);
  d := replace(d, 'coalesce(v.name, f.vendor_name)', 'coalesce((select pp.handle from profiles pp where pp.id = f.user_id), f.vendor_name)');
  execute d;
  d := pg_get_functiondef('public.my_alert_inbox(integer)'::regprocedure);
  d := replace(d, '''vendor_name'', coalesce(v.name, f.vendor_name)', '''vendor_name'', coalesce((select pp.handle from profiles pp where pp.id = f.user_id), f.vendor_name)');
  d := replace(d, '''contact_kind'', coalesce(v.contact_kind, ''instagram'')', '''contact_kind'', coalesce((select seller_contact_kind(pp) from profiles pp where pp.id = f.user_id), ''instagram'')');
  d := replace(d, '''contact_url'', coalesce(featured_contact_url(v.contact_kind, v.contact), featured_contact_url(''instagram'', f.vendor_ig))',
                  '''contact_url'', coalesce((select featured_contact_url(seller_contact_kind(pp), seller_contact(pp)) from profiles pp where pp.id = f.user_id), featured_contact_url(''instagram'', f.vendor_ig))');
  execute d;
end $$;
