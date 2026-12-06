-- Featured slabs, part 2 (David, Dec 6 2026). Builds on db/094_featured_slabs.sql.
-- David's picks: only vendors he invites can list; he can also add slabs for them; free for now; up to 5 slabs per
-- vendor; no minimum price (he handpicks what goes up); buyers contact the vendor directly; featured slabs show on card
-- pages; the sale price is tracked when a slab sells.
--
--   featured_vendors        one row per invited vendor: name, contact (Instagram / Whatnot / website), the jonin.cards
--                           account they sign in with (linked by email the first time they open /vendor/), slab limit.
--   featured_slabs.status   'pending' (vendor sent it, waiting on David) / 'live' (approved) / 'rejected'.
--                           Slabs David adds himself go straight to 'live'.
--   featured_slabs.psa_verified  the PSA cert was looked up (psa-lookup Edge Function) and matches the card.
--   Sold: vendor or David enters the sale price -> a 'Private' sale row goes into David's pending price review
--         (status pending, price_basis 'sold', edition/printing '?', so auto_approve_sales never takes it).
--   Each vendor submission emails david@jonin.cards (email_outbox) so nothing sits waiting on him unseen.
-- PLACEHOLDERS: 30-day expiry (db/094), 5 slabs per vendor (featured_vendors.max_slabs default).

create table if not exists public.featured_vendors (
  id bigserial primary key,
  name text not null,
  contact_kind text not null default 'instagram' check (contact_kind in ('instagram', 'whatnot', 'website')),
  contact text not null,                        -- Instagram handle / Whatnot username (no @), or an https:// link
  email text,                                   -- the email they sign in to jonin.cards with (links their account)
  user_id uuid unique references auth.users(id) on delete set null,
  active boolean not null default true,
  max_slabs int not null default 5,             -- PLACEHOLDER (David, Dec 6): 5 per vendor for now
  created_at timestamptz not null default now()
);
create unique index if not exists featured_vendors_email on public.featured_vendors (lower(email)) where email is not null;
alter table public.featured_vendors enable row level security;
drop policy if exists featured_vendors_admin on public.featured_vendors;
create policy featured_vendors_admin on public.featured_vendors for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

alter table public.featured_slabs
  add column if not exists vendor_id bigint references public.featured_vendors(id) on delete cascade,
  add column if not exists status text not null default 'live',
  add column if not exists psa_verified boolean not null default false,
  add column if not exists submitted_by uuid references auth.users(id) on delete set null,
  add column if not exists review_note text,
  add column if not exists sold_price numeric,
  add column if not exists sold_at timestamptz,
  add column if not exists sale_id bigint;
alter table public.featured_slabs alter column vendor_name drop not null, alter column vendor_ig drop not null;
alter table public.featured_slabs drop constraint if exists featured_slabs_status_chk;
alter table public.featured_slabs add constraint featured_slabs_status_chk check (status in ('pending', 'live', 'rejected'));
create index if not exists featured_slabs_vendor on public.featured_slabs(vendor_id);

-- Where "Contact seller" goes.
create or replace function public.featured_contact_url(p_kind text, p_contact text) returns text
language sql immutable as $$
  select case p_kind
    when 'instagram' then 'https://ig.me/m/' || regexp_replace(coalesce(p_contact, ''), '[^A-Za-z0-9._]', '', 'g')
    when 'whatnot' then 'https://www.whatnot.com/user/' || regexp_replace(coalesce(p_contact, ''), '[^A-Za-z0-9._-]', '', 'g')
    else case when p_contact ~ '^https://' then p_contact end end
$$;

-- The vendor row of the signed-in member, linking their account by email the first time.
create or replace function public.my_vendor_id() returns bigint
language plpgsql security definer set search_path to 'public' as $$
declare v bigint; em text;
begin
  if auth.uid() is null then return null; end if;
  select id into v from featured_vendors where user_id = auth.uid() and active;
  if v is not null then return v; end if;
  select lower(u.email) into em from auth.users u where u.id = auth.uid();
  if em is null then return null; end if;
  update featured_vendors set user_id = auth.uid() where lower(email) = em and user_id is null and active returning id into v;
  return v;
