-- Plan v2, Phase 1A item 3: weekly report without Claude.
-- GitHub Actions put finished reports into email_outbox; a trigger wakes the send-outbox edge
-- function, which emails them through Resend (the key already lives in Supabase).
-- Only David's address is allowed, so nothing here can email anyone else.

create table if not exists public.email_outbox (
  id bigint generated always as identity primary key,
  to_addr text not null default 'david@jonin.cards' check (to_addr in ('david@jonin.cards')),
  subject text not null,
  body_text text not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  error text
);
alter table public.email_outbox enable row level security;

create or replace function public.kick_send_outbox()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url := 'https://cfzpayanhvvqtkuqfgof.supabase.co/functions/v1/send-outbox',
    headers := jsonb_build_object('Content-Type','application/json','x-drain-token',(select value from app_secrets where name='drain_token')),
    body := '{}'::jsonb, timeout_milliseconds := 60000);
  return null;
end $$;
drop trigger if exists email_outbox_send on public.email_outbox;
create trigger email_outbox_send after insert on public.email_outbox
  for each statement execute function public.kick_send_outbox();

-- Member and waitlist numbers for the weekly report (read only).
create or replace function public.weekly_report_stats()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'new_accounts',      (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'new_accounts_prev', (select count(*) from auth.users where created_at between now() - interval '14 days' and now() - interval '7 days'),
    'accounts_total',    (select count(*) from auth.users),
    'founding_left',     public.founding_spots_left(),
    'waitlist_total',    (select count(distinct lower(email)) from premium_waitlist),
    'waitlist_week',     (select count(distinct lower(email)) from premium_waitlist where created_at > now() - interval '7 days')
  )
$$;

revoke all on function public.kick_send_outbox() from public, anon, authenticated;
revoke all on function public.weekly_report_stats() from public, anon, authenticated;
grant execute on function public.weekly_report_stats() to service_role;

insert into public.pipeline_jobs (job, max_gap, note)
values ('weekly_report', '8 days', 'Monday report email (GitHub Action)')  -- watch_from set to 2 days after deploy on live
on conflict (job) do nothing;
