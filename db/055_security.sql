-- Plan v2 Security (Nov 30): B11 weekly security check, B12 account deletion, small advisor fix.

-- B11: findings the weekly check has already seen (only new WARN/ERROR ones alert).
create table if not exists public.security_known (
  key text primary key,
  level text,
  title text,
  detail text,
  first_seen timestamptz not null default now()
);
alter table public.security_known enable row level security;   -- service key only

insert into public.pipeline_jobs (job, max_gap, note)
values ('security_check', '8 days', 'weekly Supabase security check (GitHub Action)')
on conflict (job) do nothing;

-- Advisor fix: pin the search path.
alter function public.sell_value_rank(text) set search_path = public;

-- B12: everything that must happen before the auth account is deleted.
-- Deleting the auth user then cascades the rest (profile, collections, slabs, sealed, lists, votes, battle votes,
-- scrolls, invites, messages, alert settings, memberships, Stripe row, Discord sync, rewards).
-- PLACEHOLDER choices (David said "whatever you think", Nov 30; revisit any time):
--   votes are deleted with the account; feedback and sell leads are kept with the member link removed.
create or replace function public.account_delete_prep(p_user uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare fb int; sl int; psa int;
begin
  update feedback set user_id = null where user_id = p_user;          get diagnostics fb = row_count;
  update sell_leads set user_id = null where user_id = p_user;        get diagnostics sl = row_count;
  delete from psa_requests where user_id = p_user;                    get diagnostics psa = row_count;
  return jsonb_build_object('feedback_unlinked', fb, 'sell_leads_unlinked', sl, 'psa_requests_deleted', psa);
end $$;
revoke all on function public.account_delete_prep(uuid) from public, anon, authenticated;
grant execute on function public.account_delete_prep(uuid) to service_role;

-- A short log so David can see deletions happened (no names or emails kept).
create table if not exists public.account_deletions (
  id bigserial primary key,
  deleted_at timestamptz not null default now(),
  had_club boolean,
  stats jsonb
);
alter table public.account_deletions enable row level security;   -- service key only
