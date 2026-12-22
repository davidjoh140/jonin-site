-- Applied to Supabase on 2026-12-22 (migration stolen_hits). Kept here as the record.
-- Flags slabs on David's private stolen list (db/152) when they turn up on eBay or Jonin (David, 2026-12-22).
--   confirmed = same grader + cert -> emailed to david@jonin.cards. possible = same card, grader, grade and edition on eBay
--   with no cert shown -> Hub only. He decides each one in Jonin Hub -> Data to check -> Stolen certs -> Matches.
--   Runs every 5 minutes (pg_cron 'stolen-sweep'); collect_sales.check_stolen reads the cert off possible eBay matches hourly.
alter table public.stolen_certs add column if not exists edition text;

create table if not exists public.stolen_hits (
  id bigint generated always as identity primary key,
  stolen_id bigint not null references public.stolen_certs(id) on delete cascade,
  kind text not null check (kind in ('confirmed', 'possible')),
  source text not null check (source in ('ebay', 'ebay_sold', 'scan', 'collection', 'for_sale', 'sale_report')),
  ref text not null,
  title text,
  url text,
  price numeric,
  user_id uuid references auth.users(id) on delete set null,
  status text not null default 'new' check (status in ('new', 'yes', 'no')),
  auto_note text,
  cert_checked_at timestamptz,
  first_at timestamptz not null default now(),
  emailed_at timestamptz,
  decided_at timestamptz,
  unique (stolen_id, source, ref)
);
create index if not exists stolen_hits_user on public.stolen_hits (user_id);
alter table public.stolen_hits enable row level security;
revoke all on public.stolen_hits from anon, authenticated;

create or replace function public.stolen_key(p text) returns text language sql immutable set search_path to 'public' as $$
  select ltrim(regexp_replace(upper(coalesce(p, '')), '[^A-Z0-9]', '', 'g'), '0') $$;

create or replace function public.stolen_sweep() returns text
language plpgsql security definer set search_path to 'public' as $$
declare n_new int := 0; n_mail int := 0; v_body text; v_subj text;
begin
  perform pg_advisory_xact_lock(hashtext('stolen_sweep'));
  if not exists (select 1 from stolen_certs where status = 'listed') then return 'nothing listed'; end if;

  with t as (
    select id, upper(grader) g, stolen_key(cert) c, card_id, nullif(split_part(trim(coalesce(grade, '')), ' ', 1), '') gr,
           nullif(edition, '') ed, coalesce(stolen_on::timestamptz, created_at) since
    from stolen_certs where status = 'listed'),
  live as (
    select l.*, upper(l.grader) g, stolen_key(l.spec_cert) k from listings l
    where l.state = 'active' and coalesce(nullif(l.grader, ''), 'Raw') <> 'Raw'),
  m as (
    select t.id sid, 'confirmed' kind, 'ebay' source, l.external_id ref, l.title, l.url, l.price, null::uuid uid
      from t join live l on (l.k = t.c and l.g = t.g)
        or (length(t.c) >= 7 and l.title ~ ('(^|[^0-9A-Za-z])0*' || t.c || '([^0-9A-Za-z]|$)'))
    union all
    select t.id, 'possible', 'ebay', l.external_id, l.title, l.url, l.price, null
      from t join live l on l.card_id = t.card_id and l.g = t.g and split_part(l.grade, ' ', 1) = t.gr
        and (t.ed is null or coalesce(l.edition, '') in ('', '?', t.ed))
      where l.k = '' and not (length(t.c) >= 7 and l.title ~ ('(^|[^0-9A-Za-z])0*' || t.c || '([^0-9A-Za-z]|$)'))
    union all
    select t.id, 'confirmed', 'ebay_sold', s.id::text, coalesce(s.title, 'Sold on eBay ' || s.sold_at::date), s.url, s.price, null
      from t join sales s on s.cert is not null and stolen_key(s.cert) = t.c and upper(s.grader) = t.g and s.sold_at >= t.since
    union all
    select t.id, 'confirmed', 'scan', r.user_id::text, 'Cert looked up on Jonin', null, null, r.user_id
      from t join (select distinct user_id, cert from psa_requests) r on t.g = 'PSA' and stolen_key(r.cert) = t.c
    union all
    select t.id, 'confirmed', 'collection', x.id::text, 'Added to a collection', null, null, x.user_id
      from t join collection_slabs x on x.cert is not null and stolen_key(x.cert) = t.c and upper(x.grader) = t.g
    union all
    select t.id, 'confirmed', 'for_sale', f.id::text, 'Listed for sale on Jonin' || coalesce(' by ' || f.vendor_name, ''), 'https://jonin.cards/slabs/', f.price, f.user_id
      from t join featured_slabs f on f.cert is not null and stolen_key(f.cert) = t.c and upper(f.grader) = t.g
    union all
    select t.id, 'confirmed', 'sale_report', p.id::text, 'Private sale reported for ' || p.sold_on, null, p.price, p.user_id
      from t join private_sale_reports p on p.cert is not null and stolen_key(p.cert) = t.c and upper(p.grader) = t.g and p.sold_on >= t.since::date),
  one as (select distinct on (sid, source, ref) * from m order by sid, source, ref, kind)
  insert into stolen_hits as h (stolen_id, kind, source, ref, title, url, price, user_id)
  select sid, kind, source, ref, left(title, 300), url, price, uid from one
  on conflict (stolen_id, source, ref) do update
    set kind = 'confirmed', status = 'new', decided_at = null, auto_note = null
    where h.kind = 'possible' and excluded.kind = 'confirmed';
  get diagnostics n_new = row_count;

  -- a possible match whose own cert turned up and is a different slab
  update stolen_hits h set status = 'no', decided_at = now(), auto_note = 'Listing shows cert ' || l.spec_cert
    from listings l, stolen_certs t
    where h.kind = 'possible' and h.status = 'new' and h.source = 'ebay' and l.external_id = h.ref and t.id = h.stolen_id
      and stolen_key(l.spec_cert) <> '' and stolen_key(l.spec_cert) <> stolen_key(t.cert);

  select count(*), string_agg(format(E'%s %s, cert %s\n%s%s%s%s', t.grader, coalesce(c.name || ' ' || c.number, t.card_text, 'card not given'), t.cert,
           h.title, coalesce(' ($' || h.price || ')', ''), coalesce(E'\nMember: ' || coalesce('@' || p.handle, u.email), ''), coalesce(E'\n' || h.url, '')), E'\n\n' order by h.id)
    into n_mail, v_body
    from stolen_hits h join stolen_certs t on t.id = h.stolen_id left join cards c on c.id = t.card_id
    left join profiles p on p.id = h.user_id left join auth.users u on u.id = h.user_id
    where h.kind = 'confirmed' and h.status = 'new' and h.emailed_at is null;
  if n_mail > 0 then
    v_subj := case when n_mail = 1 then 'Jonin: a stolen slab turned up' else 'Jonin: ' || n_mail || ' stolen slab matches' end;
    insert into email_outbox (subject, body_text) values (v_subj,
      v_body || E'\n\nThe cert number matches your stolen list. Check it in Jonin Hub > Data to check > Stolen certs > Matches. Nobody else has been told.');
    update stolen_hits set emailed_at = now() where kind = 'confirmed' and status = 'new' and emailed_at is null;
  end if;
  return n_new || ' new or upgraded, ' || n_mail || ' emailed';
