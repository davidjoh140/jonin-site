-- db/144 (Dec 18, David): featured-slab-click (featured-slabs.js) was never in site_events_kind_check, so every click
-- was rejected and the vendor click counts in my_listings / admin_featured_slabs stayed at 0. Applied live Dec 18.
alter table public.site_events drop constraint site_events_kind_check;
alter table public.site_events add constraint site_events_kind_check
  check (kind = any (array['view','search','card','ebay','card-scan-open','card-scan-mode','featured-slab-click']));
