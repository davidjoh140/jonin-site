-- New-lead alerts for vendors (David OK 2026-12-18). Applied as migration lead_alerts_142.
-- When David passes a vendor a collection (Jonin Hub > Pass to vendors inserts a lot_shares row with vendor_user_id),
-- the vendor gets a site alert: the header bell count goes up and the lot shows in their /alerts/ inbox.
-- Always sent, whatever their alert settings (David). Site only: no Discord DM or email.
-- One notice per vendor per lead: passing the same lead again doesn't alert twice.
create table if not exists public.lead_notices (
  id bigserial primary key,
  user_id uuid not null,
  share_id bigint not null references public.lot_shares(id) on delete cascade,
  hub_lead_id text,
  created_at timestamptz not null default now(),
  seen_at timestamptz
);
create index if not exists lead_notices_user on public.lead_notices (user_id, created_at desc);
alter table public.lead_notices enable row level security; -- read only through the RPCs below

create or replace function public.lot_share_notice() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.vendor_user_id is not null and not exists (
       select 1 from lead_notices n where n.user_id = new.vendor_user_id and n.hub_lead_id is not distinct from new.hub_lead_id) then
    insert into lead_notices (user_id, share_id, hub_lead_id) values (new.vendor_user_id, new.id, new.hub_lead_id);
  end if;
  return new;
end $$;
drop trigger if exists lot_share_notice on public.lot_shares;
create trigger lot_share_notice after insert on public.lot_shares for each row execute function public.lot_share_notice();

-- The signed-in vendor's lead alerts, newest first. Points at their newest live link for that lead (it may have been re-sent).
create or replace function public.my_lead_notices() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(x order by x->>'sent_at' desc), '[]'::jsonb) from (
    select jsonb_build_object('lead', true, 'id', null, 'sent_at', n.created_at, 'new', n.seen_at is null,
      'token', s.token, 'title', coalesce(nullif(s.title, ''), 'Naruto CCG lot'), 'note', coalesce(s.note, ''),
      'photo', s.photo_ns[1], 'photos', coalesce(array_length(s.photo_ns, 1), 0),
      'value', coalesce(nullif(l.value_range, ''), s.value_range, ''),
      'where', coalesce(nullif(concat_ws(', ', nullif(l.city, ''), nullif(l.state, '')), ''), nullif(l.town, ''), s.seller_contact->>'town', ''),
      'cards', coalesce(l.card_count, ''), 'asking', coalesce(nullif(l.asking, ''), s.seller_contact->>'asking', ''),
      'state', case when public.lot_share_live(s) then 'active' else 'ended' end) x
    from lead_notices n
    join lateral (select * from lot_shares s2 where s2.vendor_user_id = n.user_id
                    and (s2.id = n.share_id or (n.hub_lead_id is not null and s2.hub_lead_id = n.hub_lead_id))
                  order by public.lot_share_live(s2) desc, s2.id desc limit 1) s on true
    left join sell_leads l on l.id = s.sell_lead_id
    where n.user_id = auth.uid()
    order by n.created_at desc limit 50
  ) t
$$;
revoke all on function public.my_lead_notices() from public, anon;
grant execute on function public.my_lead_notices() to authenticated;

-- Bell count: everything it counted before + unseen lead alerts whose lot is still live.
create or replace function public.my_alert_unread() returns integer
language sql stable security definer set search_path to 'public' as $$
  select case when not exists (select 1 from alert_wants w where w.user_id = auth.uid())
               and not exists (select 1 from sealed_alert_wants w where w.user_id = auth.uid())
               and not exists (select 1 from featured_slab_notices n where n.user_id = auth.uid())
               and not exists (select 1 from lead_notices n where n.user_id = auth.uid()) then null
    else (select count(*)::int from alert_sends s join alert_wants w on w.id = s.want_id
          where w.user_id = auth.uid() and s.channel = 'site' and s.seen_at is null)
       + (select count(*)::int from sealed_alert_sends s join sealed_alert_wants w on w.id = s.want_id
          where w.user_id = auth.uid() and s.channel = 'site' and s.seen_at is null)
       + (select count(*)::int from featured_slab_notices n join featured_slabs f on f.id = n.slab_id
          where n.user_id = auth.uid() and n.seen_at is null and f.status = 'live' and f.active and not f.sold and f.expires_at > now())
       + (select count(*)::int from lead_notices n join lot_shares s on s.id = n.share_id
          where n.user_id = auth.uid() and n.seen_at is null and public.lot_share_live(s)) end;
$$;

create or replace function public.my_alert_inbox_seen() returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  update alert_sends s set seen_at = now() from alert_wants w
  where w.id = s.want_id and w.user_id = auth.uid() and s.channel = 'site' and s.seen_at is null;
  update sealed_alert_sends s set seen_at = now() from sealed_alert_wants w
  where w.id = s.want_id and w.user_id = auth.uid() and s.channel = 'site' and s.seen_at is null;
  update featured_slab_notices set seen_at = now() where user_id = auth.uid() and seen_at is null;
  update lead_notices set seen_at = now() where user_id = auth.uid() and seen_at is null;
end $$;
