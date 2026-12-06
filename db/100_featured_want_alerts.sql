-- 100 Featured slab want alerts (David, Dec 6 2026). NOT applied yet: apply in Supabase SQL editor, then deploy
-- the send-featured-alerts edge function (verify_jwt off), then merge the PR.
-- When a featured slab goes live, everyone who wants that card hears about it:
--   * who: members with the card on their collection Wants (always), plus members with an eBay alert on that card
--     whose filters the slab fits (grade, grader, edition/printing, price range, format). A slab with no price
--     ("Ask" / make offer) fits any price range. One notice per member per slab, so a renewal never re-sends.
--   * how: site bell (as before), plus Discord DM and email for members who turned those on in their alert
--     settings. Woken right away (pg_net) like sealed alerts; the send-featured-alerts edge function sends them.
--   * on site: "On your want list" badge on the slab and a homepage banner until seen or closed (featured-slabs.js,
--     my_featured_matches / my_featured_banner_close).
-- Adding a Want for a card that already has a live slab still only rings the bell (no DM / email).
-- PLACEHOLDERS for David: DM / email wording (edge function), banner shows newest unseen match only.
-- Slabs have no edition / printing columns: they're read from the slab note ("1st Edition · Diamond foil"). A note
-- that doesn't say counts as unknown and follows the alert's "include unknown" setting.

alter table public.featured_slab_notices
  add column if not exists via text not null default 'want',         -- want | alert | want_added
  add column if not exists discord_status text,                      -- null | queued | sent | failed
  add column if not exists email_status text,
  add column if not exists send_error text,
  add column if not exists banner_closed_at timestamptz;

-- Does a live slab fit one eBay alert's filters?
create or replace function public.featured_slab_fits(p_want public.alert_wants, p_slab public.featured_slabs)
returns boolean language plpgsql stable security definer set search_path to 'public' as $$
declare
  note text := lower(coalesce(p_slab.note, ''));
  g numeric := case when p_slab.grade ~ '^[0-9.]+' then substring(p_slab.grade from '^[0-9.]+')::numeric end;
  v_ed text; v_print text; c_print text[]; c_ed text[];
begin
  select c.printings, c.editions into c_print, c_ed from cards c where c.id = p_slab.card_id;
  -- edition: from the note, else the card's only edition
  v_ed := case when note ~ '1st|first ed' then '1st Edition' when note ~ 'unlimited' then 'Unlimited'
               when cardinality(coalesce(c_ed, '{}')) = 1 then c_ed[1] end;
  -- printing: the longest of the card's printings named in the note, else the card's only printing
  select x into v_print from unnest(coalesce(c_print, '{}')) x
   where length(x) > 0 and note like '%' || lower(x) || '%' order by length(x) desc limit 1;
  if v_print is null and cardinality(coalesce(c_print, '{}')) = 1 then v_print := c_print[1]; end if;

  return (p_want.graded is null or p_want.graded)
    and (cardinality(coalesce(p_want.graders, '{}')) = 0 or p_slab.grader = any(p_want.graders))
    and (p_want.min_grade is null or (g is not null and g >= p_want.min_grade))
    and (cardinality(coalesce(p_want.editions, '{}')) = 0 or v_ed = any(p_want.editions) or (v_ed is null and p_want.include_unknown))
    and (cardinality(coalesce(p_want.printings, '{}')) = 0 or v_print = any(p_want.printings) or (v_print is null and p_want.include_unknown))
    and (p_slab.price is null or p_want.max_price is null or p_slab.price <= p_want.max_price)
    and (p_slab.price is null or p_want.min_price is null or p_slab.price >= p_want.min_price)
    and (cardinality(coalesce(p_want.formats, '{}')) = 0
         or ('BIN' = any(p_want.formats) and p_slab.price is not null)
         or ('OFFER' = any(p_want.formats) and p_slab.price is null));
end $$;
revoke all on function public.featured_slab_fits(public.alert_wants, public.featured_slabs) from public, anon, authenticated;

