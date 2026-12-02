-- 081 Sealed alerts (David, Dec 2 2026). Jonin Club members get alerts for sealed products, like card alerts.
-- Decisions (David): Club only; a member picks one pack art or any art; hourly is fine (the sealed eBay searches in
-- collect_sales.py run about hourly, auctions ending soon every 15 min); listings that don't say the art or edition
-- still alert.
--
-- Kept apart from card alerts (alert_wants / alert_sends point at cards and listings) so nothing about card alerts
-- changes. The site inbox, unread bell and history now read both.
--
-- How a sealed alert matches (sealed_alert_hit):
--   alert on product P, listing filed under product L.
--   L = P, or L sits under P (P is the set-level "any art" entry, L names an art)  -> match
--   L sits above P (the listing didn't name the art, so it was filed under the set-level entry) -> match when
--   include_unknown is on (default, David).
-- Filters (null / empty = any): editions[] ('1st Edition', 'Unlimited'), formats[] (BIN, AUCTION, OFFER),
-- min_price, max_price. A listing whose title doesn't say the edition has edition '' and counts as unknown.
-- New listings only: first seen after the alert was made (minus 10 min), same as cards.
--
-- PLACEHOLDERS for David: no cap on how many sealed alerts a member can have; filters default to any; the alert
-- wording and layout in the send-sealed-alerts edge function; inbox prune after 30 days like cards.

create table if not exists public.sealed_alert_wants (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id text not null references public.products(id) on delete cascade,
  active boolean not null default true,
  editions text[],
  formats text[],
  min_price numeric,
  max_price numeric,
  include_unknown boolean not null default true,
  from_want boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, product_id)
);
create index if not exists sealed_alert_wants_product_idx on public.sealed_alert_wants(product_id) where active;

create table if not exists public.sealed_alert_sends (
  id bigint generated always as identity primary key,
  want_id bigint not null references public.sealed_alert_wants(id) on delete cascade,
  listing_id bigint not null references public.sealed_listings(id) on delete cascade,
  product_id text,
  channel text not null check (channel in ('site', 'discord', 'email')),
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  listed_at timestamptz,
  sent_at timestamptz,
  seen_at timestamptz,
  error text,
  unique (want_id, listing_id, channel)
);
create index if not exists sealed_alert_sends_queued_idx on public.sealed_alert_sends(id) where status = 'queued';

alter table public.sealed_alert_wants enable row level security;
alter table public.sealed_alert_sends enable row level security;
revoke all on public.sealed_alert_wants, public.sealed_alert_sends from anon, authenticated;

-- Every product above p (parent, grandparent ...), nearest first.
create or replace function public.sealed_ancestors(p text)
returns text[] language sql stable set search_path = public as $$
  with recursive up(id, parent_id, d) as (
    select id, parent_id, 0 from products where id = p
    union all
    select pr.id, pr.parent_id, up.d + 1 from products pr join up on pr.id = up.parent_id where up.d < 6
  )
  select coalesce(array_agg(id order by d) filter (where d > 0), '{}') from up;
$$;

-- Does a listing filed under product l reach an alert on product w?
create or replace function public.sealed_alert_hit(w text, l text, unknown_ok boolean)
returns boolean language sql stable set search_path = public as $$
  select l = w or w = any(public.sealed_ancestors(l)) or (unknown_ok and l = any(public.sealed_ancestors(w)));
$$;

-- New matches for these listings: one row per member per listing (lowest alert id wins when several of a member's
-- sealed alerts match), skipping listings a member was already sent by another of their alerts.
create or replace function public.sealed_alert_hits(p_external_ids text[])
returns table(want_id bigint, uid uuid, lid bigint, pid text, fseen timestamptz)
language sql stable security definer set search_path = public as $$
  with l as (
    select l.*, nullif(l.edition, '') as v_ed from sealed_listings l
    where l.external_id = any(p_external_ids) and l.state = 'active' and l.product_id is not null
  ),
  hits0 as (
    select w.id as want_id, w.user_id as uid, l.id as lid, l.product_id as pid, l.first_seen_at as fseen
    from l
    join sealed_alert_wants w on w.active and public.sealed_alert_hit(w.product_id, l.product_id, w.include_unknown)
    join memberships m on m.user_id = w.user_id and m.active and (m.until is null or m.until > now())
    where l.first_seen_at >= w.created_at - interval '10 minutes'
      and (cardinality(coalesce(w.editions, '{}')) = 0 or l.v_ed = any(w.editions) or (l.v_ed is null and w.include_unknown))
      and (cardinality(coalesce(w.formats, '{}')) = 0
           or ('BIN' = any(w.formats) and l.kind = 'FIXED_PRICE')
           or ('AUCTION' = any(w.formats) and l.kind = 'AUCTION')
           or ('OFFER' = any(w.formats) and coalesce(l.best_offer, false)))
      and (w.min_price is null or l.price >= w.min_price)
      and (w.max_price is null or l.price <= w.max_price)
  )
  select distinct on (h.uid, h.lid) h.want_id, h.uid, h.lid, h.pid, h.fseen from hits0 h
  where not exists (select 1 from sealed_alert_sends s2 join sealed_alert_wants w2 on w2.id = s2.want_id
                    where s2.listing_id = h.lid and w2.user_id = h.uid and s2.want_id <> h.want_id)
  order by h.uid, h.lid, h.want_id;
