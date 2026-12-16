-- 121: eBay Partner Network sales with their source worked out (David OK'd Dec 16, 2026).
--
-- Why: on phones an eBay link opens the eBay app, which drops our customid tag (all untagged EPN sales so far are
-- TrafficType=Phone). EPN still reports the listing the buyer clicked (LandingPageUrl) and when (ClickTimestamp).
-- This view gives every sale one source:
--   how = 'tagged'   the link tag survived (spot/key straight from EPN)
--         'matched'  untagged, but a jonin.cards eBay click on that listing (site_events.ref = 'itm:<item>', logged
--                    since PR #369) or, for older clicks, on the same card within 2 minutes, explains it
--         'unknown'  untagged and no site click explains it (Discord / Instagram on a phone, or an old click)
--   off_topic = the item bought isn't a Naruto card (e.g. the $4,999 League of Legends slab on Dec 11). eBay pays on
--               anything bought after a click, so these are real money but not repeatable; the Hub shows them apart.
-- PLACEHOLDERS for David to revisit: the 10-minute (item) and 2-minute (card) match windows, and "title has no
-- 'naruto'" as the off-topic test.
create or replace view public.epn_tx_attributed as
with t as (
  select t.id, t.event_date, t.earnings, t.sales, t.title, t.status, t.customid, t.spot, t.key,
         substring(t.raw->>'LandingPageUrl' from '/itm/(\d+)') as item,
         nullif(t.raw->>'ClickTimestamp', '')::timestamptz as click_at
  from public.epn_transactions t
),
m as (
  select t.*,
    case when coalesce(t.customid, '') = '' and t.item is not null and t.click_at is not null then (
      select e.term from public.site_events e
      where e.kind = 'ebay' and e.ref = 'itm:' || t.item
        and e.at between t.click_at - interval '10 minutes' and t.click_at + interval '10 minutes'
      order by abs(extract(epoch from e.at - t.click_at)) limit 1) end as by_item,
    case when coalesce(t.customid, '') = '' and t.item is not null and t.click_at is not null then (
      select e.term from public.site_events e
      join public.listings l on (l.external_id = t.item or l.url like '%/itm/' || t.item || '%') and l.card_id is not null
      where e.kind = 'ebay' and split_part(e.term, '_', 2) = lower(replace(l.card_id, ':', '-'))
        and e.at between t.click_at - interval '2 minutes' and t.click_at + interval '2 minutes'
      order by abs(extract(epoch from e.at - t.click_at)) limit 1) end as by_card
  from t
)
select id, event_date, earnings, sales, title, status, item, click_at,
  case when coalesce(customid, '') <> '' then 'tagged'
       when coalesce(by_item, by_card) is not null then 'matched'
       else 'unknown' end as how,
  case when coalesce(customid, '') <> '' then spot
       when coalesce(by_item, by_card) is not null then split_part(coalesce(by_item, by_card), '_', 1)
       else 'no tag' end as spot,
  case when coalesce(customid, '') <> '' then key
       when coalesce(by_item, by_card) is not null then nullif(substr(coalesce(by_item, by_card), length(split_part(coalesce(by_item, by_card), '_', 1)) + 2), '')
       else null end as key,
  coalesce(title, '') !~* 'naruto' as off_topic
from m;

revoke all on public.epn_tx_attributed from anon, authenticated;
comment on view public.epn_tx_attributed is 'EPN sales with source: tagged / matched (item or card+time from site_events) / unknown, plus off_topic (not a Naruto item). db/121.';