end $$;
revoke execute on function public.my_vendor_id() from public, anon;
grant execute on function public.my_vendor_id() to authenticated;

-- Up to max_slabs per vendor counting pending + live, not sold, not hidden, not expired.
create or replace function public.featured_slab_limit() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare n int; lim int;
begin
  if new.vendor_id is null or new.status = 'rejected' or new.sold or not new.active or new.expires_at <= now() then return new; end if;
  select max_slabs into lim from featured_vendors where id = new.vendor_id;
  select count(*) into n from featured_slabs f
   where f.vendor_id = new.vendor_id and f.id <> coalesce(new.id, -1) and f.status in ('pending', 'live')
     and not f.sold and f.active and f.expires_at > now();
  if n >= coalesce(lim, 5) then
    raise exception 'This vendor already has % slabs up (limit %). Mark one sold or remove one first.', n, coalesce(lim, 5);
  end if;
  return new;
end $$;
drop trigger if exists featured_slab_limit on public.featured_slabs;
create trigger featured_slab_limit before insert or update of vendor_id, status, sold, active, expires_at on public.featured_slabs
  for each row execute function public.featured_slab_limit();

-- Keep vendor_name / vendor_ig filled from the vendor (older code and the alerts inbox read them).
create or replace function public.featured_slab_vendor_fill() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.vendor_id is not null then
    select name, case when contact_kind = 'instagram' then contact end into new.vendor_name, new.vendor_ig
      from featured_vendors where id = new.vendor_id;
  end if;
  return new;
end $$;
drop trigger if exists featured_slab_vendor_fill on public.featured_slabs;
create trigger featured_slab_vendor_fill before insert or update of vendor_id on public.featured_slabs
  for each row execute function public.featured_slab_vendor_fill();

-- Wants notices only once a slab is approved (live).
create or replace function public.featured_slab_notify() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.status = 'live' and new.active and not new.sold and new.expires_at > now() then
    insert into featured_slab_notices (user_id, slab_id)
    select distinct ci.user_id, new.id from collection_items ci
    where ci.card_id = new.card_id and ci.kind = 'want' and ci.qty > 0
    on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists featured_slab_notify on public.featured_slabs;
create trigger featured_slab_notify after insert or update of status, active, sold, expires_at, card_id on public.featured_slabs
  for each row execute function public.featured_slab_notify();

create or replace function public.featured_want_notify() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.kind = 'want' and coalesce(new.qty, 0) > 0 then
    insert into featured_slab_notices (user_id, slab_id)
    select new.user_id, f.id from featured_slabs f
    where f.card_id = new.card_id and f.status = 'live' and f.active and not f.sold and f.expires_at > now()
    on conflict do nothing;
  end if;
  return new;
end $$;

-- Public: live slabs (approved, shown, not sold, not expired, vendor still active).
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
    'vendor_ig', coalesce(f.vendor_ig, ''), 'note', f.note, 'added', f.created_at)
    order by f.sort, f.created_at desc), '[]'::jsonb)
  from featured_slabs f join cards c on c.id = f.card_id
  left join featured_vendors v on v.id = f.vendor_id
  where f.status = 'live' and f.active and not f.sold and f.expires_at > now()
    and (v.id is null or v.active)
    and (p_card_id is null or f.card_id = p_card_id);
$$;
grant execute on function public.featured_slabs_live(text) to anon, authenticated;

