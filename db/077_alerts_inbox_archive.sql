-- 077 NOT APPLIED YET. Waiting on David's OK before it runs on prod (alerts page redesign, Dec 1).
-- Additive only: one nullable column, one new RPC, and my_alert_inbox returns a few more listing fields.
-- Nothing is deleted or renamed. The new /alerts/ page works without this; with it, members can archive an inbox
-- match (and undo it), and auctions show when they end.
--
-- alert_sends.dismissed_at: set when a member archives a site inbox match. Null = not archived.
-- my_alert_inbox(limit): same rows as before, plus dismissed, ends_at, condition, bids, best_offer, source.
-- my_alert_inbox_dismiss(id, on): archive (on = true) or restore (on = false) one of your own site inbox matches.

alter table public.alert_sends add column if not exists dismissed_at timestamptz;

create or replace function public.my_alert_inbox(p_limit integer default 50)
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select coalesce(jsonb_agg(x order by x->>'sent_at' desc), '[]'::jsonb) from (
    select jsonb_build_object('id', s.id, 'sent_at', s.sent_at, 'new', s.seen_at is null, 'card_id', l.card_id,
      'title', l.title, 'price', l.price, 'url', l.url, 'image_url', l.image_url, 'state', l.state, 'kind', l.kind,
      'grader', l.grader, 'grade', l.grade, 'printing', l.printing, 'edition', l.edition,
      'dismissed', s.dismissed_at is not null, 'ends_at', l.ends_at, 'condition', l.condition, 'bids', l.bids,
      'best_offer', l.best_offer, 'source', l.source) x
    from alert_sends s join alert_wants w on w.id = s.want_id and w.user_id = auth.uid()
    join listings l on l.id = s.listing_id
    where s.channel = 'site'
    order by s.sent_at desc limit least(coalesce(p_limit, 50), 200)) t;
$function$;

create or replace function public.my_alert_inbox_dismiss(p_id bigint, p_on boolean default true)
 returns void
 language sql
 security definer
 set search_path to 'public'
as $function$
  update alert_sends s set dismissed_at = case when p_on then now() else null end
  from alert_wants w
  where s.id = p_id and w.id = s.want_id and w.user_id = auth.uid() and s.channel = 'site';
$function$;

revoke all on function public.my_alert_inbox_dismiss(bigint, boolean) from public, anon;
grant execute on function public.my_alert_inbox_dismiss(bigint, boolean) to authenticated, service_role;
