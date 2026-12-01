-- Applied live 2026-12-01 as migration 066_whatnot_listings.
-- Whatnot seller listings on card pages (David, 2026-12-01).
-- Sellers opt in: any signed-in member sets their Whatnot username once, then adds Whatnot listing links, each tied
-- to one card (+ edition, foil, Raw or grader + grade, condition, price). Free, no approval. Active listings show in
-- the card page's "For sale now" list next to eBay, tagged Whatnot + seller (card_whatnot_listings()).
-- Keeping them current: a listing is up for WN_DAYS days. WN_REMIND_DAYS before it ends, the whatnot-remind Edge
-- Function (hourly, pg_cron) emails the seller a "Still for sale" link per listing (jonin.cards/whatnot/?renew=<token>);
-- no click = it drops off. Sellers can also renew, mark sold or remove on /whatnot/.
-- Marking sold logs a PENDING sale (source 'Whatnot', price_basis 'sold', no confidence, so never auto-approved)
-- for David to OK like any other comp.
-- Admin (Jonin Hub /admin/ -> Whatnot sellers): every seller and listing; Pull takes a listing down.
-- PLACEHOLDERS for David (whatnot_rules()): 7 days up, reminder 2 days before, 200 active listings per seller,
-- 50 new listings per seller per day.

create table if not exists public.whatnot_sellers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_.-]{2,40}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists whatnot_sellers_username_key on public.whatnot_sellers (lower(username));

create table if not exists public.whatnot_listings (
  id bigserial primary key,
  user_id uuid not null references public.whatnot_sellers(user_id) on delete cascade,
  card_id text not null references public.cards(id),
  url text not null check (url ~ '^https://(www\.)?whatnot\.com/[^\s<>"]+$' and length(url) <= 500),
  price numeric(10,2) not null check (price > 0 and price < 1000000),
  edition text not null default '',
  printing text not null default '',
  grader text not null default 'Raw' check (grader in ('Raw','PSA','BGS','CGC','SGC','TAG','ACE')),
  grade text not null default '' check (grade ~ '^(|10|[1-9](\.5)?)$'),
  condition text not null default '' check (condition in ('','NM','LP','MP','HP','DMG')),
  state text not null default 'active' check (state in ('active','sold','removed','pulled')),
  created_at timestamptz not null default now(),
  renewed_at timestamptz not null default now(),
  expires_at timestamptz not null,
  reminder_sent_at timestamptz,
  renew_token uuid not null default gen_random_uuid() unique,
  sold_at timestamptz,
  sale_id bigint references public.sales(id) on delete set null,
  pulled_note text
);
create index if not exists whatnot_listings_card on public.whatnot_listings (card_id) where state = 'active';
create index if not exists whatnot_listings_user on public.whatnot_listings (user_id, created_at desc);
create unique index if not exists whatnot_listings_one_active on public.whatnot_listings (url, card_id, edition, printing, grader, grade) where state = 'active';

alter table public.whatnot_sellers enable row level security;
alter table public.whatnot_listings enable row level security;
revoke all on public.whatnot_sellers, public.whatnot_listings from anon, authenticated;

-- PLACEHOLDER numbers for David.
create or replace function public.whatnot_rules()
returns jsonb language sql immutable as $$
  select jsonb_build_object('days', 7, 'remind_days', 2, 'max_active', 200, 'max_per_day', 50)
$$;

-- Public: active, unexpired Whatnot listings for one card (card page "For sale now").
create or replace function public.card_whatnot_listings(p_card_id text)
returns table(id bigint, url text, price numeric, edition text, printing text, grader text, grade text,
              condition text, seller text, first_seen_at timestamptz)
language sql stable security definer set search_path to 'public' as $$
  select l.id, l.url, l.price, l.edition, l.printing, l.grader, l.grade, l.condition, s.username, l.created_at
  from whatnot_listings l join whatnot_sellers s using (user_id)
  where l.card_id = p_card_id and l.state = 'active' and l.expires_at > now()
  order by l.price asc limit 50
$$;

-- Seller: my username + listings (active ones first, then the last 60 days of the rest).
create or replace function public.whatnot_me()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'Sign in first'; end if;
  return jsonb_build_object(
    'username', (select username from whatnot_sellers where user_id = u),
    'rules', whatnot_rules(),
    'listings', coalesce((select jsonb_agg(to_jsonb(x) order by x.live desc, x.created_at desc) from (
      select l.id, l.card_id, l.url, l.price, l.edition, l.printing, l.grader, l.grade, l.condition, l.state,
             l.created_at, l.expires_at, l.sold_at, (l.state = 'active' and l.expires_at > now()) live
      from whatnot_listings l where l.user_id = u
        and (l.state = 'active' or l.created_at > now() - interval '60 days')
      order by l.created_at desc limit 500) x), '[]'::jsonb));
