-- 135: scan bench scores edition (1st Edition stamp) and foil too (David, Dec 18 2026). Applied via MCP.
alter table public.scan_bench_set add column if not exists edition text, add column if not exists foil boolean;
alter table public.scan_bench_results add column if not exists ed_ok boolean, add column if not exists foil_ok boolean;
alter table public.scan_bench_runs add column if not exists ed_n int, add column if not exists ed_right int, add column if not exists first_n int, add column if not exists first_right int,
  add column if not exists foil_n int, add column if not exists foil_right int;
update public.scan_bench_set s set
  edition = case when l.edition in ('1st Edition','Unlimited') then l.edition end,
  foil = case when l.printing in ('Flat foil','Wavy foil','Diamond foil') then true when l.printing = 'Normal' then false end
from public.listings l where l.id = s.listing_id;
