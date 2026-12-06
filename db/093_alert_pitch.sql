-- Alerts pitch on card pages (David, Dec 5 2026): "proof it works" line under the alert button.
-- card_alert_proof(card) = how many distinct eBay listings of this card Jonin first saw in the last 30 days,
-- i.e. how many pings an "any version, any price" alert would have sent. Listing history starts Nov 25 2026,
-- so early on this undercounts (it never overcounts). Repeat listings (same title + price) count once,
-- matching how card pages group them.
create or replace function public.card_alert_proof(p_card_id text)
returns integer
language sql
stable
security definer
set search_path to 'public'
as $$
  select count(distinct lower(coalesce(l.title, '')) || '|' || coalesce(l.price::text, ''))::int
  from listings l
  where l.card_id = p_card_id
    and l.first_seen_at > now() - interval '30 days'
    and l.price > 0
    and l.url ~ '^https://(www\.)?ebay\.com/itm/';
$$;

revoke all on function public.card_alert_proof(text) from public;
grant execute on function public.card_alert_proof(text) to anon, authenticated;