end $$;

create or replace function public.whatnot_set_username(p_username text)
returns text language plpgsql security definer set search_path to 'public' as $$
declare u uuid := auth.uid(); n text := btrim(regexp_replace(coalesce(p_username,''), '^@+|^https?://(www\.)?whatnot\.com/user/', '', 'i'), ' /');
begin
  if u is null then raise exception 'Sign in first'; end if;
  if n !~ '^[A-Za-z0-9_.-]{2,40}$' then raise exception 'That doesn''t look like a Whatnot username'; end if;
  if exists (select 1 from whatnot_sellers where lower(username) = lower(n) and user_id <> u) then
    raise exception 'Another Jonin account already uses that Whatnot username. Message us if it''s yours.'; end if;
  insert into whatnot_sellers (user_id, username) values (u, n)
  on conflict (user_id) do update set username = excluded.username, updated_at = now();
  return n;
end $$;

create or replace function public.whatnot_add(p_card_id text, p_url text, p_price numeric, p_edition text default '',
  p_printing text default '', p_grader text default 'Raw', p_grade text default '', p_condition text default '')
returns bigint language plpgsql security definer set search_path to 'public' as $$
declare u uuid := auth.uid(); r jsonb := whatnot_rules(); nid bigint; g text := coalesce(nullif(p_grader,''),'Raw');
begin
  if u is null then raise exception 'Sign in first'; end if;
  if not exists (select 1 from whatnot_sellers where user_id = u) then raise exception 'Add your Whatnot username first'; end if;
  if not exists (select 1 from cards where id = p_card_id) then raise exception 'Pick a card'; end if;
  if coalesce(p_url,'') !~ '^https://(www\.)?whatnot\.com/[^\s<>"]+$' then raise exception 'Paste a whatnot.com link'; end if;
  if (select count(*) from whatnot_listings where user_id = u and state = 'active' and expires_at > now()) >= (r->>'max_active')::int then
    raise exception 'You have the most listings allowed (%). Remove or mark some sold first.', r->>'max_active'; end if;
  if (select count(*) from whatnot_listings where user_id = u and created_at > now() - interval '1 day') >= (r->>'max_per_day')::int then
    raise exception 'That''s the most new listings for today (%). Try again tomorrow.', r->>'max_per_day'; end if;
  insert into whatnot_listings (user_id, card_id, url, price, edition, printing, grader, grade, condition, expires_at)
  values (u, p_card_id, btrim(p_url), round(p_price, 2), coalesce(p_edition,''), coalesce(p_printing,''), g,
          case when g = 'Raw' then '' else coalesce(p_grade,'') end,
          case when g = 'Raw' then coalesce(p_condition,'') else '' end,
          now() + make_interval(days => (r->>'days')::int))
  returning id into nid;
  return nid;
exception when unique_violation then
  raise exception 'That listing is already up for this card';
end $$;

-- renew | sold | remove | price (with p_price). Sold logs a pending sale for David to OK.
create or replace function public.whatnot_act(p_id bigint, p_action text, p_price numeric default null)
returns text language plpgsql security definer set search_path to 'public' as $$
declare u uuid := auth.uid(); l whatnot_listings; s text; sid bigint;
begin
  if u is null then raise exception 'Sign in first'; end if;
  select * into l from whatnot_listings where id = p_id and user_id = u for update;
  if not found then raise exception 'Listing not found'; end if;
  if l.state in ('sold','pulled') then raise exception 'This listing can''t be changed anymore'; end if;
  if p_action = 'renew' then
    update whatnot_listings set state = 'active', renewed_at = now(), reminder_sent_at = null,
      expires_at = now() + make_interval(days => (whatnot_rules()->>'days')::int) where id = p_id;
  elsif p_action = 'remove' then
    update whatnot_listings set state = 'removed' where id = p_id;
  elsif p_action = 'price' then
    if p_price is null or p_price <= 0 or p_price >= 1000000 then raise exception 'Enter a price'; end if;
    update whatnot_listings set price = round(p_price, 2) where id = p_id;
  elsif p_action = 'sold' then
    select username into s from whatnot_sellers where user_id = u;
    insert into sales (card_id, title, price, grade, sold_at, source, url, printing, edition, grader, sale_type,
                       price_basis, external_id, status, condition, condition_source, match_reason)
    values (l.card_id, 'Whatnot sale by @' || s || ' (seller marked sold on Jonin)', coalesce(p_price, l.price),
            l.grade, now(), 'Whatnot', l.url, l.printing, l.edition, l.grader, 'buy_it_now', 'sold',
            'whatnot:' || l.id, 'pending', nullif(l.condition,''), case when l.condition <> '' then 'seller' end,
            'Whatnot seller @' || s || ' marked this listing sold on jonin.cards/whatnot')
    on conflict (external_id) do nothing returning id into sid;
    update whatnot_listings set state = 'sold', sold_at = now(), sale_id = sid where id = p_id;
  else raise exception 'Unknown action'; end if;
  return p_action;
