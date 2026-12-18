-- (Numbered 141: 140 was taken by 140_sell_visit_ok.sql on main. Applied migrations: vendor_leads_140, _140b, _140c.)
-- My leads in the profile menu (David OK 2026-12-18).
-- Each lot link remembers the vendor's Jonin account, so a vendor signed in on jonin.cards sees every live lot
-- David passed them. Closed (revoked) and expired links are hidden; a live claim never expires (same as lot-view).
alter table public.lot_shares add column if not exists vendor_user_id uuid;
create index if not exists lot_shares_vendor_user on public.lot_shares (vendor_user_id);

-- Backfill from Jonin Hub vendor contacts (contacts.userId), Dec 18 2026.
update public.lot_shares set vendor_user_id = 'a32e8f98-e72f-44a7-a5d0-39e0b9687930' where vendor_id = '8l9yl641hv5r1vkjfdo5' and vendor_user_id is null; -- Darkmoon_collectibles
update public.lot_shares set vendor_user_id = 'd4ff1f60-d924-48f9-ab64-027f09e2e9a0' where vendor_id = '269ne4wjxk249m4u9b2i' and vendor_user_id is null; -- Tim_Young

create or replace function public.lot_share_live(s public.lot_shares) returns boolean language sql stable as $$
  select s.revoked_at is null and (s.expires_at > now() or (s.claimed_at is not null and s.outcome is distinct from 'passed'))
$$;

-- The signed-in vendor's live lots, newest first. Seller basics only (same as the top of the lot page), never contact details.
create or replace function public.my_vendor_leads() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(x order by x->>'sent' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', s.id, 'token', s.token, 'title', coalesce(nullif(s.title, ''), 'Naruto CCG lot'), 'note', coalesce(s.note, ''),
      'sent', s.created_at, 'expires', s.expires_at, 'photo', s.photo_ns[1], 'photos', coalesce(array_length(s.photo_ns, 1), 0),
      'value', coalesce(nullif(l.value_range, ''), s.value_range, ''),
      'where', coalesce(nullif(concat_ws(', ', nullif(l.city, ''), nullif(l.state, '')), ''), nullif(l.town, ''), s.seller_contact->>'town', ''),
      'cards', coalesce(l.card_count::text, ''), 'asking', coalesce(nullif(l.asking::text, ''), s.seller_contact->>'asking', ''),
      'whole_lot', coalesce(l.whole_lot::text, ''),
      'status', case
        when s.claimed_at is not null and s.outcome is distinct from 'passed' then 'mine'
        when exists (select 1 from lot_shares o where o.hub_lead_id = s.hub_lead_id and o.id <> s.id and o.revoked_at is null
                       and o.claimed_at is not null and o.outcome is distinct from 'passed') then 'taken'
        else 'open' end,
      'outcome', coalesce(s.outcome, '')) x
    from lot_shares s left join sell_leads l on l.id = s.sell_lead_id
    where auth.uid() is not null and s.vendor_user_id = auth.uid() and public.lot_share_live(s)
  ) t
$$;
revoke all on function public.my_vendor_leads() from public, anon;
grant execute on function public.my_vendor_leads() to authenticated;

-- Header counts: 'leads' = open lots for a vendor; null for anyone who has never been passed a lot (menu item stays hidden).
create or replace function public.my_header_counts() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('messages', coalesce(public.my_unread_messages(), 0), 'alerts', public.my_alert_unread(),
    'leads', case when auth.uid() is not null and exists (select 1 from lot_shares where vendor_user_id = auth.uid())
      then (select count(*) from lot_shares s where s.vendor_user_id = auth.uid() and public.lot_share_live(s)
              and s.claimed_at is null
              and not exists (select 1 from lot_shares o where o.hub_lead_id = s.hub_lead_id and o.id <> s.id and o.revoked_at is null
                                and o.claimed_at is not null and o.outcome is distinct from 'passed'))
      else null end);
$$;

-- 140b (same day): one row per lead (a lead passed twice shows its newest link, or the one they claimed),
-- and the header count = open rows of my_vendor_leads(). Applied as migration vendor_leads_140b_one_per_lead.

-- 140c (same day, David): claiming removed everywhere. Header count = all live lots (jsonb_array_length(my_vendor_leads())).
-- Applied as migration vendor_leads_140c_no_claims. lot-view: every vendor on a link can edit the comp.

-- 141d (same day, David): admins (public.admins, i.e. davytcg) see every live lead under My leads, for checking it.
-- Applied as migration vendor_leads_141d_admin_sees_all. Status is always 'open' now (claiming removed).
