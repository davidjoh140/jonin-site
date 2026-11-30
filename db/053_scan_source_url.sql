-- 053: record where each new scan came from (plan v2 A11, David 2026-11-29, decision #6).
-- New Card Index uploads can carry the page or file the image came from; drain_uploads copies it onto the scan.
-- Existing scans stay unlabeled (David's call). eBay-listing scans already credit the seller in scans.credit.
alter table public.scans add column if not exists source_url text;
alter table public.scan_uploads add column if not exists source_url text;
