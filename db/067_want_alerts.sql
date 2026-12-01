-- 067 Want-list alerts rework (David, Dec 1 2026). Applied to Supabase on 2026-12-01 (migration want_alerts).
-- Alerts are Jonin Club's main feature. Decisions: members turn an alert on per Want (or from any card), can set any
-- filter, every NEW matching listing alerts instantly (the Railway scanner's 1-minute Naruto search calls
-- jonin_queue_alerts), Discord DM and/or email. Club only (matcher already requires an active membership).
--
-- Filters on alert_wants (null / empty = any):
--   printings[], editions[]      versions to match ("Normal", "Diamond foil" / "1st Edition", "Unlimited")
--   graded                       true = slabs only, false = raw only, null = either
--   graders[], min_grade         slabs only (PSA, BGS, CGC ...), lowest grade
--   conditions[]                 raw only: NM, LP, MP, HP, DMG
--   formats[]                    BIN, AUCTION, OFFER (Buy It Now / auction / accepts offers)
--   min_price, max_price
--   include_unknown              PLACEHOLDER default true: listings whose title doesn't say the version, edition or
--                                condition still alert (sellers often leave them out). Member can turn it off.
-- New listings only: a listing alerts only if first seen after the alert was made (minus 10 min, PLACEHOLDER), so a
-- new alert never floods old listings.
-- Old single-value columns (printing, edition, grader, format) are copied into the arrays and dropped.

alter table public.alert_wants
  add column if not exists printings text[],
  add column if not exists editions text[],
  add column if not exists graders text[],
  add column if not exists conditions text[],
  add column if not exists formats text[],
  add column if not exists min_price numeric,
  add column if not exists include_unknown boolean not null default true,
  add column if not exists from_want boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

update public.alert_wants set
  printings = case when printing is not null then array[printing] end,
  editions  = case when edition  is not null then array[edition]  end,
  graders   = case when grader   is not null then array[grader]   end,
  formats   = case when format = 'AUCTION' then array['AUCTION'] when format is not null then array['BIN'] end
where printing is not null or edition is not null or grader is not null or format is not null;

alter table public.alert_wants drop column if exists printing, drop column if exists edition,
  drop column if exists grader, drop column if exists format;

create index if not exists alert_wants_card_active_idx on public.alert_wants(card_id) where active;

-- ---------------------------------------------------------------------------------------------------------------
-- Matcher (called by sleepers-scanner jonin_feed.py with the external ids of listings it just saved).
create or replace function public.jonin_queue_alerts(p_external_ids text[])
 returns table(send_id bigint, channel text, discord_user_id text, email text, card_id text, card_name text,
               card_number text, set_name text, title text, price numeric, kind text, grader text, grade text,
               printing text, edition text, url text, image_url text, max_price numeric)
 language plpgsql security definer set search_path to 'public'
as $function$
#variable_conflict use_column
begin
  if coalesce((select value from jonin_switches where key = 'alerts_paused'), false) then
    return;
  end if;
  return query
  with l as (
    select l.*,
           nullif(nullif(l.printing, '?'), '') as v_print,
           nullif(nullif(l.edition, '?'), '') as v_ed,
           case when upper(coalesce(l.condition, '')) in ('NM','LP','MP','HP','DMG') then upper(l.condition) end as v_cond,
           coalesce(l.grader, 'Raw') <> 'Raw' as is_slab,
           case when l.grade ~ '^[0-9.]+' then substring(l.grade from '^[0-9.]+')::numeric end as g_num
    from listings l
    where l.external_id = any(p_external_ids) and l.state = 'active'
  ),
  hits as (
    select w.id as want_id, w.user_id as uid, w.max_price as wmax, l.id as lid, l.card_id as cid,
           l.first_seen_at as fseen, l.title as ltitle, l.price as lprice, l.kind as lkind, l.grader as lgrader,
           l.grade as lgrade, l.printing as lprinting, l.edition as ledition, l.url as lurl, l.image_url as limg
    from l
    join alert_wants w on w.card_id = l.card_id and w.active
    join memberships m on m.user_id = w.user_id and m.active and (m.until is null or m.until > now())
    where l.first_seen_at >= w.created_at - interval '10 minutes'
      and (cardinality(coalesce(w.printings, '{}')) = 0 or l.v_print = any(w.printings) or (l.v_print is null and w.include_unknown))
      and (cardinality(coalesce(w.editions,  '{}')) = 0 or l.v_ed    = any(w.editions)  or (l.v_ed    is null and w.include_unknown))
      and (w.graded is null or w.graded = l.is_slab)
      and (cardinality(coalesce(w.graders, '{}')) = 0 or not l.is_slab or l.grader = any(w.graders))
      and (w.min_grade is null or not l.is_slab or l.g_num >= w.min_grade)
      and (cardinality(coalesce(w.conditions, '{}')) = 0 or l.is_slab or l.v_cond = any(w.conditions) or (l.v_cond is null and w.include_unknown))
      and (cardinality(coalesce(w.formats, '{}')) = 0
           or ('BIN' = any(w.formats) and l.kind = 'FIXED_PRICE')
           or ('AUCTION' = any(w.formats) and l.kind = 'AUCTION')
           or ('OFFER' = any(w.formats) and coalesce(l.best_offer, false)))
      and (w.min_price is null or l.price >= w.min_price)
      and (w.max_price is null or l.price <= w.max_price)
  ),
  chans as (
    select h.*, 'discord'::text as ch, p.discord_user_id as did, null::text as em
    from hits h join alert_prefs p on p.user_id = h.uid
    where p.discord_on and p.discord_user_id is not null
    union all
    select h.*, 'email'::text, null::text, p.email
    from hits h join alert_prefs p on p.user_id = h.uid
    where p.email_on and p.email is not null
  ),
  ins as (
    insert into alert_sends as a (want_id, listing_id, channel, status, listed_at, card_id)
    select c.want_id, c.lid, c.ch, 'queued', c.fseen, c.cid from chans c
    on conflict (want_id, listing_id, channel) do nothing
    returning a.id as sid, a.want_id as swant, a.listing_id as slid, a.channel as sch
  )
  select ins.sid, ins.sch, c.did, c.em, c.cid, cd.name, cd.number, s.name,
         c.ltitle, c.lprice, c.lkind, c.lgrader, c.lgrade, c.lprinting, c.ledition, c.lurl, c.limg, c.wmax
  from ins
  join chans c on c.want_id = ins.swant and c.lid = ins.slid and c.ch = ins.sch
  join cards cd on cd.id = c.cid
  left join sets s on s.id = cd.set_id;
