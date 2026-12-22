-- Applied to Supabase on 2026-12-22 (migration stolen_certs). Kept here as the record.
-- Stolen certs (David, 2026-12-22): a PRIVATE list of graded Naruto slabs reported stolen, any grading company.
--   * David keeps it in Jonin Hub -> Data to check -> Stolen certs. Nothing about it is public.
--   * Members can send a report (jonin.cards/stolen/). It waits for David as 'pending'; the sender can't see the list.
--   * stolen_access = members David lets in. They can check a cert and read listed entries, never the private columns
--     (who reported it, contact details, police number, private note, photo).
--   * Certs are stored as upper-case letters and digits only. Leading zeros are ignored when matching.
create table if not exists public.stolen_certs (
  id bigint generated always as identity primary key,
  grader text not null check (length(grader) between 1 and 30),
  cert text not null check (cert ~ '^[A-Z0-9]{4,20}$'),
  card_id text references public.cards(id) on update cascade on delete set null,
  card_text text,                      -- what was typed, when the card wasn't picked from the list
  grade text,
  stolen_on date,
  place text,                          -- city, show, or "in the mail"
  details text,                        -- shared with people who have access
  police boolean not null default false,
  recovered_on date,
  status text not null default 'pending' check (status in ('pending', 'listed', 'recovered', 'rejected')),
  -- private to David
  owner_contact text,
  police_ref text,
  private_note text,
  photo_b64 text check (length(photo_b64) <= 900000 and photo_b64 ~ '^[A-Za-z0-9+/=]+$'),  -- small JPEG; the Hub can only show pictures stored as data
  reported_by uuid references auth.users(id) on delete set null,   -- null = added by David
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index if not exists stolen_certs_match on public.stolen_certs (ltrim(cert, '0'));
-- one live entry per slab; extra member reports of the same slab can still wait as 'pending'
create unique index if not exists stolen_certs_one_live on public.stolen_certs (upper(grader), ltrim(cert, '0')) where status in ('listed', 'recovered');
create index if not exists stolen_certs_card on public.stolen_certs (card_id);
create index if not exists stolen_certs_reporter on public.stolen_certs (reported_by);

create table if not exists public.stolen_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.stolen_certs enable row level security;
alter table public.stolen_access enable row level security;
revoke all on public.stolen_certs, public.stolen_access from anon, authenticated;

create or replace function public.stolen_can_view() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select auth.uid() is not null and (public.is_admin()
    or exists (select 1 from stolen_access where user_id = auth.uid() and active)) $$;

-- p_cert null = the whole list; otherwise only that cert (any grading company)
create or replace function public.stolen_list(p_cert text default null)
returns table (grader text, cert text, card_id text, card text, number text, set_name text, grade text,
               stolen_on date, place text, details text, police boolean, status text, recovered_on date)
language plpgsql stable security definer set search_path to 'public' as $$
declare v text := ltrim(regexp_replace(upper(coalesce(p_cert, '')), '[^A-Z0-9]', '', 'g'), '0');
begin
  if not public.stolen_can_view() then raise exception 'You don''t have access to this list.'; end if;
  if p_cert is not null and v = '' then return; end if;
  return query select t.grader, t.cert, t.card_id, coalesce(c.name, t.card_text), c.number, s.name, t.grade,
      t.stolen_on, t.place, t.details, t.police, t.status, t.recovered_on
    from stolen_certs t left join cards c on c.id = t.card_id left join sets s on s.id = c.set_id
    where t.status in ('listed', 'recovered') and (p_cert is null or ltrim(t.cert, '0') = v)
    order by (t.status = 'listed') desc, t.stolen_on desc nulls last, t.id desc limit 2000;
end $$;

-- A member's report. Never says whether the cert is already on the list.
create or replace function public.submit_stolen_report(p jsonb) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid := auth.uid(); v_card text; v_on date;
  v_grader text := left(trim(coalesce(p->>'grader', '')), 30);
  v_cert text := regexp_replace(upper(coalesce(p->>'cert', '')), '[^A-Z0-9]', '', 'g');
  v_photo text := nullif(p->>'photo', '');
begin
  if v_uid is null then raise exception 'Please sign in to report a stolen slab.'; end if;
  if v_grader = '' then raise exception 'Pick the grading company.'; end if;
  if v_cert !~ '^[A-Z0-9]{4,20}$' then raise exception 'Check the cert number.'; end if;
  select id into v_card from cards where id = p->>'card_id';
  if v_card is null then raise exception 'Pick the card from the list.'; end if;
  begin v_on := (p->>'stolen_on')::date; exception when others then v_on := null; end;
  if v_on is null or v_on > current_date + 1 or v_on < date '2003-01-01' then raise exception 'Add the date it went missing.'; end if;
  if trim(coalesce(p->>'contact', '')) = '' then raise exception 'Add a way to reach you.'; end if;
  if v_photo is null then raise exception 'Add a photo of the slab or your proof of purchase.'; end if;
  if length(v_photo) > 900000 or v_photo !~ '^[A-Za-z0-9+/=]+$' then raise exception 'That photo didn''t work. Try another one.'; end if;
  if (select count(*) from stolen_certs where reported_by = v_uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'That''s 20 reports today. Message Jonin if you have more.'; end if;
  if exists (select 1 from stolen_certs where reported_by = v_uid and status = 'pending'
             and upper(grader) = upper(v_grader) and ltrim(cert, '0') = ltrim(v_cert, '0')) then
    raise exception 'You already reported this slab. It''s waiting to be checked.'; end if;
  insert into stolen_certs (grader, cert, card_id, grade, stolen_on, place, details, police, police_ref, owner_contact, photo_b64, reported_by)
  values (v_grader, v_cert, v_card, nullif(left(trim(coalesce(p->>'grade', '')), 10), ''), v_on,
    nullif(left(trim(coalesce(p->>'place', '')), 120), ''), nullif(left(trim(coalesce(p->>'details', '')), 600), ''),
    trim(coalesce(p->>'police_ref', '')) <> '', nullif(left(trim(coalesce(p->>'police_ref', '')), 80), ''),
    left(trim(p->>'contact'), 160), v_photo, v_uid);
end $$;

revoke all on function public.stolen_can_view(), public.stolen_list(text), public.submit_stolen_report(jsonb) from public, anon;
grant execute on function public.stolen_can_view(), public.stolen_list(text), public.submit_stolen_report(jsonb) to authenticated;