-- Sold: record the sale price for David's price review (pending, edition/printing '?' so he confirms them).
create or replace function public.featured_record_sale(p_id bigint, p_price numeric) returns bigint
language plpgsql security definer set search_path to 'public' as $$
declare f featured_slabs; v_sale bigint;
begin
  select * into f from featured_slabs where id = p_id;
  if f.id is null then raise exception 'No slab %', p_id; end if;
  if p_price is not null and p_price > 0 then
    insert into sales (card_id, title, price, sold_at, source, sale_type, price_basis, printing, edition, grader, grade,
                       status, match_reason, confidence, cert, image_url, review_note)
    values (f.card_id, 'Featured slab sale · ' || coalesce((select name from featured_vendors where id = f.vendor_id), f.vendor_name, 'vendor'),
            p_price, now(), 'Private', 'Private', 'sold', '?', '?', f.grader, f.grade,
            'pending', 'featured slab marked sold', 1, f.cert, f.photo_url, 'Featured slab #' || f.id)
    returning id into v_sale;
  end if;
  update featured_slabs set sold = true, sold_price = p_price, sold_at = now(), sale_id = coalesce(v_sale, sale_id) where id = p_id;
  return v_sale;
end $$;
revoke execute on function public.featured_record_sale(bigint, numeric) from public, anon, authenticated;

create or replace function public.admin_featured_sold(p_id bigint, p_price numeric) returns bigint
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return featured_record_sale(p_id, p_price);
end $$;
grant execute on function public.admin_featured_sold(bigint, numeric) to authenticated;

-- Admin list: slabs with vendor, status and click counts, plus the vendors.
create or replace function public.admin_featured_slabs()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return jsonb_build_object(
    'slabs', (select coalesce(jsonb_agg(to_jsonb(f) || jsonb_build_object('name', c.name, 'number', c.number,
        'vendor', v.name, 'vendor_contact', featured_contact_url(v.contact_kind, v.contact),
        'clicks', (select count(*) from site_events e where e.kind = 'featured-slab-click' and e.term = f.id::text),
        'clicks_7d', (select count(*) from site_events e where e.kind = 'featured-slab-click' and e.term = f.id::text and e.at > now() - interval '7 days'),
        'notified', (select count(*) from featured_slab_notices n where n.slab_id = f.id))
      order by (f.status = 'pending') desc, f.sold, f.active desc, f.sort, f.created_at desc), '[]'::jsonb)
      from featured_slabs f join cards c on c.id = f.card_id left join featured_vendors v on v.id = f.vendor_id),
    'vendors', (select coalesce(jsonb_agg(to_jsonb(v) || jsonb_build_object(
        'linked', v.user_id is not null,
        'up', (select count(*) from featured_slabs f where f.vendor_id = v.id and f.status in ('pending', 'live')
                 and not f.sold and f.active and f.expires_at > now()),
        'url', featured_contact_url(v.contact_kind, v.contact)) order by v.active desc, v.name), '[]'::jsonb)
      from featured_vendors v));
end $$;
grant execute on function public.admin_featured_slabs() to authenticated;

-- ---------- Vendor side (/vendor/) ----------
create or replace function public.vendor_me() returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare vid bigint;
begin
  vid := my_vendor_id();
  if vid is null then return null; end if;
  return (select jsonb_build_object('id', v.id, 'name', v.name, 'contact_kind', v.contact_kind, 'contact', v.contact,
      'url', featured_contact_url(v.contact_kind, v.contact), 'max_slabs', v.max_slabs,
      'slabs', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'card_id', f.card_id, 'name', c.name, 'number', c.number,
          'grader', f.grader, 'grade', f.grade, 'cert', f.cert, 'price', f.price, 'photo_url', f.photo_url, 'note', f.note,
          'verified', f.psa_verified, 'status', f.status, 'review_note', f.review_note, 'sold', f.sold, 'sold_price', f.sold_price,
          'active', f.active, 'expires_at', f.expires_at, 'created_at', f.created_at,
          'clicks', (select count(*) from site_events e where e.kind = 'featured-slab-click' and e.term = f.id::text))
        order by f.sold, (f.active and f.expires_at > now()) desc, f.created_at desc), '[]'::jsonb)
        from featured_slabs f join cards c on c.id = f.card_id where f.vendor_id = v.id))
    from featured_vendors v where v.id = vid);
