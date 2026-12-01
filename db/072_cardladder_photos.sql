-- 072 Card Ladder photo matching (David, Dec 1 2026). Applied to Supabase on 2026-12-01 (migration cardladder_photos).
-- Card Ladder sales whose title has no usable card number ("PSA 8 Naruto Diamond Foil 1st Edition") get matched by photo:
-- PSA labels are read with tesseract, raw cards are compared to Jonin's card images (pipeline/photo_match_cardladder.py).
-- Guesses go into `sales` as PENDING for David to OK or veto in the Buying Desk; nothing goes live on its own.
-- 1. cardladder_raw gets image_url (the listing photo Card Ladder shows) and photo_result (what photo matching did).
-- 2. cardladder_stage also takes image_url, and fills it in on rows already staged (the collector re-runs to add photos).

alter table public.cardladder_raw add column if not exists image_url text;
alter table public.cardladder_raw add column if not exists photo_result text;
alter table public.cardladder_raw add column if not exists photo_checked_at timestamptz;

create or replace function public.cardladder_stage(p_key text, p_rows jsonb)
 returns integer
 language plpgsql security definer set search_path to 'public'
as $function$
declare n int;
begin
  if p_key is null or p_key <> (select value from app_secrets where name = 'cardladder_stage_key') then
    raise exception 'bad key' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'rows must be an array of at most 500';
  end if;
  insert into cardladder_raw (item_id, title, sold_on, sale_type, price, source, query, image_url)
  select left(r->>'item_id', 200), left(r->>'title', 500), (r->>'sold_on')::date, left(r->>'sale_type', 40),
         (r->>'price')::numeric, left(r->>'source', 200), left(r->>'query', 200),
         case when r->>'image_url' ~ '^https://' then left(r->>'image_url', 500) end
  from jsonb_array_elements(p_rows) r
  where coalesce(r->>'item_id', '') <> '' and coalesce(r->>'title', '') <> ''
  on conflict (item_id) do update set image_url = coalesce(cardladder_raw.image_url, excluded.image_url)
    where cardladder_raw.image_url is null and excluded.image_url is not null;
  get diagnostics n = row_count;
  return n;
end $function$;
revoke all on function public.cardladder_stage(text, jsonb) from public;
grant execute on function public.cardladder_stage(text, jsonb) to anon, authenticated;