end $function$;
revoke all on function public.jonin_queue_alerts(text[]) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Member side (used by /alerts/ on jonin.cards).

-- Is this member in Jonin Club right now?
create or replace function public.my_club_active()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships m where m.user_id = auth.uid() and m.active and (m.until is null or m.until > now()));
$$;

-- Delivery settings, filling in the sign-in email and the Discord id (when they signed in with Discord) on first use.
create or replace function public.my_alert_prefs()
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare uid uuid := auth.uid(); did text; em text; p alert_prefs;
begin
  if uid is null then raise exception 'sign in first'; end if;
  select i.provider_id into did from auth.identities i where i.user_id = uid and i.provider = 'discord' limit 1;
  select u.email into em from auth.users u where u.id = uid;
  insert into alert_prefs (user_id, discord_user_id, discord_on, email, email_on, updated_at)
  values (uid, did, did is not null, em, true, now())
  on conflict (user_id) do update set
    discord_user_id = coalesce(alert_prefs.discord_user_id, excluded.discord_user_id),
    email = coalesce(alert_prefs.email, excluded.email)
  returning * into p;
  return jsonb_build_object('discord_on', p.discord_on, 'email_on', p.email_on, 'email', p.email,
                            'discord_linked', p.discord_user_id is not null, 'club', public.my_club_active());
end $$;

create or replace function public.my_alert_prefs_save(p_discord_on boolean, p_email_on boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  perform public.my_alert_prefs();
  update alert_prefs set discord_on = coalesce(p_discord_on, false) and discord_user_id is not null,
                         email_on = coalesce(p_email_on, false), updated_at = now()
  where user_id = auth.uid();
  return public.my_alert_prefs();
end $$;

-- Everything the /alerts/ page shows: the member's alerts (with send counts) and their collection Wants.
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
        from collection_items c where c.user_id = auth.uid() and c.kind = 'want' and c.qty > 0), '[]'::jsonb));
$$;

-- Create or update one alert. p = {id?, card_id, active, printings, editions, graded, graders, min_grade,
-- conditions, formats, min_price, max_price, include_unknown, from_want}. Club only. Max 200 alerts (PLACEHOLDER).
create or replace function public.my_alert_save(p jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); rid bigint; cid text := p->>'card_id';
begin
  if uid is null then raise exception 'sign in first'; end if;
  if not public.my_club_active() then raise exception 'Alerts are part of Jonin Club'; end if;
  if cid is null or not exists (select 1 from cards where id = cid) then raise exception 'unknown card'; end if;
  if (p->>'id') is null and (select count(*) from alert_wants where user_id = uid) >= 200 then
    raise exception 'You have 200 alerts, the most for now. Delete one to add another.';
  end if;
  if (p->>'id') is null then
    insert into alert_wants (user_id, card_id, active, from_want) values (uid, cid, true, coalesce((p->>'from_want')::boolean, false))
    returning id into rid;
  else
    rid := (p->>'id')::bigint;
    if not exists (select 1 from alert_wants where id = rid and user_id = uid) then raise exception 'not your alert'; end if;
  end if;
  update alert_wants set
    active = coalesce((p->>'active')::boolean, true),
    printings  = nullif(array(select jsonb_array_elements_text(coalesce(p->'printings',  '[]'))), '{}'),
    editions   = nullif(array(select jsonb_array_elements_text(coalesce(p->'editions',   '[]'))), '{}'),
    graded     = (p->>'graded')::boolean,
    graders    = nullif(array(select jsonb_array_elements_text(coalesce(p->'graders',    '[]'))), '{}'),
    min_grade  = nullif(p->>'min_grade', '')::numeric,
    conditions = nullif(array(select upper(x) from jsonb_array_elements_text(coalesce(p->'conditions', '[]')) x
                              where upper(x) in ('NM','LP','MP','HP','DMG')), '{}'),
    formats    = nullif(array(select upper(x) from jsonb_array_elements_text(coalesce(p->'formats', '[]')) x
                              where upper(x) in ('BIN','AUCTION','OFFER')), '{}'),
    min_price  = nullif(p->>'min_price', '')::numeric,
    max_price  = nullif(p->>'max_price', '')::numeric,
    include_unknown = coalesce((p->>'include_unknown')::boolean, true),
    updated_at = now()
  where id = rid;
  return rid;
