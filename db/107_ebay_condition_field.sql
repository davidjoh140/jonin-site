-- 107: condition scan (David, Dec 6 2026). What eBay's own Condition field said for a raw sale's listing
-- ('' = no field / couldn't read it, null = not looked at yet). The title still wins; when the two disagree
-- pipeline/prices.condition_scan adds "condition check: ..." to match_reason so it shows on Price checks.
alter table public.sales add column if not exists ebay_cond text;
