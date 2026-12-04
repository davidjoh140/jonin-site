-- 084_traffic_sources.sql — Dec 4, 2026: connect Google search + eBay Partner Network to Jonin Hub → Traffic.
-- David chose jonin.cards' own tracker (site_events) over Umami for site visits (Umami's API needs its paid Pro plan).
--
-- 1. site_events: new kind 'ebay' (one per eBay link click: page = page clicked on, term = the link's
--    customid minus "jonin_", e.g. "card-page_1-j-001"), and page paths up to 120 characters. Paths longer than
--    40 were silently refused before (e.g. some /most-valuable/ and /price-guide/ pages never counted).
-- 2. gsc_daily: Google Search Console by day, one row per day × (total | page | query). Written by
--    pipeline/traffic_pull.py (GitHub Actions, daily). Re-pulls the last few days because Google revises them.
-- 3. epn_transactions: eBay Partner Network sales, one row per transaction (latest update wins), same job.
-- 4. epn_daily: EPN clicks/earnings per day from the Performance by Day report, if the API token can read it.
-- All three are private: service key (the job) and admin SQL (the Hub) only.

begin;

alter table public.site_events drop constraint if exists site_events_kind_check;
alter table public.site_events add constraint site_events_kind_check check (kind in ('view','search','card','ebay'));
alter table public.site_events drop constraint if exists site_events_page_check;
alter table public.site_events add constraint site_events_page_check check (char_length(page) <= 120);

create table if not exists public.gsc_daily (
  d           date not null,
  dim         text not null check (dim in ('total','page','query')),
  key         text not null default '',          -- page path (/card/1-j-001/) or search term; '' for total
  clicks      int not null default 0,
  impressions int not null default 0,
  ctr         real,
  position    real,
  pulled_at   timestamptz not null default now(),
  primary key (d, dim, key)
);
create index if not exists gsc_daily_key on public.gsc_daily (dim, key);
alter table public.gsc_daily enable row level security;

create table if not exists public.epn_transactions (
  id          text primary key,                  -- EPN / eBay checkout transaction id
  event_date  date,                              -- day of the sale (New York) as EPN reports it
  update_date timestamptz,
  status      text,
  customid    text,
  spot        text,                              -- from jonin_<spot>_<key>; 'no tag' when the link had none
  key         text,                              -- card id or page slug from the tag
  sales       numeric,
  earnings    numeric,
  quantity    int,
  item_id     text,
  title       text,
  raw         jsonb,
  pulled_at   timestamptz not null default now()
);
create index if not exists epn_transactions_date on public.epn_transactions (event_date);
create index if not exists epn_transactions_spot on public.epn_transactions (spot, key);
alter table public.epn_transactions enable row level security;

create table if not exists public.epn_daily (
  d           date primary key,
  clicks      int,
  transactions int,
  sales       numeric,
  earnings    numeric,
  raw         jsonb,
  pulled_at   timestamptz not null default now()
);
alter table public.epn_daily enable row level security;

revoke all on public.gsc_daily, public.epn_transactions, public.epn_daily from anon, authenticated;

commit;

-- 084b (same day): EPN clicks and earnings per day per link tag, from the "Performance by Sub ID" report
-- (the read-only token can read it; "Performance by Day" mixes in other campaigns). epn_daily = the day's totals.
create table if not exists public.epn_subid_daily (
  d           date not null,
  customid    text not null default '',          -- '' = links with no tag
  spot        text,
  key         text,
  clicks      int not null default 0,
  actions     int not null default 0,
  sales       numeric,
  earnings    numeric,
  pulled_at   timestamptz not null default now(),
  primary key (d, customid)
);
create index if not exists epn_subid_daily_spot on public.epn_subid_daily (spot, key);
alter table public.epn_subid_daily enable row level security;
revoke all on public.epn_subid_daily from anon, authenticated;
