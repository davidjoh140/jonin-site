-- Safety pass #2 (David OK, 2026-12-01): make the PSA per-member cap airtight and never pay twice for one cert.
-- Before: psa-lookup counted a member's lookups, then recorded the new one later, so requests sent at the same moment
-- all slipped under the cap. Two people adding the same new cert at once both spent PSA calls.
-- Now one database call does it all under a lock: check the member's cap, claim the cert, take 2 of the day's calls,
-- record the request. If any step says no, nothing is spent or recorded.

-- Certs being fetched right now. psa-lookup deletes the row when done; a stuck row expires after 2 minutes.
create table if not exists public.psa_inflight (cert text primary key, at timestamptz not null default now());
alter table public.psa_inflight enable row level security;   -- service role only, like psa_certs

-- Returns: 'go' (look it up now), 'daily_cap', 'busy' (being fetched / just errored; the hourly queue picks it up), 'psa_limit'.
create or replace function public.psa_member_claim(p_user uuid, p_cert text) returns text
language plpgsql security definer set search_path to 'public' as $$
declare n int;
begin
  perform pg_advisory_xact_lock(hashtext('psa_member'), hashtext(p_user::text));   -- one member, one request at a time
  select count(*) into n from psa_requests where user_id = p_user and at > now() - interval '1 day';
  if n >= psa_member_cap() then return 'daily_cap'; end if;
  -- PLACEHOLDER (David can change): a cert that errored in the last 10 minutes waits for the hourly retry.
  if exists (select 1 from psa_certs where cert = p_cert and status = 'error' and fetched_at > now() - interval '10 minutes') then
    return 'busy';
  end if;
  begin
    insert into psa_inflight(cert, at) values (p_cert, now())
      on conflict (cert) do update set at = now() where psa_inflight.at < now() - interval '2 minutes';
    if not found then return 'busy'; end if;
    if not psa_take(2, 0) then raise exception 'psa_limit' using errcode = 'JN001'; end if;   -- undoes the claim
    insert into psa_requests(user_id, cert) values (p_user, p_cert);
    return 'go';
  exception when sqlstate 'JN001' then return 'psa_limit';
  end;
end $$;
revoke execute on function public.psa_member_claim(uuid, text) from public, anon, authenticated;
grant execute on function public.psa_member_claim(uuid, text) to service_role;

-- The hourly queue skips certs a member is fetching right now.
create or replace function public.psa_pending_certs(p_limit integer) returns setof text
language sql stable security definer set search_path to 'public' as $$
  select s.cert from collection_slabs s left join psa_certs c on c.cert = s.cert
  where s.psa_status = 'pending' and (c.cert is null or (c.status = 'error' and c.fetched_at < now() - interval '1 hour'))
    and not exists (select 1 from psa_inflight f where f.cert = s.cert and f.at > now() - interval '2 minutes')
  group by s.cert order by min(s.created_at) limit p_limit
$$;
