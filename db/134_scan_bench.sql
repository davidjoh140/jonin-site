-- 134: raw scanner test bench (David, Dec 18 2026).
-- A fixed set of eBay listing photos where the card is already known runs through card-identify (bench mode)
-- after each scanner change and weekly; each run is scored so a change can be judged by numbers, not by feel.
-- Service role only (RLS on, no policies). Runner: pipeline/scan_bench.py, workflow .github/workflows/scan-bench.yml.

create table if not exists public.scan_bench_set (
  id          bigserial primary key,
  listing_id  bigint unique,
  card_id     text not null,
  set_id      text,
  rarity      text,
  title       text,
  image_url   text not null,
  active      boolean not null default true,   -- false = left out of runs (bad photo, wrong label)
  note        text,                            -- why it was turned off
  added_at    timestamptz not null default now()
);

create table if not exists public.scan_bench_runs (
  id        bigserial primary key,
  at        timestamptz not null default now(),
  label     text,          -- what changed (commit message, or "weekly")
  git_sha   text,
  n         int, correct int, wrong int, pick_has int, pick_miss int, no_match int, errors int, skipped int,
  med_ms    int, p90_ms int,
  by_set    jsonb,         -- {set_id: {n, correct}}
  done      boolean not null default false
);

create table if not exists public.scan_bench_results (
  id         bigserial primary key,
  run_id     bigint not null references public.scan_bench_runs(id) on delete cascade,
  item_id    bigint not null references public.scan_bench_set(id) on delete cascade,
  outcome    text not null,   -- correct | wrong | pick_has | pick_miss | no_match | error | skipped
  status     text, got_card text, rank int, ms int, models text, kb int,
  read       jsonb,
  at         timestamptz not null default now()
);
create index if not exists scan_bench_results_run on public.scan_bench_results(run_id);

alter table public.scan_bench_set enable row level security;
alter table public.scan_bench_runs enable row level security;
alter table public.scan_bench_results enable row level security;

-- Bench key: the runner reads it with the service key and sends it as x-bench-key; card-identify then skips sign-in
-- and the allowance and does not write to card_snaps.
insert into public.app_secrets (name, value)
select 'scan_bench_key', encode(gen_random_bytes(24), 'hex')
where not exists (select 1 from public.app_secrets where name = 'scan_bench_key');

-- Test set: PLACEHOLDER rules (David can change): raw listings matched at confidence >= 0.95 (name + number), no lots,
-- one photo per card, spread across sets (round robin), 300 photos.
insert into public.scan_bench_set (listing_id, card_id, set_id, rarity, title, image_url)
select listing_id, card_id, set_id, rarity, title, image_url from (
  select *, row_number() over (partition by set_id order by rnd) set_rank from (
    select distinct on (l.card_id) l.id listing_id, l.card_id, c.set_id, c.rarity, l.title, l.image_url, random() rnd
    from public.listings l join public.cards c on c.id = l.card_id
    where l.grader = 'Raw' and l.confidence >= 0.95 and l.image_url like 'https://%'
      and l.title !~* '\m(lot|bundle|set of|collection|choose|pick|you pick|complete|playset|x[0-9]|[0-9]x)\M'
    order by l.card_id, (l.state = 'sold') desc, random()
  ) one_per_card
) ranked
where not exists (select 1 from public.scan_bench_set)
order by set_rank, rnd
limit 300;
