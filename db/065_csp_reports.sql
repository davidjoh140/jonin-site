-- Safety pass #3 (David OK, 2026-12-01): security headers in watch-only ("report-only") mode.
-- Browsers send a report when the jonin.cards Content-Security-Policy WOULD have blocked something. The csp-report
-- Edge Function passes each report here. Same problem on the same page type = one row with a counter, so the table stays
-- tiny. Capped at 500 distinct rows so nobody can fill it up. Service role only (no RLS policies).
create table if not exists public.csp_reports (
  key text primary key,          -- directive | blocked source | page type
  directive text, blocked text, page text, sample text,
  hits integer not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);
alter table public.csp_reports enable row level security;

create or replace function public.csp_report_add(p_directive text, p_blocked text, p_page text, p_sample text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare k text := left(coalesce(p_directive,''),60) || '|' || left(coalesce(p_blocked,''),200) || '|' || left(coalesce(p_page,''),120);
begin
  update csp_reports set hits = hits + 1, last_at = now() where key = k;
  if found then return; end if;
  if (select count(*) from csp_reports) >= 500 then return; end if;
  insert into csp_reports(key, directive, blocked, page, sample)
  values (k, left(p_directive,60), left(p_blocked,200), left(p_page,120), left(p_sample,200))
  on conflict (key) do update set hits = csp_reports.hits + 1, last_at = now();
end $$;
revoke execute on function public.csp_report_add(text, text, text, text) from public, anon, authenticated;
grant execute on function public.csp_report_add(text, text, text, text) to service_role;