-- Slab goes live (insert, approve, renew): make notices, queue Discord / email, wake the sender.
create or replace function public.featured_slab_notify() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare n_q int := 0; paused boolean := coalesce((select value from jonin_switches where key = 'alerts_paused'), false);
begin
  if new.status = 'live' and new.active and not new.sold and new.expires_at > now() then
    with who as (
      select ci.user_id as uid, 'want'::text as via from collection_items ci
       where ci.card_id = new.card_id and ci.kind = 'want' and ci.qty > 0
      union all
      select w.user_id, 'alert' from alert_wants w
       where w.card_id = new.card_id and w.active and public.featured_slab_fits(w, new)
    ), one as (
      select distinct on (uid) uid, via from who order by uid, (via = 'want') desc
    ), ins as (
      insert into featured_slab_notices (user_id, slab_id, via, discord_status, email_status)
      select o.uid, new.id, o.via,
             case when not paused and public.has_club(o.uid) and p.discord_on and p.discord_user_id is not null then 'queued' end,
             case when not paused and public.has_club(o.uid) and p.email_on and p.email is not null then 'queued' end
      from one o left join alert_prefs p on p.user_id = o.uid
      on conflict do nothing
      returning discord_status, email_status)
    select count(*) into n_q from ins where discord_status is not null or email_status is not null;

    if n_q > 0 then
      perform net.http_post(
        url := 'https://cfzpayanhvvqtkuqfgof.supabase.co/functions/v1/send-featured-alerts',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-drain-token', (select value from app_secrets where name = 'drain_token')),
        body := '{}'::jsonb, timeout_milliseconds := 60000);
    end if;
  end if;
  return new;
end $$;

-- Member adds a Want for a card with a live slab: bell only.
create or replace function public.featured_want_notify() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.kind = 'want' and coalesce(new.qty, 0) > 0 then
    insert into featured_slab_notices (user_id, slab_id, via)
    select new.user_id, f.id, 'want_added' from featured_slabs f
    where f.card_id = new.card_id and f.status = 'live' and f.active and not f.sold and f.expires_at > now()
    on conflict do nothing;
  end if;
  return new;
end $$;

-- What send-featured-alerts sends (service role only). One row per member + channel.
create or replace function public.featured_alert_outbox(p_limit int default 50)
returns table(user_id uuid, slab_id bigint, channel text, discord_user_id text, email text, card_id text,
              card_name text, card_number text, set_name text, grader text, grade text, price numeric,
              photo_url text, note text, vendor_name text, via text, live boolean)
language sql stable security definer set search_path to 'public' as $$
  select n.user_id, n.slab_id, ch.c, p.discord_user_id, p.email, f.card_id, c.name, c.number, s.name,
         f.grader, f.grade, f.price, f.photo_url, f.note, coalesce(v.name, f.vendor_name), n.via,
         (f.status = 'live' and f.active and not f.sold and f.expires_at > now())
  from featured_slab_notices n
  cross join lateral (values ('discord', n.discord_status), ('email', n.email_status)) ch(c, st)
  join featured_slabs f on f.id = n.slab_id
  join cards c on c.id = f.card_id
  left join sets s on s.id = c.set_id
  left join featured_vendors v on v.id = f.vendor_id
  join alert_prefs p on p.user_id = n.user_id
  where ch.st = 'queued'
  order by n.created_at limit least(coalesce(p_limit, 50), 200);
$$;
revoke all on function public.featured_alert_outbox(int) from public, anon, authenticated;
grant execute on function public.featured_alert_outbox(int) to service_role;

create or replace function public.featured_alert_mark(p_user uuid, p_slab bigint, p_channel text, p_error text)
returns void language sql security definer set search_path to 'public' as $$
  update featured_slab_notices set
    discord_status = case when p_channel = 'discord' then case when p_error is null then 'sent' else 'failed' end else discord_status end,
    email_status   = case when p_channel = 'email'   then case when p_error is null then 'sent' else 'failed' end else email_status end,
    send_error     = coalesce(p_error, send_error)
  where user_id = p_user and slab_id = p_slab;
$$;
revoke all on function public.featured_alert_mark(uuid, bigint, text, text) from public, anon, authenticated;
grant execute on function public.featured_alert_mark(uuid, bigint, text, text) to service_role;

-- Site: which live slabs are on my Wants / alerts (badge), and which one gets the homepage banner.
create or replace function public.my_featured_matches()
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object('slab_id', n.slab_id,
           'banner', n.seen_at is null and n.banner_closed_at is null) order by n.created_at desc), '[]'::jsonb)
  from featured_slab_notices n join featured_slabs f on f.id = n.slab_id
  where n.user_id = auth.uid() and f.status = 'live' and f.active and not f.sold and f.expires_at > now();
$$;
revoke all on function public.my_featured_matches() from public, anon;
grant execute on function public.my_featured_matches() to authenticated;

create or replace function public.my_featured_banner_close(p_slab bigint)
returns void language sql security definer set search_path to 'public' as $$
  update featured_slab_notices set banner_closed_at = now() where user_id = auth.uid() and slab_id = p_slab;
$$;
revoke all on function public.my_featured_banner_close(bigint) from public, anon;
grant execute on function public.my_featured_banner_close(bigint) to authenticated;