end $$;

-- the hourly eBay job: which possible matches still need their cert looked up, and what it found
create or replace function public.stolen_to_check() returns table (hit_id bigint, external_id text)
language sql stable security definer set search_path to 'public' as $$
  select h.id, h.ref from stolen_hits h join listings l on l.external_id = h.ref and l.state = 'active'
  where h.source = 'ebay' and h.kind = 'possible' and h.status = 'new' and h.cert_checked_at is null order by h.id limit 40 $$;

create or replace function public.stolen_hit_cert(p_hit bigint, p_cert text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare k text := stolen_key(p_cert);
begin
  update stolen_hits h set cert_checked_at = now(),
      kind = case when k <> '' and k = stolen_key(t.cert) then 'confirmed' else h.kind end,
      status = case when k <> '' and k <> stolen_key(t.cert) then 'no' else h.status end,
      decided_at = case when k <> '' and k <> stolen_key(t.cert) then now() else h.decided_at end,
      auto_note = case when k <> '' and k <> stolen_key(t.cert) then 'Listing shows cert ' || p_cert else h.auto_note end
    from stolen_certs t where h.id = p_hit and t.id = h.stolen_id and h.kind = 'possible' and h.status = 'new';
end $$;

-- the slab scanner tells us which cert was looked up. Always answers nothing, so it can't be used to check the list.
create or replace function public.slab_seen(p_cert text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null then return; end if;
  insert into stolen_hits (stolen_id, kind, source, ref, title, user_id)
  select t.id, 'confirmed', 'scan', auth.uid()::text, 'Cert looked up on Jonin', auth.uid()
    from stolen_certs t where t.status = 'listed' and upper(t.grader) = 'PSA' and stolen_key(t.cert) = stolen_key(p_cert)
  on conflict (stolen_id, source, ref) do nothing;
end $$;

revoke all on function public.stolen_key(text), public.stolen_sweep(), public.stolen_to_check(), public.stolen_hit_cert(bigint, text), public.slab_seen(text) from public, anon, authenticated;
grant execute on function public.stolen_sweep(), public.stolen_to_check(), public.stolen_hit_cert(bigint, text), public.stolen_key(text) to service_role;
grant execute on function public.slab_seen(text) to authenticated;

select cron.schedule('stolen-sweep', '*/5 * * * *', 'select public.stolen_sweep()');
