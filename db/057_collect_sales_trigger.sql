-- Applied live 2026-11-30 as migration "056_collect_sales_trigger" (renumbered: 056 was taken).
-- Run "Collect sold prices" every 15 minutes for real.
-- GitHub's own */15 schedule skips most firings (about 3 runs/day on 2026-11-29/30), so pg_cron asks
-- GitHub to start the workflow through its API instead. The GitHub schedule stays as a backup.
--
-- Needs one secret, added by David (never committed):
--   insert into app_secrets (name, value) values ('github_dispatch_token', '<token>');
-- Token: GitHub fine-grained token, repo davidjoh140/jonin-site only, permission "Actions: Read and write".
-- Until that row exists, the job does nothing.

create or replace function public.kick_collect_sales()
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare tok text := (select value from app_secrets where name = 'github_dispatch_token');
begin
  if tok is null or tok = '' then
    return;
  end if;
  perform net.http_post(
    url := 'https://api.github.com/repos/davidjoh140/jonin-site/actions/workflows/collect-sales.yml/dispatches',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || tok,
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'jonin-pg-cron',
      'Content-Type', 'application/json'),
    body := '{"ref":"main"}'::jsonb,
    timeout_milliseconds := 30000);
end $$;

revoke all on function public.kick_collect_sales() from public, anon, authenticated;

-- PLACEHOLDER: every 15 minutes, offset to :03/:18/:33/:48 so it doesn't pile onto the :00 jobs.
select cron.schedule('collect-sales', '3,18,33,48 * * * *', 'select public.kick_collect_sales()');
