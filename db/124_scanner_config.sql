-- 124: Scanner settings live in Supabase (David, Dec 16 2026).
-- The Railway scanner (davidjoh140/sleepers-scanner) reads these tables before each scan, so filter edits made in
-- Jonin Hub -> Scanner -> Filters go live within a scan or two with no Claude scheduled task and no hand push.
-- Replaces Flip Hub's hourly "push settings to /config" sync (turned off Dec 6 to save Claude usage).
--
-- scanner_filters: one row per filter. doc = the same filter object Flip Hub used to push
--   (include, exclude, graded, grader, englishOnly, markets, live {on}, auctions {...}, route, goodPrice, paused, ...).
--   Run-time fields (lastRun, posted, endingPosted, backfill, live cursors) are not stored; the scanner keeps its own.
-- scanner_settings: key/value blocks the scanner needs besides filters:
--   'scoring'  = {settings, popularity, pops, format, auctions, binValues} (Flip Hub's scoring block)
--   'hooks'    = {filter id: Discord webhook URL for Buy It Now posts, "watchlist": url}
--   'channels' = [{id, name, url}] (auction, ending-soon, #deals, ... channels)
--   'scannerStatus' = written BY the scanner after each load (version, loadedAt, filters, skipped, error) so the Hub
--                     can show whether an edit is live. Left out of the version so it never triggers a reload.
-- Webhook URLs are secrets: RLS is on with no policies, so the site's anon/auth keys can't read these tables.
-- Only the service key (scanner) and the owner's Supabase connector (Jonin Hub) can.

create table if not exists public.scanner_filters (
  id         text primary key,
  name       text not null,
  doc        jsonb not null,
  sort       int not null default 0,
  updated_at timestamptz not null default now(),
  updated_by text
);

create table if not exists public.scanner_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

create or replace function public.scanner_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

drop trigger if exists scanner_filters_touch on public.scanner_filters;
create trigger scanner_filters_touch before update on public.scanner_filters
  for each row execute function public.scanner_touch();
drop trigger if exists scanner_settings_touch on public.scanner_settings;
create trigger scanner_settings_touch before update on public.scanner_settings
  for each row execute function public.scanner_touch();

-- Deleting a filter must also change the version the scanner sees, so keep a tombstone time.
insert into public.scanner_settings (key, value) values ('deletedAt', to_jsonb(now()::text))
  on conflict (key) do nothing;
create or replace function public.scanner_filter_deleted() returns trigger language plpgsql as $$
begin
  update public.scanner_settings set value = to_jsonb(now()::text) where key = 'deletedAt';
  return old;
end $$;
drop trigger if exists scanner_filters_deleted on public.scanner_filters;
create trigger scanner_filters_deleted after delete on public.scanner_filters
  for each row execute function public.scanner_filter_deleted();

alter table public.scanner_filters enable row level security;
alter table public.scanner_settings enable row level security;
revoke all on public.scanner_filters, public.scanner_settings from anon, authenticated;

-- What changed last: the scanner polls this (one tiny row) and only reloads everything when it moves.
create or replace view public.scanner_config_version with (security_invoker = true) as
select greatest(
  (select max(updated_at) from public.scanner_filters),
  (select max(updated_at) from public.scanner_settings where key <> 'scannerStatus')
)::text as version,
(select count(*) from public.scanner_filters)::int as filters;
revoke all on public.scanner_config_version from anon, authenticated;
