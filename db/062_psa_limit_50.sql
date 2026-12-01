-- PSA API plan (David, 2026-11-30): $179/yr, 50 calls a day. The shared daily counter (psa_take) still used the
-- old free tier's 100, so Jonin could go over the paid plan. Members keep PSA_MEMBER_RESERVE of the 50.
create or replace function public.psa_daily_limit() returns integer
language sql immutable set search_path to 'public', 'pg_temp' as $$ select 50 $$;