end $$;
revoke execute on function public.vendor_me() from public, anon;
grant execute on function public.vendor_me() to authenticated;

-- Send a slab for David's approval. A PSA cert that psa-lookup already fetched fills grade + photo and marks it verified.
create or replace function public.vendor_add_slab(p_card_id text, p_grader text, p_grade text, p_cert text,
  p_price numeric, p_photo_url text, p_note text) returns bigint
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
  insert into featured_slabs (card_id, grader, grade, cert, price, photo_url, note, vendor_id, status, psa_verified, submitted_by, active)
  values (p_card_id, coalesce(nullif(p_grader, ''), 'PSA'),
          coalesce(case when ok then pc.grade end, nullif(trim(coalesce(p_grade, '')), ''), ''),
          v_cert, p_price,
          coalesce(nullif(p_photo_url, ''), case when ok then pc.front end),
          left(nullif(trim(coalesce(p_note, '')), ''), 90), vid, 'pending', ok, auth.uid(), true)
  returning id into new_id;
  if (select photo_url from featured_slabs where id = new_id) is null then
    raise exception 'Add a slab photo (or a PSA cert so we can use PSA''s photo).';
  end if;
  select name || ' ' || number into cname from cards where id = p_card_id;
  insert into email_outbox (subject, body_text)
  values ('Featured slab waiting for you: ' || v.name || ' · ' || cname,
          v.name || ' sent a slab to feature on jonin.cards:' || chr(10) || chr(10) ||
          cname || ' · ' || coalesce(nullif(p_grader, ''), 'PSA') || ' ' || coalesce(case when ok then pc.grade end, p_grade, '') ||
          ' · ' || coalesce('$' || p_price::text, 'Ask') || case when ok then ' · PSA cert verified' else '' end || chr(10) || chr(10) ||
          'Approve or reject it: https://jonin.cards/admin/#fsl');
  return new_id;
end $$;
revoke execute on function public.vendor_add_slab(text, text, text, text, numeric, text, text) from public, anon;
grant execute on function public.vendor_add_slab(text, text, text, text, numeric, text, text) to authenticated;

-- Vendor actions on their own slabs: price (null = Ask) / note, renew (live ones), remove (hide), sold (with price).
create or replace function public.vendor_slab_action(p_id bigint, p_action text, p_price numeric default null, p_note text default null)
returns void language plpgsql security definer set search_path to 'public' as $$
declare vid bigint; f featured_slabs;
begin
  vid := my_vendor_id();
  select * into f from featured_slabs where id = p_id and vendor_id = vid;
  if vid is null or f.id is null then raise exception 'Not your slab.'; end if;
  if p_action = 'edit' then
    if p_price is not null and p_price <= 0 then raise exception 'Price must be above 0 (leave it empty for "Ask").'; end if;
    update featured_slabs set price = p_price, note = left(nullif(trim(coalesce(p_note, '')), ''), 90) where id = p_id;
  elsif p_action = 'renew' then
    if f.status <> 'live' or f.sold then raise exception 'Only live slabs can be renewed.'; end if;
    update featured_slabs set expires_at = now() + interval '30 days', active = true where id = p_id;   -- PLACEHOLDER 30 days
  elsif p_action = 'remove' then
    update featured_slabs set active = false where id = p_id;
  elsif p_action = 'sold' then
    if f.sold then return; end if;
    if p_price is null or p_price <= 0 then raise exception 'Enter what it sold for.'; end if;
    perform featured_record_sale(p_id, p_price);
  else raise exception 'Unknown action';
  end if;
end $$;
revoke execute on function public.vendor_slab_action(bigint, text, numeric, text) from public, anon;
grant execute on function public.vendor_slab_action(bigint, text, numeric, text) to authenticated;

-- Vendors upload slab photos into featured-slabs/v<vendor id>/...
drop policy if exists featured_slabs_vendor_upload on storage.objects;
create policy featured_slabs_vendor_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'featured-slabs' and (storage.foldername(name))[1] = 'v' || public.my_vendor_id()::text);

