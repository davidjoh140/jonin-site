-- One-click unsubscribe for Jonin alert emails (EPN messaging application / CAN-SPAM, Dec 5 2026).
--
-- * app_secrets.unsub_secret signs unsubscribe links: token = hex HMAC-SHA256(secret, lower(email)).
--   Made here in the database so the value never sits in the repo. Read by the `unsubscribe` edge function,
--   by send-sealed-alerts and by sleepers-scanner (jonin_feed.py) to build the links.
-- * The `unsubscribe` edge function turns alert_prefs.email_on off for that address.
-- * sealed_alert_outbox now skips email rows whose member has since turned email off, so nothing already
--   queued goes out after an unsubscribe (card alerts are queued and sent in the same step, so they already can't).

insert into app_secrets (name, value)
values ('unsub_secret', replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))
on conflict (name) do nothing;

create or replace function public.sealed_alert_outbox(p_limit integer default 50)
 returns table(send_id bigint, channel text, discord_user_id text, email text, product_id text, product_name text,
               product_slug text, set_name text, title text, price numeric, kind text, edition text, url text,
               image_url text, ends_at timestamp with time zone, max_price numeric)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select s.id, s.channel, p.discord_user_id, p.email, pr.id, pr.name, pr.slug, st.name, l.title, l.price, l.kind,
         nullif(l.edition, ''), l.url, l.image_url, l.ends_at, w.max_price
  from sealed_alert_sends s
  join sealed_alert_wants w on w.id = s.want_id
  join alert_prefs p on p.user_id = w.user_id
  join sealed_listings l on l.id = s.listing_id
  join products pr on pr.id = w.product_id
  left join sets st on st.id = pr.set_id
  where s.status = 'queued' and s.channel in ('discord', 'email')
    and (s.channel <> 'email' or p.email_on)
  order by s.id limit least(coalesce(p_limit, 50), 200);
$function$;
