-- Plan v2, Phase 1A item 6: run log and failure alerts.
-- Every job logs to pipeline_runs. Every 10 minutes pg_cron checks for:
--   failed runs, runs stuck for 2+ hours, jobs that stopped running (pipeline_jobs.max_gap),
--   and failed pg_cron jobs.
-- If anything is found, the pipeline-alerts edge function emails david@jonin.cards (Resend).

alter table public.pipeline_runs add column if not exists alerted_at timestamptz;
-- Don't alert about old problems from before this existed.
update public.pipeline_runs set alerted_at = now()
 where alerted_at is null and (error is not null or finished_at is null);

-- Which jobs should run, and how long a gap counts as "stopped".
-- PLACEHOLDER gaps (Nov 29): David can change them.
create table if not exists public.pipeline_jobs (
  job text primary key,
  max_gap interval not null,
  active boolean not null default true,
  note text,
  watch_from timestamptz not null default now(),  -- a job with no runs yet counts from here
  stale_alerted_at timestamptz
);
alter table public.pipeline_jobs enable row level security;
insert into public.pipeline_jobs (job, max_gap, note) values
  ('export_cards',  '2 hours',  '15-minute site sync (GitHub Action)'),
  ('collect_sales', '2 hours',  '15-minute eBay sold prices (GitHub Action)'),
  ('reward_sweep',  '3 hours',  'hourly free-month rewards (pg_cron)'),
  ('backup_db',     '26 hours', 'nightly database backup (GitHub Action)'),
  ('find_scans',    '26 hours', 'daily scan finder (GitHub Action)')
on conflict (job) do nothing;

create table if not exists public.pipeline_alert_state (
  id int primary key default 1 check (id = 1),
  cron_checked_at timestamptz not null default now()
);
alter table public.pipeline_alert_state enable row level security;
insert into public.pipeline_alert_state default values on conflict do nothing;

-- Run any SQL job with a pipeline_runs row (used by pg_cron jobs).
create or replace function public.run_logged(p_job text, p_sql text)
returns void language plpgsql security definer set search_path = public as $$
declare rid bigint; res text;
begin
  insert into pipeline_runs (job) values (p_job) returning id into rid;
  begin
    execute p_sql into res;
    update pipeline_runs set finished_at = now(), stats = jsonb_build_object('result', res) where id = rid;
  exception when others then
    update pipeline_runs set finished_at = now(), error = left(sqlerrm, 1000) where id = rid;
  end;
end $$;

-- Everything that should be emailed and hasn't been yet.
create or replace function public.pipeline_alerts_pending()
returns jsonb language sql stable security definer set search_path = public as $$
  with last as (select job, max(started_at) at from pipeline_runs group by job)
  select jsonb_build_object(
    'checked_at', now(),
    'failed', (select coalesce(jsonb_agg(x order by x->>'id'), '[]') from (
        select jsonb_build_object('id', id, 'job', job, 'at', started_at, 'error', left(error, 400)) x
        from pipeline_runs where error is not null and alerted_at is null order by id limit 25) f),
    'stuck', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'job', job, 'at', started_at)), '[]')
        from pipeline_runs where finished_at is null and error is null and alerted_at is null
         and started_at < now() - interval '2 hours'),
    'stale', (select coalesce(jsonb_agg(jsonb_build_object('job', j.job, 'last', l.at, 'max_gap', j.max_gap::text, 'note', j.note)), '[]')
        from pipeline_jobs j left join last l using (job)
        where j.active and coalesce(l.at, j.watch_from) < now() - j.max_gap
          and (j.stale_alerted_at is null or j.stale_alerted_at < coalesce(l.at, j.watch_from)
               or j.stale_alerted_at < now() - interval '24 hours')),
    'cron', (select coalesce(jsonb_agg(jsonb_build_object('job', c.jobname, 'at', d.start_time, 'error', left(d.return_message, 400))), '[]')
        from cron.job_run_details d join cron.job c using (jobid)
        where d.status = 'failed' and d.start_time > (select cron_checked_at from pipeline_alert_state))
  )
$$;

-- Mark what was emailed (called by the edge function after Resend accepts the email).
create or replace function public.pipeline_alerts_mark(p jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  update pipeline_runs set alerted_at = now()
   where id in (select (e->>'id')::bigint from jsonb_array_elements(coalesce(p->'failed','[]') || coalesce(p->'stuck','[]')) e);
  update pipeline_jobs set stale_alerted_at = now()
   where job in (select e->>'job' from jsonb_array_elements(coalesce(p->'stale','[]')) e);
  update pipeline_alert_state set cron_checked_at = (p->>'checked_at')::timestamptz where id = 1;
end $$;

-- Called by pg_cron: only wakes the edge function when there is something to send.
create or replace function public.kick_pipeline_alerts()
returns void language plpgsql security definer set search_path = public as $$
declare a jsonb := pipeline_alerts_pending();
begin
  if jsonb_array_length(a->'failed') + jsonb_array_length(a->'stuck')
     + jsonb_array_length(a->'stale') + jsonb_array_length(a->'cron') > 0 then
    perform net.http_post(
      url := 'https://cfzpayanhvvqtkuqfgof.supabase.co/functions/v1/pipeline-alerts',
      headers := jsonb_build_object('Content-Type','application/json','x-drain-token',(select value from app_secrets where name='drain_token')),
      body := '{}'::jsonb, timeout_milliseconds := 60000);
  else
    update pipeline_alert_state set cron_checked_at = (a->>'checked_at')::timestamptz where id = 1;
  end if;
end $$;

revoke all on function public.run_logged(text, text) from public, anon, authenticated;
revoke all on function public.pipeline_alerts_pending() from public, anon, authenticated;
revoke all on function public.pipeline_alerts_mark(jsonb) from public, anon, authenticated;
revoke all on function public.kick_pipeline_alerts() from public, anon, authenticated;
grant execute on function public.pipeline_alerts_pending() to service_role;
grant execute on function public.pipeline_alerts_mark(jsonb) to service_role;

-- Rewards sweep now logs its runs.
select cron.alter_job((select jobid from cron.job where jobname = 'reward-sweep'),
  command := $c$select public.run_logged('reward_sweep', 'select public.reward_sweep()::text')$c$);

select cron.schedule('pipeline-alerts', '*/10 * * * *', 'select public.kick_pipeline_alerts()');
