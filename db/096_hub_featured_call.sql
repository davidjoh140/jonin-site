-- Jonin Hub → Featured slabs (2026-12-06, applied live). The Hub only talks to Supabase in SQL, so photo uploads and
-- PSA cert lookups go to Edge Function hub-featured through pg_net; the Hub reads the answer from net._http_response.
create or replace function public.hub_featured_call(p_body jsonb) returns bigint
language sql security definer set search_path to 'public' as $$
  select net.http_post(url := 'https://cfzpayanhvvqtkuqfgof.supabase.co/functions/v1/hub-featured',
    headers := jsonb_build_object('Content-Type','application/json','x-drain-token',(select value from app_secrets where name='drain_token')),
    body := p_body, timeout_milliseconds := 60000) $$;
revoke all on function public.hub_featured_call(jsonb) from public, anon, authenticated;