end $$;

-- One-click "Still for sale" from the reminder email (no sign-in needed; the token is the key).
create or replace function public.whatnot_renew_token(p_token uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare l whatnot_listings; d int := (whatnot_rules()->>'days')::int;
begin
  select * into l from whatnot_listings where renew_token = p_token for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if l.state <> 'active' then return jsonb_build_object('ok', false, 'reason', l.state, 'card_id', l.card_id); end if;
  update whatnot_listings set renewed_at = now(), reminder_sent_at = null, expires_at = now() + make_interval(days => d)
  where id = l.id;
  return jsonb_build_object('ok', true, 'card_id', l.card_id, 'days', d, 'price', l.price);
end $$;

-- For the whatnot-remind Edge Function (service role): listings ending within remind_days, not yet reminded.
create or replace function public.whatnot_due_reminders()
returns table(listing_id bigint, user_id uuid, email text, username text, card_id text, card_name text, price numeric,
              edition text, printing text, grader text, grade text, expires_at timestamptz, renew_token uuid)
language sql stable security definer set search_path to 'public' as $$
  select l.id, l.user_id, a.email::text, s.username, l.card_id, c.name, l.price, l.edition, l.printing, l.grader, l.grade,
         l.expires_at, l.renew_token
  from whatnot_listings l join whatnot_sellers s using (user_id) join auth.users a on a.id = l.user_id
  join cards c on c.id = l.card_id
  where l.state = 'active' and l.reminder_sent_at is null and l.expires_at > now()
    and l.expires_at <= now() + make_interval(days => (whatnot_rules()->>'remind_days')::int)
    and a.email is not null
  order by l.user_id, l.expires_at limit 500
$$;

create or replace function public.kick_whatnot_remind()
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if exists (select 1 from whatnot_listings l where l.state = 'active' and l.reminder_sent_at is null and l.expires_at > now()
             and l.expires_at <= now() + make_interval(days => (whatnot_rules()->>'remind_days')::int)) then
    perform net.http_post(
      url := 'https://cfzpayanhvvqtkuqfgof.supabase.co/functions/v1/whatnot-remind',
      headers := jsonb_build_object('Content-Type','application/json',
                 'x-drain-token', (select value from app_secrets where name='drain_token')),
      body := '{}'::jsonb, timeout_milliseconds := 60000);
  end if;
end $$;

-- Admin (Jonin Hub).
create or replace function public.admin_whatnot()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return jsonb_build_object(
    'sellers', coalesce((select jsonb_agg(to_jsonb(x) order by x.active desc, x.created_at desc) from (
      select s.user_id, s.username, s.created_at, a.email::text email,
        count(l.id) filter (where l.state = 'active' and l.expires_at > now()) active,
        count(l.id) filter (where l.state = 'sold') sold, count(l.id) total
      from whatnot_sellers s join auth.users a on a.id = s.user_id left join whatnot_listings l using (user_id)
      group by s.user_id, s.username, s.created_at, a.email) x), '[]'::jsonb),
    'listings', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
      select l.id, s.username, l.card_id, c.name card_name, l.url, l.price, l.edition, l.printing, l.grader, l.grade,
             l.condition, l.state, l.created_at, l.expires_at, l.sold_at, l.pulled_note,
             (l.state = 'active' and l.expires_at > now()) live
      from whatnot_listings l join whatnot_sellers s using (user_id) join cards c on c.id = l.card_id
      where l.state = 'active' or l.created_at > now() - interval '30 days'
      order by l.created_at desc limit 500) x), '[]'::jsonb));
end $$;

create or replace function public.admin_whatnot_pull(p_id bigint, p_note text default null)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  update whatnot_listings set state = 'pulled', pulled_note = p_note where id = p_id;
end $$;

revoke all on function public.whatnot_due_reminders(), public.kick_whatnot_remind() from public, anon, authenticated;
revoke all on function public.whatnot_me(), public.whatnot_set_username(text), public.whatnot_add(text,text,numeric,text,text,text,text,text),
  public.whatnot_act(bigint,text,numeric), public.admin_whatnot(), public.admin_whatnot_pull(bigint,text) from public, anon;
grant execute on function public.whatnot_me(), public.whatnot_set_username(text), public.whatnot_add(text,text,numeric,text,text,text,text,text),
  public.whatnot_act(bigint,text,numeric), public.admin_whatnot(), public.admin_whatnot_pull(bigint,text) to authenticated;
grant execute on function public.card_whatnot_listings(text), public.whatnot_renew_token(uuid), public.whatnot_rules() to anon, authenticated;

select cron.schedule('whatnot-remind', '23 * * * *', $$select public.kick_whatnot_remind()$$);