$$;

-- Called by collect_sales.py after it saves sealed listings. Site alerts are written as sent; Discord / email rows are
-- queued and the send-sealed-alerts edge function is woken to send them. Returns how many rows it wrote / queued.
create or replace function public.jonin_queue_sealed_alerts(p_external_ids text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare n_site int := 0; n_q int := 0;
begin
  if coalesce((select value from jonin_switches where key = 'alerts_paused'), false) then
    return jsonb_build_object('paused', true);
  end if;

  with ins as (
    insert into sealed_alert_sends (want_id, listing_id, product_id, channel, status, listed_at, sent_at)
    select h.want_id, h.lid, h.pid, 'site', 'sent', h.fseen, now()
    from public.sealed_alert_hits(p_external_ids) h join alert_prefs p on p.user_id = h.uid where p.site_on
    on conflict (want_id, listing_id, channel) do nothing returning 1)
  select count(*) into n_site from ins;

  with ins as (
    insert into sealed_alert_sends (want_id, listing_id, product_id, channel, status, listed_at)
    select h.want_id, h.lid, h.pid, c.ch, 'queued', h.fseen
    from public.sealed_alert_hits(p_external_ids) h join alert_prefs p on p.user_id = h.uid
    cross join lateral (values
      (case when p.discord_on and p.discord_user_id is not null then 'discord' end),
      (case when p.email_on and p.email is not null then 'email' end)) c(ch)
    where c.ch is not null
    on conflict (want_id, listing_id, channel) do nothing returning 1)
  select count(*) into n_q from ins;

  if n_q > 0 then
    perform net.http_post(
      url := 'https://cfzpayanhvvqtkuqfgof.supabase.co/functions/v1/send-sealed-alerts',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-drain-token', (select value from app_secrets where name = 'drain_token')),
      body := '{}'::jsonb, timeout_milliseconds := 60000);
  end if;
  return jsonb_build_object('site', n_site, 'queued', n_q);
end $$;
revoke all on function public.jonin_queue_sealed_alerts(text[]) from public, anon, authenticated;
grant execute on function public.jonin_queue_sealed_alerts(text[]) to service_role;

-- What the send-sealed-alerts edge function sends (service role only).
create or replace function public.sealed_alert_outbox(p_limit int default 50)
returns table(send_id bigint, channel text, discord_user_id text, email text, product_id text, product_name text,
              product_slug text, set_name text, title text, price numeric, kind text, edition text, url text,
              image_url text, ends_at timestamptz, max_price numeric)
language sql stable security definer set search_path = public as $$
  select s.id, s.channel, p.discord_user_id, p.email, pr.id, pr.name, pr.slug, st.name, l.title, l.price, l.kind,
         nullif(l.edition, ''), l.url, l.image_url, l.ends_at, w.max_price
  from sealed_alert_sends s
  join sealed_alert_wants w on w.id = s.want_id
  join alert_prefs p on p.user_id = w.user_id
  join sealed_listings l on l.id = s.listing_id
  join products pr on pr.id = w.product_id
  left join sets st on st.id = pr.set_id
  where s.status = 'queued' and s.channel in ('discord', 'email')
  order by s.id limit least(coalesce(p_limit, 50), 200);
$$;
revoke all on function public.sealed_alert_outbox(int) from public, anon, authenticated;
grant execute on function public.sealed_alert_outbox(int) to service_role;

-- ---------- member RPCs ----------

-- The member's sealed alert for one product page: the alert on this product, or the one on its "any art" parent.
create or replace function public.my_sealed_alert_for(p_product text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare uid uuid := auth.uid(); par text;
begin
  if uid is null then return null; end if;
  select parent_id into par from products where id = p_product;
  return (select jsonb_build_object('id', w.id, 'product_id', w.product_id, 'active', w.active, 'editions', w.editions,
            'formats', w.formats, 'min_price', w.min_price, 'max_price', w.max_price,
            'include_unknown', w.include_unknown, 'any_art', w.product_id <> p_product)
          from sealed_alert_wants w where w.user_id = uid and w.product_id in (p_product, par)
          order by (w.product_id = p_product) desc, w.active desc limit 1);
end $$;

create or replace function public.my_sealed_alert_save(p jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); rid bigint; pid text := p->>'product_id';
begin
  if uid is null then raise exception 'sign in first'; end if;
  if not public.my_club_active() then raise exception 'Alerts are part of Jonin Club'; end if;
  if pid is null or not exists (select 1 from products where id = pid) then raise exception 'unknown product'; end if;
  perform public.my_alert_prefs();
  if (p->>'id') is not null then
    rid := (p->>'id')::bigint;
    if not exists (select 1 from sealed_alert_wants where id = rid and user_id = uid) then raise exception 'not your alert'; end if;
    -- switching between "this art" and "any art" moves the alert; drop a clashing one first
    delete from sealed_alert_wants where user_id = uid and product_id = pid and id <> rid;
    update sealed_alert_wants set product_id = pid where id = rid;
  else
    insert into sealed_alert_wants (user_id, product_id, active, from_want)
    values (uid, pid, true, coalesce((p->>'from_want')::boolean, false))
    on conflict (user_id, product_id) do update set active = true
    returning id into rid;
  end if;
  update sealed_alert_wants set
    active    = coalesce((p->>'active')::boolean, true),
    editions  = nullif(array(select x from jsonb_array_elements_text(case jsonb_typeof(p->'editions') when 'array' then p->'editions' else '[]' end) x
                             where x in ('1st Edition', 'Unlimited')), '{}'),
    formats   = nullif(array(select upper(x) from jsonb_array_elements_text(case jsonb_typeof(p->'formats') when 'array' then p->'formats' else '[]' end) x
                             where upper(x) in ('BIN', 'AUCTION', 'OFFER')), '{}'),
    min_price = nullif(p->>'min_price', '')::numeric,
    max_price = nullif(p->>'max_price', '')::numeric,
    include_unknown = coalesce((p->>'include_unknown')::boolean, true),
    updated_at = now()
  where id = rid;
  return rid;
end $$;

create or replace function public.my_sealed_alert_delete(p_id bigint)
returns void language sql security definer set search_path = public as $$
  delete from sealed_alert_wants where id = p_id and user_id = auth.uid();
$$;

-- my_alerts(): card alerts and wants as before, plus 'sealed' (the member's sealed alerts).
create or replace function public.my_alerts()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'alerts', coalesce((select jsonb_agg(jsonb_build_object(
        'id', w.id, 'card_id', w.card_id, 'active', w.active, 'printings', w.printings, 'editions', w.editions,
        'graded', w.graded, 'graders', w.graders, 'min_grade', w.min_grade, 'conditions', w.conditions,
        'formats', w.formats, 'min_price', w.min_price, 'max_price', w.max_price,
        'include_unknown', w.include_unknown, 'from_want', w.from_want, 'created_at', w.created_at,
        'sent', (select count(distinct s.listing_id) from alert_sends s where s.want_id = w.id and s.status = 'sent'),
        'last_sent', (select max(s.sent_at) from alert_sends s where s.want_id = w.id and s.status = 'sent'))
        order by w.created_at desc) from alert_wants w where w.user_id = auth.uid()), '[]'::jsonb),
    'wants', coalesce((select jsonb_agg(jsonb_build_object('card_id', c.card_id, 'printing', nullif(c.printing, ''),
        'edition', nullif(c.edition, '')) order by c.updated_at desc)
        from collection_items c where c.user_id = auth.uid() and c.kind = 'want' and c.qty > 0), '[]'::jsonb),
    'sealed', coalesce((select jsonb_agg(jsonb_build_object(
        'id', w.id, 'product_id', w.product_id, 'name', pr.name, 'slug', pr.slug, 'image_url', pr.image_url,
        'art', pr.art, 'has_arts', exists (select 1 from products k where k.parent_id = pr.id),
        'active', w.active, 'editions', w.editions, 'formats', w.formats, 'min_price', w.min_price,
        'max_price', w.max_price, 'include_unknown', w.include_unknown, 'created_at', w.created_at,
        'sent', (select count(distinct s.listing_id) from sealed_alert_sends s where s.want_id = w.id and s.status = 'sent'),
        'last_sent', (select max(s.sent_at) from sealed_alert_sends s where s.want_id = w.id and s.status = 'sent'))
        order by w.created_at desc)
        from sealed_alert_wants w join products pr on pr.id = w.product_id where w.user_id = auth.uid()), '[]'::jsonb));
$$;

-- Site inbox: card matches as before, plus sealed matches ('sealed': true, no card_id, no id so they can't be archived).
create or replace function public.my_alert_inbox(p_limit integer default 50)
returns jsonb language sql stable security definer set search_path = public as $$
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
  ) t;
$$;

-- History (for members with the site inbox off): card and sealed matches that were sent anywhere.
create or replace function public.my_alert_history(p_limit integer default 30)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'sent_at' desc), '[]'::jsonb) from (
    (select jsonb_build_object('sent_at', max(s.sent_at), 'card_id', l.card_id, 'title', l.title, 'price', l.price,
                              'url', l.url, 'image_url', l.image_url, 'state', l.state) x
    from alert_sends s join alert_wants w on w.id = s.want_id and w.user_id = auth.uid()
    join listings l on l.id = s.listing_id
    where s.status = 'sent'
    group by l.id order by max(s.sent_at) desc limit least(coalesce(p_limit, 30), 100))
    union all
    (select jsonb_build_object('sealed', true, 'sent_at', max(s.sent_at), 'product_id', max(pr.id),
      'product_name', max(pr.name), 'product_slug', max(pr.slug), 'product_img', max(pr.image_url), 'set_id', max(pr.set_id),
      'title', l.title, 'price', l.price, 'url', l.url, 'image_url', l.image_url, 'state', l.state, 'kind', l.kind,
      'edition', nullif(l.edition, '')) x
    from sealed_alert_sends s join sealed_alert_wants w on w.id = s.want_id and w.user_id = auth.uid()
    join sealed_listings l on l.id = s.listing_id
    join products pr on pr.id = coalesce(s.product_id, l.product_id)
    where s.status = 'sent'
    group by l.id order by max(s.sent_at) desc limit least(coalesce(p_limit, 30), 100))
  ) t;
