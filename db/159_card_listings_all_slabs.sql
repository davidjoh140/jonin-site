-- card_listings returned a card's 50 cheapest listings, so on popular cards the slabs (the dearest copies) were cut off:
-- 41 slabs on 7 cards on Dec 22 2026. Now up to 50 slabs AND up to 50 raw copies, each cheapest first. Same columns,
-- same rules for what counts as live (120_hide_unconfirmed_listings.sql). Used by card-shop.js and home.js.
-- David, Dec 22 2026.
create or replace function public.card_listings(p_card_id text)
 returns table(title text, price numeric, kind text, ends_at timestamp with time zone, best_offer boolean, bids integer,
               printing text, edition text, grader text, grade text, item_id text, image_url text, condition text,
               first_seen_at timestamp with time zone)
 language sql stable security definer set search_path to 'public'
as $function$
  select q.title, q.price, q.kind, q.ends_at, coalesce(q.best_offer,false), coalesce(q.bids,0),
         coalesce(q.printing,''), coalesce(q.edition,''), coalesce(nullif(q.grader,''),'Raw'), coalesce(q.grade,''),
         substring(q.url from '/itm/(?:[^/?]*/)?(\d{9,13})'),
         case when q.image_url ~ '^https://i\.ebayimg\.com/' then q.image_url end,
         case when q.condition in ('NM','LP','MP','HP','DMG') then q.condition else '' end,
         q.first_seen_at
  from (
    select l.*, row_number() over (partition by coalesce(nullif(l.grader,''),'Raw') = 'Raw' order by l.price, l.id) as rn
    from listings l
    where l.card_id = p_card_id and l.state = 'active' and l.price > 0
      and (l.ends_at is null or l.ends_at > now())
      and (l.kind = 'AUCTION' or l.seen_at > now() - interval '7 days')   -- LISTING_HIDE_AFTER (PLACEHOLDER)
      and l.url ~ '^https://(www\.)?ebay\.com/itm/'
  ) q
  where q.rn <= 50
  order by q.price asc;
$function$;