end $$;

create or replace function public.my_alert_delete(p_id bigint)
returns void language sql security definer set search_path = public as $$
  delete from alert_wants where id = p_id and user_id = auth.uid();
$$;

-- The member's recent alerts (what was sent), newest first.
create or replace function public.my_alert_history(p_limit int default 30)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'sent_at' desc), '[]'::jsonb) from (
    select jsonb_build_object('sent_at', max(s.sent_at), 'card_id', l.card_id, 'title', l.title, 'price', l.price,
                              'url', l.url, 'image_url', l.image_url, 'state', l.state) x
    from alert_sends s join alert_wants w on w.id = s.want_id and w.user_id = auth.uid()
    join listings l on l.id = s.listing_id
    where s.status = 'sent'
    group by l.id order by max(s.sent_at) desc limit least(coalesce(p_limit, 30), 100)) t;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Owner side (Jonin Hub → Alerts).
create or replace function public.admin_alerts_overview()
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  return jsonb_build_object(
    'paused', coalesce((select value from jonin_switches where key = 'alerts_paused'), false),
    'members', (select count(distinct user_id) from alert_wants where active),
    'alerts', (select count(*) from alert_wants where active),
    'sent_24h', (select count(*) from alert_sends where status = 'sent' and sent_at > now() - interval '24 hours'),
    'sent_7d', (select count(*) from alert_sends where status = 'sent' and sent_at > now() - interval '7 days'),
    'failed_7d', (select count(*) from alert_sends where status = 'failed' and sent_at > now() - interval '7 days'),
    'queued', (select count(*) from alert_sends where status = 'queued'),
    'last_listing_seen', (select max(first_seen_at) from listings),
    'by_member', coalesce((select jsonb_agg(r order by r->>'alerts' desc) from (
        select jsonb_build_object('email', u.email, 'handle', pr.handle, 'alerts', count(*) filter (where w.active),
               'paused_alerts', count(*) filter (where not w.active),
               'discord', coalesce(ap.discord_on and ap.discord_user_id is not null, false),
               'email_on', coalesce(ap.email_on, false),
               'club', exists (select 1 from memberships m where m.user_id = w.user_id and m.active and (m.until is null or m.until > now())),
               'sent_7d', (select count(*) from alert_sends s join alert_wants w2 on w2.id = s.want_id
                           where w2.user_id = w.user_id and s.status = 'sent' and s.sent_at > now() - interval '7 days')) r
        from alert_wants w join auth.users u on u.id = w.user_id
        left join profiles pr on pr.id = w.user_id left join alert_prefs ap on ap.user_id = w.user_id
        group by w.user_id, u.email, pr.handle, ap.discord_on, ap.discord_user_id, ap.email_on) t), '[]'::jsonb),
    'top_cards', coalesce((select jsonb_agg(r) from (
        select jsonb_build_object('card_id', w.card_id, 'name', c.name, 'number', c.number, 'watchers', count(distinct w.user_id)) r
        from alert_wants w join cards c on c.id = w.card_id where w.active
        group by w.card_id, c.name, c.number order by count(distinct w.user_id) desc limit 15) t), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(r) from (
        select jsonb_build_object('sent_at', s.sent_at, 'channel', s.channel, 'status', s.status, 'error', s.error,
               'email', u.email, 'card', c.name || ' ' || c.number, 'price', l.price, 'url', l.url,
               'delay_min', round(extract(epoch from (s.sent_at - l.first_seen_at)) / 60.0, 1)) r
        from alert_sends s join alert_wants w on w.id = s.want_id join auth.users u on u.id = w.user_id
        join listings l on l.id = s.listing_id join cards c on c.id = l.card_id
        order by s.id desc limit 40) t), '[]'::jsonb));
end $$;

create or replace function public.admin_alerts_pause(p_paused boolean)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  insert into jonin_switches (key, value) values ('alerts_paused', p_paused)
  on conflict (key) do update set value = excluded.value;
  return p_paused;
end $$;

do $$ declare f text; begin
  foreach f in array array['my_club_active()','my_alert_prefs()','my_alert_prefs_save(boolean,boolean)','my_alerts()',
    'my_alert_save(jsonb)','my_alert_delete(bigint)','my_alert_history(integer)','admin_alerts_overview()','admin_alerts_pause(boolean)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
