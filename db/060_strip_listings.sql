-- Listings across the site (plan v2, David 2026-11-30 / 2026-12-01): live eBay listings for a group of cards, for the
-- listing strips on the front page, list pages, character pages and set pages (public/strips.js).
-- Same filters as card_listings() (active, priced, not ended, real eBay item links), plus the card's name and rarity
-- so a strip can label each row. p_rare also pulls in every Alt Art /20, Super Rare and Black & Gold listing
-- (the front page's "notable" rule) without sending thousands of card ids.
create or replace function public.strip_listings(p_card_ids text[], p_rare boolean default false,
                                                 p_min numeric default 0, p_limit integer default 300)
returns table(card_id text, card_name text, rarity text, title text, price numeric, kind text, ends_at timestamptz,
              best_offer boolean, bids integer, printing text, edition text, grader text, grade text, item_id text,
              image_url text, condition text, first_seen_at timestamptz)
language sql stable security definer set search_path to 'public' as $$
  select l.card_id, c.name, c.rarity, l.title, l.price, l.kind, l.ends_at, coalesce(l.best_offer,false), coalesce(l.bids,0),
         coalesce(l.printing,''), coalesce(l.edition,''), coalesce(nullif(l.grader,''),'Raw'), coalesce(l.grade,''),
         substring(l.url from '/itm/(?:[^/?]*/)?(\d{9,13})'),
         case when l.image_url ~ '^https://i\.ebayimg\.com/' then l.image_url end,
         case when l.condition in ('NM','LP','MP','HP','DMG') then l.condition else '' end,
         l.first_seen_at
  from listings l join cards c on c.id = l.card_id
  where l.state = 'active' and l.price > 0 and l.price >= coalesce(p_min, 0)
    and (l.ends_at is null or l.ends_at > now())
    and l.url ~ '^https://(www\.)?ebay\.com/itm/'
    and (l.card_id = any(coalesce(p_card_ids, '{}'))
         or (p_rare and (c.rarity in ('Alt Art /20', 'Super Rare') or l.printing = 'Black & Gold foil')))
  order by l.first_seen_at desc nulls last, l.price desc
  limit least(greatest(coalesce(p_limit, 300), 1), 500);
$$;
grant execute on function public.strip_listings(text[], boolean, numeric, integer) to anon, authenticated;
