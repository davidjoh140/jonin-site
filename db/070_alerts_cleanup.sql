-- 070 Alerts cleanup (David, Dec 1 2026). Applied to Supabase on 2026-12-01 (migration alerts_cleanup).
-- 1. No double alerts: when two of a member's alerts match the same listing, they get it once (lowest alert id wins).
-- 2. my_alert_quick(card): one-tap alert from a card page (no filters), or the member's existing alert for that card.
-- 3. my_header_counts(): the header's message dot and alerts bell in one call instead of two.
-- 4. my_alert_prefs() adds discord_failing: the latest Discord DM to this member failed in the last 7 days
--    (usually: they left the Jonin Discord, so the bot can't reach them).
-- 5. Inbox tidy-up: daily pg_cron job deletes site alerts older than 30 days (PLACEHOLDER) whose listing has ended.
-- 6. The old 2-argument my_alert_prefs_save (before "on the site") is no longer callable from the site.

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
  hits0 as (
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
  hits as (
    -- one alert per member per listing, even if several of their alerts match; skip listings they were already sent
    select distinct on (h.uid, h.lid) h.* from hits0 h
    where not exists (select 1 from alert_sends s2 join alert_wants w2 on w2.id = s2.want_id
                      where s2.listing_id = h.lid and w2.user_id = h.uid and s2.want_id <> h.want_id)
    order by h.uid, h.lid, h.want_id
  ),
  site as (
    insert into alert_sends as a (want_id, listing_id, channel, status, listed_at, card_id, sent_at)
    select h.want_id, h.lid, 'site', 'sent', h.fseen, h.cid, now()
    from hits h join alert_prefs p on p.user_id = h.uid where p.site_on
    on conflict (want_id, listing_id, channel) do nothing
    returning a.id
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

create or replace function public.my_alert_quick(p_card text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); rid bigint;
begin
  if uid is null then raise exception 'sign in first'; end if;
  if not public.my_club_active() then raise exception 'Alerts are part of Jonin Club'; end if;
  if not exists (select 1 from cards where id = p_card) then raise exception 'unknown card'; end if;
  select id into rid from alert_wants where user_id = uid and card_id = p_card order by active desc, id limit 1;
  if rid is not null then
    update alert_wants set active = true, updated_at = now() where id = rid;
    return jsonb_build_object('id', rid, 'created', false);
  end if;
  if (select count(*) from alert_wants where user_id = uid) >= 200 then
    raise exception 'You have 200 alerts, the most for now. Delete one to add another.';
  end if;
  perform public.my_alert_prefs();
  insert into alert_wants (user_id, card_id, active) values (uid, p_card, true) returning id into rid;
  return jsonb_build_object('id', rid, 'created', true);
end $$;

create or replace function public.my_header_counts()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('messages', coalesce(public.my_unread_messages(), 0), 'alerts', public.my_alert_unread());
$$;

create or replace function public.my_alert_prefs()
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare uid uuid := auth.uid(); did text; em text; p alert_prefs; failing boolean;
begin
  if uid is null then raise exception 'sign in first'; end if;
  select i.provider_id into did from auth.identities i where i.user_id = uid and i.provider = 'discord' limit 1;
  select u.email into em from auth.users u where u.id = uid;
  insert into alert_prefs (user_id, discord_user_id, discord_on, email, email_on, site_on, updated_at)
  values (uid, did, false, em, false, true, now())
  on conflict (user_id) do update set
    discord_user_id = coalesce(excluded.discord_user_id, alert_prefs.discord_user_id),
    email = coalesce(alert_prefs.email, excluded.email)
  returning * into p;
  select s.status = 'failed' into failing
  from alert_sends s join alert_wants w on w.id = s.want_id
  where w.user_id = uid and s.channel = 'discord' and s.status in ('sent','failed') and s.sent_at > now() - interval '7 days'
  order by s.sent_at desc limit 1;
  return jsonb_build_object('site_on', p.site_on, 'discord_on', p.discord_on, 'email_on', p.email_on, 'email', p.email,
                            'discord_linked', p.discord_user_id is not null, 'discord_failing', coalesce(failing, false) and p.discord_on,
                            'club', public.my_club_active());
end $$;

revoke all on function public.my_alert_prefs_save(boolean, boolean) from public, anon, authenticated;

do $$ declare f text; begin
  foreach f in array array['my_alert_quick(text)','my_header_counts()']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

select cron.schedule('alerts-site-prune', '17 9 * * *', $c$
  delete from public.alert_sends s using public.listings l
  where s.channel = 'site' and s.listing_id = l.id and l.state <> 'active' and s.sent_at < now() - interval '30 days'
$c$);
