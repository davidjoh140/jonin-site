-- 052: keep sales lean (plan v2 A11, David 2026-11-29, decisions #2 and #3).
-- Each sale keeps what Jonin needs: card, date, price, version, grade, and the cert number when eBay's item
-- specifics have one. eBay's own content (listing title, photos, seller text) is cleared once the sale is reviewed
-- and older than the window below, since eBay's API license asks for eBay Content to be deleted once it is no
-- longer public. The listing link (url) stays as the sale's reference.
-- PLACEHOLDER: 90 days, about how long eBay keeps a finished listing visible.

alter table public.sales add column if not exists cert text;

create or replace function public.trim_old_ebay_content(p_days int default 90)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_sales int; v_listings int; v_cut timestamptz := now() - make_interval(days => p_days);
begin
  update sales set title = null, image_url = null, thumb_b64 = null
   where source = 'eBay' and status in ('approved', 'rejected') and sold_at < v_cut
     and (title is not null or image_url is not null or thumb_b64 is not null);
  get diagnostics v_sales = row_count;
  update listings set title = null, image_url = null
   where state <> 'active' and coalesce(ends_at, seen_at) < v_cut
     and (title is not null or image_url is not null);
  get diagnostics v_listings = row_count;
  return jsonb_build_object('sales_trimmed', v_sales, 'listings_trimmed', v_listings, 'cutoff', v_cut);
end $$;
revoke all on function public.trim_old_ebay_content(int) from public, anon, authenticated;

-- Daily at 3:17am New York (08:17 UTC), logged like the other jobs.
select cron.schedule('trim-old-ebay-content', '17 8 * * *',
  $$select public.run_logged('trim_old_ebay_content', 'select public.trim_old_ebay_content(90)::text')$$);
