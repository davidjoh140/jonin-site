-- 120_hide_unconfirmed_listings.sql (Dec 13): card pages stop showing a Buy It Now listing nobody has confirmed
-- live on eBay for LISTING_HIDE_AFTER (PLACEHOLDER 7 days). The row stays in `listings` (state unchanged) and the
-- recheck queue still settles it; this only keeps a listing that ended and hasn't been rechecked yet off the page.
-- seen_at is refreshed by the hourly sweep, the card-by-card search (listing_backfill.py) and every live recheck,
-- so a live listing is normally confirmed every few days.
-- Based on the LIVE definition (Dec 13). 074_trust_stops.sql (not applied yet) gets the same line.
create or replace function public.card_listings(p_card_id text)
 returns table(title text, price numeric, kind text, ends_at timestamp with time zone, best_offer boolean, bids integer,
               printing text, edition text, grader text, grade text, item_id text, image_url text, condition text,
               first_seen_at timestamp with time zone)
 language sql stable security definer set search_path to 'public'
as $function$
  select l.title, l.price, l.kind, l.ends_at, coalesce(l.best_offer,false), coalesce(l.bids,0),
         coalesce(l.printing,''), coalesce(l.edition,''), coalesce(nullif(l.grader,''),'Raw'), coalesce(l.grade,''),
         substring(l.url from '/itm/(?:[^/?]*/)?(\d{9,13})'),
         case when l.image_url ~ '^https://i\.ebayimg\.com/' then l.image_url end,
         case when l.condition in ('NM','LP','MP','HP','DMG') then l.condition else '' end,
         l.first_seen_at
  from listings l
  where l.card_id = p_card_id and l.state = 'active' and l.price > 0
    and (l.ends_at is null or l.ends_at > now())
    and (l.kind = 'AUCTION' or l.seen_at > now() - interval '7 days')   -- LISTING_HIDE_AFTER (PLACEHOLDER)
    and l.url ~ '^https://(www\.)?ebay\.com/itm/'
  order by l.price asc
  limit 50;
$function$;
