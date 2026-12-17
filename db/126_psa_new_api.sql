-- PSA moved Jonin to its new API (developer.collectors.com, Dec 17 2026): 100 calls/day, one call per cert
-- (cert + images together). psa-lookup uses the new API when the PSA_API_KEY secret is set.
create or replace function public.psa_daily_limit() returns integer
  language sql immutable set search_path to 'public', 'pg_temp' as $$ select 100 $$;

create or replace function public.psa_member_claim(p_user uuid, p_cert text) returns text
  language plpgsql security definer set search_path to 'public' as $function$
declare n int;
begin
  perform pg_advisory_xact_lock(hashtext('psa_member'), hashtext(p_user::text));
  select count(*) into n from psa_requests where user_id = p_user and at > now() - interval '1 day';
  if n >= psa_member_cap() then return 'daily_cap'; end if;
  if exists (select 1 from psa_certs where cert = p_cert and status = 'error' and fetched_at > now() - interval '10 minutes') then
    return 'busy';
  end if;
  begin
    insert into psa_inflight(cert, at) values (p_cert, now())
      on conflict (cert) do update set at = now() where psa_inflight.at < now() - interval '2 minutes';
    if not found then return 'busy'; end if;
    if not psa_take(1, 0) then raise exception 'psa_limit' using errcode = 'JN001'; end if;   -- new API: 1 call per cert
    insert into psa_requests(user_id, cert) values (p_user, p_cert);
    return 'go';
  exception when sqlstate 'JN001' then return 'psa_limit';
  end;
end $function$;
