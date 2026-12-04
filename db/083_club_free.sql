-- 083 Jonin goes free for collectors (David, Dec 4 2026).
-- Why: affiliate links earned ~$100 in ~10 days (mostly Discord + IG Stories) while Jonin Club had no paying members.
-- Decisions (David):
--   * want-list alerts, sealed alerts and the exact pricing tools (estimates, average sale, every sale) are free for
--     every signed-in member; signed-out visitors keep the free price range + last 5 sales.
--   * spreadsheet export free for everyone.
--   * all Discord alert channels open to everyone (role sync gives the Club role to every linked member).
--   * checkout hidden on the site; Stripe stays set up (dormant) for a future vendor / leads tier.
--   * permanent Founder badge for everyone who had Club through founding, scroll rewards or a gift from David
--     (not the one Stripe test account). No emails.
--   * scroll free-month rewards stop (nothing left to unlock).
--
-- One switch controls it: jonin_switches.club_free. Turn it off and everything goes back to membership-only.
-- has_club(uid) = signed in and (club_free on, or an active membership row).

insert into public.jonin_switches (key, value, note, updated_at)
values ('club_free', true, 'Jonin Club features free for every signed-in member (db/083, Dec 4 2026)', now())
on conflict (key) do update set value = true, note = excluded.note, updated_at = now();

insert into public.jonin_switches (key, value, note, updated_at)
values ('reward_50_paused', true, 'Scroll free-month rewards stopped: Club is free (db/083)', now())
on conflict (key) do update set value = true, note = excluded.note, updated_at = now();

create or replace function public.has_club(p_uid uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select p_uid is not null and (
    coalesce((select value from public.jonin_switches where key = 'club_free'), false)
    or exists (select 1 from public.memberships m where m.user_id = p_uid and m.active and (m.until is null or m.until > now())));
$function$;
revoke all on function public.has_club(uuid) from public;
grant execute on function public.has_club(uuid) to authenticated, service_role;

create or replace function public.my_club_active()
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select public.has_club(auth.uid());
$function$;

-- 'free' tells the site the features are open to everyone (checkout hidden, no Club pitch)
create or replace function public.club_status()
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select jsonb_build_object(
    'founding', coalesce(m.founding and m.until is null, false),
    'active',   public.has_club(me.uid),
    'free',     coalesce((select value from public.jonin_switches where key = 'club_free'), false),
    'until',    m.until,
    'source',   m.source,
    'subscribed', s.status in ('active', 'trialing', 'past_due'),
    'plan',     s.plan,
    'cancel_at_period_end', coalesce(s.cancel_at_period_end, false))
  from (select auth.uid() uid) me
  left join memberships m on m.user_id = me.uid
  left join stripe_subscriptions s on s.user_id = me.uid
  where me.uid is not null
$function$;

create or replace function public.member_card_comps(p_card_id text)
 returns table(printing text, edition text, grader text, grade text, price numeric, sold_at timestamp with time zone, sale_type text, url text, condition text)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select coalesce(s.printing,''), coalesce(s.edition,''), coalesce(s.grader,'Raw'), coalesce(s.grade,''),
         s.price, s.sold_at, s.sale_type, case when s.url ~ '^https://' then s.url end,
         case when coalesce(s.grader,'Raw') = 'Raw' and s.condition in ('NM','LP','MP','HP','DMG') then s.condition end
  from sales_for_prices s
  where s.card_id = p_card_id
    and public.has_club(auth.uid())
  order by s.sold_at desc
  limit 200;
$function$;

create or replace function public.member_card_sales(p_card_id text)
 returns table(printing text, edition text, grader text, grade text, price numeric, sold_at timestamp with time zone, sale_type text, url text)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select coalesce(s.printing,''), coalesce(s.edition,''), coalesce(s.grader,'Raw'), coalesce(s.grade,''),
         s.price, s.sold_at, s.sale_type, case when s.url ~ '^https://' then s.url end
  from sales_for_prices s
  where s.card_id = p_card_id
    and public.has_club(auth.uid())
  order by s.sold_at desc
  limit 200;
$function$;

-- price tables: readable by any member with Club access (everyone signed in while club_free is on)
drop policy if exists "members read price ranges" on public.price_ranges;
create policy "members read price ranges" on public.price_ranges for select to authenticated
  using (public.has_club((select auth.uid())));
drop policy if exists "members read price estimates" on public.price_estimates;
create policy "members read price estimates" on public.price_estimates for select to authenticated
  using (public.has_club((select auth.uid())));
drop policy if exists "members read cond estimates" on public.price_estimates_cond;
create policy "members read cond estimates" on public.price_estimates_cond for select to authenticated
  using (public.has_club((select auth.uid())));

-- Discord: every linked member gets the Club role while club_free is on
create or replace function public.discord_role_plan()
 returns table(discord_id text, user_id uuid, action text)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  with club as (
    select l.discord_id, l.user_id from public.discord_links() l
    where public.has_club(l.user_id)
  )
  select c.discord_id, c.user_id, 'add' from club c
  left join public.discord_role_sync s on s.discord_id = c.discord_id
  where coalesce(s.has_role, false) = false
    and (s.discord_id is null or s.last_status is distinct from 404 or s.updated_at < now() - interval '1 hour')
  union all
  select s.discord_id, s.user_id, 'remove' from public.discord_role_sync s
  where s.has_role and not exists (select 1 from club c where c.discord_id = s.discord_id)
$function$;

-- Card want-list alerts: same as before, membership join swapped for has_club
create or replace function public.jonin_queue_alerts(p_external_ids text[])
 returns table(send_id bigint, channel text, discord_user_id text, email text, card_id text, card_name text, card_number text, set_name text, title text, price numeric, kind text, grader text, grade text, printing text, edition text, url text, image_url text, max_price numeric)
 language plpgsql
 security definer
 set search_path to 'public'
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
    where public.has_club(w.user_id)
      and l.first_seen_at >= w.created_at - interval '10 minutes'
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

-- Sealed alerts: same swap
create or replace function public.sealed_alert_hits(p_external_ids text[])
 returns table(want_id bigint, uid uuid, lid bigint, pid text, fseen timestamp with time zone)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  with l as (
    select l.*, nullif(l.edition, '') as v_ed from sealed_listings l
    where l.external_id = any(p_external_ids) and l.state = 'active' and l.product_id is not null
  ),
  hits0 as (
    select w.id as want_id, w.user_id as uid, l.id as lid, l.product_id as pid, l.first_seen_at as fseen
    from l
    join sealed_alert_wants w on w.active and public.sealed_alert_hit(w.product_id, l.product_id, w.include_unknown)
    where public.has_club(w.user_id)
      and l.first_seen_at >= w.created_at - interval '10 minutes'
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
$function$;

-- Founder badges (David): everyone who had Club through founding, a scroll reward or a gift becomes a permanent
-- founding member. The Stripe test account (source 'paid') is left alone. No popup, no email.
update public.memberships
set founding = true, until = null, active = true, upgrade_notice = null,
    note = coalesce(note || ' · ', '') || 'Founder badge (Club went free, Dec 4 2026)'
where source in ('founding', 'reward', 'free') and not founding;
update public.memberships set upgrade_notice = null where founding and upgrade_notice is not null;
