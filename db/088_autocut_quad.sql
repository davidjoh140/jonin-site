-- 088 (2026-12-04): card corners for the Hub cutter, worked out ahead of time.
-- pipeline/autocut_match.py matches each waiting photo (sale_scan_queue, status 'fetched') against that card's
-- clean scan and stores where the card's 4 corners are. The Hub cutter starts from these; if a row has none
-- (no match, or not run yet) it falls back to its own edge finder.
--   auto_quad          [[x,y] x4] top-left, top-right, bottom-right, bottom-left, as fractions of the photo's
--                      width/height (so they survive the photo being re-saved smaller). null = no good match.
--   auto_quad_inliers  how many points agreed with the match (more = surer); 0 when nothing matched.
--   auto_quad_at       when the job looked at this row (set even when there was no match, so it isn't retried).
alter table sale_scan_queue
  add column if not exists auto_quad jsonb,
  add column if not exists auto_quad_inliers int,
  add column if not exists auto_quad_at timestamptz;

create index if not exists sale_scan_queue_autoquad_todo
  on sale_scan_queue (created_at) where status = 'fetched' and auto_quad_at is null;
