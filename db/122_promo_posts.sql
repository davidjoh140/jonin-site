-- 122: promo_posts + Discord/Story matching in epn_tx_attributed (David OK'd Dec 16, 2026). Already applied.
-- The Sleepers scanner (PR #89) saves every jonin-tagged eBay link it sends out (Discord channel posts, IG Story picks,
-- Hub-made Stories): item number, tag, first time posted. An untagged EPN sale whose clicked listing (LandingPageUrl)
-- was posted in the 14 days before the click is matched to that post's spot (discord, igstory, ...).
-- Match order: site click on that item (10 min) > same card on the site (2 min) > scanner post (14 days, newest).
-- PLACEHOLDER: the 14-day window.
create table if not exists public.promo_posts (
  item_id   text not null,
  customid  text not null,
  posted_at timestamptz not null default now(),
  primary key (item_id, customid)
);
create index if not exists promo_posts_item on public.promo_posts (item_id, posted_at);
alter table public.promo_posts enable row level security;
revoke all on public.promo_posts from anon, authenticated;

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
      order by abs(extract(epoch from e.at - t.click_at)) limit 1) end as by_card,
    case when coalesce(t.customid, '') = '' and t.item is not null and t.click_at is not null then (
      select regexp_replace(p.customid, '^jonin_', '') from public.promo_posts p
      where p.item_id = t.item and p.posted_at between t.click_at - interval '14 days' and t.click_at + interval '5 minutes'
      order by p.posted_at desc limit 1) end as by_post
  from t
),
r as (select m.*, coalesce(by_item, by_card, by_post) as hit from m)
select id, event_date, earnings, sales, title, status, item, click_at,
  case when coalesce(customid, '') <> '' then 'tagged' when hit is not null then 'matched' else 'unknown' end as how,
  case when coalesce(customid, '') <> '' then spot when hit is not null then split_part(hit, '_', 1) else 'no tag' end as spot,
  case when coalesce(customid, '') <> '' then key
       when hit is not null then nullif(substr(hit, length(split_part(hit, '_', 1)) + 2), '') else null end as key,
  coalesce(title, '') !~* 'naruto' as off_topic
from r;
revoke all on public.epn_tx_attributed from anon, authenticated;
