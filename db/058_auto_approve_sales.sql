-- Applied live 2026-11-30 as migration "057_auto_approve_sales" (renumbered).
-- Auto-approve sold prices (David, 2026-11-30). One rule, in the database, for new sales and the backlog.
-- A pending sale goes public by itself when ALL of these hold:
--   1. strong card match: confidence >= 0.90                              (PLACEHOLDER)
--   2. a known final price: price_basis 'final' (eBay's own record, auction or Buy It Now)
--      or 'offer_accepted' (best offer, amount confirmed on 130point). Best offers start as 'listed'
--      (eBay hides the amount) and only qualify once check_130point.py confirms them.
--   3. exact version known (printing and edition not '?')
--   4. not an outlier: if that exact version already has a public range, the price is within
--      1/3x .. 3x of it                                                   (PLACEHOLDER)
--      No range yet = nothing to compare against = approved               (PLACEHOLDER)
-- Everything else stays pending for David in the Buying Desk. Auto-approved rows get
-- review_note 'auto v1' so they can be found and undone:
--   update sales set status='pending', reviewed_at=null, review_note=null where review_note='auto v1' and id=<id>;
-- Runs from pg_cron at :01/:16/:31/:46, just before Collect sold prices (:03/:18/:33/:48) rebuilds the ranges.

create or replace function public.auto_approve_sales()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare n int;
begin
  with c as (
    select s.id
    from sales s
    left join price_ranges r
      on r.card_id = s.card_id and r.printing = coalesce(s.printing, '') and r.edition = coalesce(s.edition, '')
     and r.grader = coalesce(s.grader, 'Raw') and r.grade = coalesce(s.grade, '')
    where s.status = 'pending'
      and coalesce(s.confidence, 0) >= 0.90
      and s.price_basis in ('final', 'offer_accepted')
      and coalesce(s.printing, '') <> '?' and coalesce(s.edition, '') <> '?'
      and s.price > 0
      and (r.high is null or (s.price <= 3 * r.high and s.price >= r.low / 3))
  )
  update sales s set status = 'approved', reviewed_at = now(), review_note = 'auto v1'
  from c where s.id = c.id;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.auto_approve_sales() from public, anon, authenticated;

select cron.schedule('auto-approve-sales', '1,16,31,46 * * * *',
  $$select public.run_logged('auto_approve_sales', 'select public.auto_approve_sales()::text')$$);
