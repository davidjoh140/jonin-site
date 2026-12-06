-- Featured vendor slabs (David, Dec 5 2026). A few big slabs from vendors David trusts, added by hand in /admin/.
-- Shown in a front-page carousel, on /slabs/ (all of them), on the matching card page, and to members who have that
-- card on their Wants (My alerts inbox + header bell). Buyers contact the vendor directly on Instagram; Jonin only counts
-- clicks (site_events kind 'featured-slab-click', term = slab id) so David can show vendors it works.
-- PLACEHOLDERS: 30-day expiry default.

create table if not exists public.featured_slabs (
  id bigserial primary key,
  card_id text not null references public.cards(id),
  grader text not null default 'PSA',
  grade text not null default '',
  cert text,                                   -- optional, shown on /slabs/
  price numeric,                               -- null = "Ask"
  photo_url text,                              -- public URL (featured-slabs bucket or any https image)
  vendor_name text not null,
  vendor_ig text not null,                     -- Instagram handle, no @
  note text,                                   -- one short line, e.g. "Pop 3, cleanest copy around"
  sold boolean not null default false,
  active boolean not null default true,
  sort int not null default 0,                 -- lower shows first
  expires_at timestamptz not null default now() + interval '30 days',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists featured_slabs_card on public.featured_slabs(card_id);

alter table public.featured_slabs enable row level security;
drop policy if exists featured_slabs_admin on public.featured_slabs;
create policy featured_slabs_admin on public.featured_slabs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Live = active, not sold, not expired.
create or replace function public.featured_slabs_live(p_card_id text default null)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', f.id, 'card_id', f.card_id, 'name', c.name, 'number', c.number, 'set_id', c.set_id,
    'grader', f.grader, 'grade', f.grade, 'cert', f.cert, 'price', f.price, 'photo_url', f.photo_url,
    'vendor_name', f.vendor_name, 'vendor_ig', f.vendor_ig, 'note', f.note, 'added', f.created_at)
    order by f.sort, f.created_at desc), '[]'::jsonb)
  from featured_slabs f join cards c on c.id = f.card_id
  where f.active and not f.sold and f.expires_at > now()
    and (p_card_id is null or f.card_id = p_card_id);
$$;
grant execute on function public.featured_slabs_live(text) to anon, authenticated;

-- Admin list with click counts.
create or replace function public.admin_featured_slabs()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(f) || jsonb_build_object('name', c.name, 'number', c.number,
      'clicks', (select count(*) from site_events e where e.kind = 'featured-slab-click' and e.term = f.id::text),
      'clicks_7d', (select count(*) from site_events e where e.kind = 'featured-slab-click' and e.term = f.id::text and e.at > now() - interval '7 days'),
      'notified', (select count(*) from featured_slab_notices n where n.slab_id = f.id))
    order by f.sold, f.active desc, f.sort, f.created_at desc), '[]'::jsonb)
    from featured_slabs f join cards c on c.id = f.card_id);
end $$;
grant execute on function public.admin_featured_slabs() to authenticated;

-- Wants match: one notice per member per slab, made when a slab goes live (or is renewed) and when a member adds a Want
-- for a card that has a live featured slab. Shown in My alerts and counted in the header bell.
create table if not exists public.featured_slab_notices (
  user_id uuid not null references auth.users(id) on delete cascade,
  slab_id bigint not null references public.featured_slabs(id) on delete cascade,
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  primary key (user_id, slab_id)
);
alter table public.featured_slab_notices enable row level security;   -- read only through the functions below

create or replace function public.featured_slab_notify() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.active and not new.sold and new.expires_at > now() then
    insert into featured_slab_notices (user_id, slab_id)
    select distinct ci.user_id, new.id from collection_items ci
    where ci.card_id = new.card_id and ci.kind = 'want' and ci.qty > 0
    on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists featured_slab_notify on public.featured_slabs;
create trigger featured_slab_notify after insert or update of active, sold, expires_at, card_id on public.featured_slabs
  for each row execute function public.featured_slab_notify();

create or replace function public.featured_want_notify() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.kind = 'want' and coalesce(new.qty, 0) > 0 then
    insert into featured_slab_notices (user_id, slab_id)
    select new.user_id, f.id from featured_slabs f
    where f.card_id = new.card_id and f.active and not f.sold and f.expires_at > now()
    on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists featured_want_notify on public.collection_items;
create trigger featured_want_notify after insert or update of qty on public.collection_items
  for each row execute function public.featured_want_notify();

-- Updated-at stamp.
create or replace function public.featured_slabs_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists featured_slabs_touch on public.featured_slabs;
create trigger featured_slabs_touch before update on public.featured_slabs for each row execute function public.featured_slabs_touch();

-- Photo uploads: public bucket, admin-only writes.
insert into storage.buckets (id, name, public) values ('featured-slabs', 'featured-slabs', true) on conflict (id) do nothing;
drop policy if exists featured_slabs_upload on storage.objects;
create policy featured_slabs_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'featured-slabs' and public.is_admin());
drop policy if exists featured_slabs_update on storage.objects;
create policy featured_slabs_update on storage.objects for update to authenticated
  using (bucket_id = 'featured-slabs' and public.is_admin());
drop policy if exists featured_slabs_delete on storage.objects;
create policy featured_slabs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'featured-slabs' and public.is_admin());

-- My alerts inbox + header bell: featured slabs matching the member's Wants come in as {featured: true} items.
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
          where n.user_id = auth.uid() and n.seen_at is null and f.active and not f.sold and f.expires_at > now()) end;
$$;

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
      'vendor_name', f.vendor_name, 'vendor_ig', f.vendor_ig, 'note', f.note,
      'state', case when f.sold then 'sold' when f.active and f.expires_at > now() then 'active' else 'ended' end) x
    from featured_slab_notices n join featured_slabs f on f.id = n.slab_id
    where n.user_id = auth.uid()
    order by n.created_at desc limit 20)
  ) t;
$$;

create or replace function public.my_alert_inbox_seen()
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  update alert_sends s set seen_at = now() from alert_wants w
  where w.id = s.want_id and w.user_id = auth.uid() and s.channel = 'site' and s.seen_at is null;
  update sealed_alert_sends s set seen_at = now() from sealed_alert_wants w
  where w.id = s.want_id and w.user_id = auth.uid() and s.channel = 'site' and s.seen_at is null;
  update featured_slab_notices set seen_at = now() where user_id = auth.uid() and seen_at is null;
end $$;
