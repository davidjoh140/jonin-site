-- Safety pass #1 (David OK, 2026-12-01): stop anonymous visitors from calling back-end functions they never need.
-- Postgres only checks EXECUTE on a trigger function when the trigger is created, not when it fires, so the
-- revokes on trigger functions change nothing for the site. The service role (pipeline, edge functions) keeps access.
-- Left as they are on purpose: public read functions the signed-out site uses (card_listings, strip_listings,
-- recent_card_sales, today_battle, shared_*, scroll_leaderboard, ...), submit_sell_lead (the /sell form), and
-- stage_drive_scan_list (protected by its own secret token; may still feed the Drive scan import).

-- 1. Trigger and event-trigger functions: nobody calls these directly.
revoke execute on function public.claim_premium_invite() from public, anon, authenticated;
revoke execute on function public.feedback_set_user() from public, anon, authenticated;
revoke execute on function public.profiles_handle_rules() from public, anon, authenticated;
revoke execute on function public.psa_cert_refresh() from public, anon, authenticated;
revoke execute on function public.slab_apply_psa() from public, anon, authenticated;
revoke execute on function public.xp_on_vote() from public, anon, authenticated;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

-- 2. Signed-in-only functions: the site only calls these with a member's login, so signed-in members keep them.
revoke execute on function public.dismiss_upgrade_notice() from public, anon;
revoke execute on function public.my_upgrade_notice() from public, anon;
revoke execute on function public.my_giveaway_status(text) from public, anon;
revoke execute on function public.my_handle_next_change() from public, anon;
revoke execute on function public.is_admin() from public, anon;   -- only used by signed-in admin policies + /admin
grant execute on function public.dismiss_upgrade_notice(), public.my_upgrade_notice(),
  public.my_giveaway_status(text), public.my_handle_next_change(), public.is_admin() to authenticated;

-- 3. Unused by the site: looked up any member's points by their id. Members use my_feedback_points instead.
revoke execute on function public.feedback_points(uuid) from public, anon, authenticated;

-- 4. Security advisor: pin the search_path on the one function that had none.
alter function public.enhanced_scan_printing() set search_path = public, pg_temp;

-- Keep the pipeline and edge functions working no matter how the old grants were set up.
grant execute on function public.claim_premium_invite(), public.feedback_set_user(), public.profiles_handle_rules(),
  public.psa_cert_refresh(), public.slab_apply_psa(), public.xp_on_vote(), public.rls_auto_enable(),
  public.feedback_points(uuid) to service_role;