-- Bell + inbox: only approved (live) slabs count.
create or replace function public.my_alert_unread()
returns integer language sql stable security definer set search_path to 'public' as $$
  select case when not exists (select 1 from alert_wants w where w.user_id = auth.uid())
               and not exists (select 1 from sealed_alert_wants w where w.user_id = auth.uid())
               and not exists (select 1 from featured_slab_notices n where n.user_id = auth.uid()) then null
    else (select count(*)::int from alert_sends s join alert_wants w on w.id = s.want_id
          where w.user_id = auth.uid() and s.channel = 'site' and s.seen_at is null)
       + (select count(*)::int from sealed_alert_sends s join sealed_alert_wants w on w.id = s.want_id
          where w.user_id = auth.uid() and s.channel = 'site' and s.seen_at is null)
       + (select count(*)::int from featured_slab_notices n join featured_slabs f on f.id = n.slab_id
          where n.user_id = auth.uid() and n.seen_at is null and f.status = 'live' and f.active and not f.sold and f.expires_at > now()) end;
$$;

-- My alerts inbox: featured items carry the vendor's contact link (db/094 had Instagram only). Same as db/094 otherwise,
-- except that pending/rejected slabs never show.
create or replace function public.my_alert_inbox(p_limit integer default 50)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(x order by x->>'sent_at' desc), '[]'::jsonb) from (
    (select jsonb_build_object('id', s.id, 'sent_at', s.sent_at, 'new', s.seen_at is null, 'card_id', l.card_id,
      'title', l.title, 'price', l.price, 'url', l.url, 'image_url', l.image_url, 'state', l.state, 'kind', l.kind,
      'grader', l.grader, 'grade', l.grade, 'printing', l.printing, 'edition', l.edition) x
    from alert_sends s join alert_wants w on w.id = s.want_id and w.user_id = auth.uid()
    join listings l on l.id = s.listing_id
    where s.channel = 'site'
    order by s.sent_at desc limit least(coalesce(p_limit, 50), 200))
    union all
    (select jsonb_build_object('id', null, 'sealed', true, 'sent_at', s.sent_at, 'new', s.seen_at is null,
      'product_id', pr.id, 'product_name', pr.name, 'product_slug', pr.slug, 'product_img', pr.image_url,
      'set_id', pr.set_id, 'title', l.title, 'price', l.price, 'url', l.url, 'image_url', l.image_url, 'state', l.state,
      'kind', l.kind, 'bids', l.bids, 'best_offer', l.best_offer, 'ends_at', l.ends_at, 'edition', nullif(l.edition, '')) x
    from sealed_alert_sends s join sealed_alert_wants w on w.id = s.want_id and w.user_id = auth.uid()
    join sealed_listings l on l.id = s.listing_id
    join products pr on pr.id = coalesce(s.product_id, l.product_id)
    where s.channel = 'site'
    order by s.sent_at desc limit least(coalesce(p_limit, 50), 200))
    union all
    (select jsonb_build_object('id', null, 'featured', true, 'slab_id', f.id, 'sent_at', n.created_at, 'new', n.seen_at is null,
      'card_id', f.card_id, 'grader', f.grader, 'grade', f.grade, 'price', f.price, 'image_url', f.photo_url,
      'vendor_name', coalesce(v.name, f.vendor_name), 'vendor_ig', f.vendor_ig, 'note', f.note,
      'contact_kind', coalesce(v.contact_kind, 'instagram'),
      'contact_url', coalesce(featured_contact_url(v.contact_kind, v.contact), featured_contact_url('instagram', f.vendor_ig)),
      'state', case when f.sold then 'sold' when f.active and f.expires_at > now() then 'active' else 'ended' end) x
    from featured_slab_notices n join featured_slabs f on f.id = n.slab_id
    left join featured_vendors v on v.id = f.vendor_id
    where n.user_id = auth.uid() and f.status = 'live'
    order by n.created_at desc limit 20)
  ) t;
$$;
