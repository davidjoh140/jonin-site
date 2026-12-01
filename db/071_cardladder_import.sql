-- 071 Card Ladder sales import (David, Dec 1 2026). Applied to Supabase on 2026-12-01 (migration cardladder_import).
-- Card Ladder sales are prechecked (David): they go in as approved, skipping any eBay sale Jonin already has.
-- 1. cardladder_raw: raw rows a script on David's signed-in Card Ladder page sends in (eBay item id, title, date,
--    type, price). Nothing here shows on the site.
-- 2. cardladder_stage(p_key, p_rows): the only way in. Needs the key stored in app_secrets
--    ('cardladder_stage_key'), so the public site key alone can't write.
-- 3. pipeline/import_cardladder.py (GitHub Actions) matches new rows to cards with the same Matcher as eBay sales and
--    writes them to `sales`. Rules: lots skipped, no "1st" in title = Unlimited, duplicates skipped.

create table if not exists public.cardladder_raw (
  item_id      text primary key,          -- eBay item number, or 'other:<source>:<title hash>' for non-eBay rows
  title        text not null,
  sold_on      date not null,
  sale_type    text,                      -- Card Ladder's wording: Auction / Fixed Price / Best Offer
  price        numeric not null,
  source       text,                      -- Card Ladder's source line, e.g. 'EBAY - SELLERNAME'
  query        text,
  created_at   timestamptz not null default now(),
  processed_at timestamptz,
  result       text                       -- added #<sale id> / duplicate / skipped: <why>
);
alter table public.cardladder_raw enable row level security;   -- no policies: service key and the RPC only
create index if not exists cardladder_raw_todo_idx on public.cardladder_raw (created_at) where processed_at is null;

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
  insert into cardladder_raw (item_id, title, sold_on, sale_type, price, source, query)
  select left(r->>'item_id', 200), left(r->>'title', 500), (r->>'sold_on')::date, left(r->>'sale_type', 40),
         (r->>'price')::numeric, left(r->>'source', 200), left(r->>'query', 200)
  from jsonb_array_elements(p_rows) r
  where coalesce(r->>'item_id', '') <> '' and coalesce(r->>'title', '') <> ''
  on conflict (item_id) do nothing;
  get diagnostics n = row_count;
  return n;
end $function$;
revoke all on function public.cardladder_stage(text, jsonb) from public;
grant execute on function public.cardladder_stage(text, jsonb) to anon, authenticated;