$$;

create or replace function public.my_alert_inbox_seen()
returns void language plpgsql security definer set search_path = public as $$
begin
  update alert_sends s set seen_at = now() from alert_wants w
  where w.id = s.want_id and w.user_id = auth.uid() and s.channel = 'site' and s.seen_at is null;
  update sealed_alert_sends s set seen_at = now() from sealed_alert_wants w
  where w.id = s.want_id and w.user_id = auth.uid() and s.channel = 'site' and s.seen_at is null;
end $$;

create or replace function public.my_alert_unread()
returns integer language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from alert_wants w where w.user_id = auth.uid())
               and not exists (select 1 from sealed_alert_wants w where w.user_id = auth.uid()) then null
    else (select count(*)::int from alert_sends s join alert_wants w on w.id = s.want_id
          where w.user_id = auth.uid() and s.channel = 'site' and s.seen_at is null)
       + (select count(*)::int from sealed_alert_sends s join sealed_alert_wants w on w.id = s.want_id
          where w.user_id = auth.uid() and s.channel = 'site' and s.seen_at is null) end;
$$;

do $$ declare f text; begin
  foreach f in array array['my_sealed_alert_for(text)', 'my_sealed_alert_save(jsonb)', 'my_sealed_alert_delete(bigint)',
                           'my_alerts()', 'my_alert_inbox(integer)', 'my_alert_history(integer)', 'my_alert_inbox_seen()',
                           'my_alert_unread()']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on function public.sealed_ancestors(text) from public, anon, authenticated;
revoke all on function public.sealed_alert_hit(text, text, boolean) from public, anon, authenticated;
revoke all on function public.sealed_alert_hits(text[]) from public, anon, authenticated;

-- Same tidy-up as card alerts: site alerts older than 30 days (PLACEHOLDER) whose listing has ended.
select cron.schedule('sealed-alerts-site-prune', '19 9 * * *', $c$
  delete from public.sealed_alert_sends s using public.sealed_listings l
  where s.channel = 'site' and s.listing_id = l.id and l.state <> 'active' and s.sent_at < now() - interval '30 days'
$c$);
