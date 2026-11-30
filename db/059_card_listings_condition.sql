-- Card page shopping (plan v2, David 2026-11-30): card_listings() also returns each listing's condition and
-- when Jonin first saw it, for the condition filter, the "Condition not listed" label and the NEW tag.
-- Same rows, order and limit as before; the two new columns go last.
drop function if exists public.card_listings(text);
create function public.card_listings(p_card_id text)
returns table(title text, price numeric, kind text, ends_at timestamptz, best_offer boolean, bids integer,
              printing text, edition text, grader text, grade text, item_id text, image_url text,
              condition text, first_seen_at timestamptz)
language sql stable security definer set search_path to 'public' as $$
  select l.title, l.price, l.kind, l.ends_at, coalesce(l.best_offer,false), coalesce(l.bids,0),
         coalesce(l.printing,''), coalesce(l.edition,''), coalesce(nullif(l.grader,''),'Raw'), coalesce(l.grade,''),
         substring(l.url from '/itm/(?:[^/?]*/)?(\d{9,13})'),
         case when l.image_url ~ '^https://i\.ebayimg\.com/' then l.image_url end,
         case when l.condition in ('NM','LP','MP','HP','DMG') then l.condition else '' end,
         l.first_seen_at
  from listings l
  where l.card_id = p_card_id and l.state = 'active' and l.price > 0
    and (l.ends_at is null or l.ends_at > now())
    and l.url ~ '^https://(www\.)?ebay\.com/itm/'
  order by l.price asc
  limit 50;
$$;
grant execute on function public.card_listings(text) to anon, authenticated;
