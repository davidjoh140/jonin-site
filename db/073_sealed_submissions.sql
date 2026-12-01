-- 073 Sealed archive contributions (2026-12-01). NOT applied to the live project yet: tested on jonin-test only.
-- Needs David's OK before it goes to production (apply this file as migration `sealed_submissions`).
--
-- Additive only: two new tables, one private Storage bucket, policies and two admin functions. Nothing existing is
-- changed or dropped. Undo: see the commented block at the bottom.
--
-- What it does
--   Signed-in members send a photo, a correction or a missing release for the sealed archive from /sealed/ or a sealed
--   product page. Photos go to the private bucket `sealed-contributions` under <their user id>/..., re-encoded in the
--   browser (strips EXIF/GPS). A row lands in `sealed_submissions` as 'pending'. Nothing is published by this: David
--   reviews in /admin/ → Sealed submissions. "Send photo to review" copies a photo into the existing
--   sealed_image_candidates queue (Jonin Hub → Review → Sealed → Photos), so the normal pick → clean → R2 path still
--   decides what goes on the site. Catalog fixes are made by hand in the Sealed catalog; a submission never edits
--   `products`.
--
-- Security
--   * Insert: authenticated only; a trigger forces user_id = auth.uid(), status 'pending', clears review fields, checks
--     every file path sits in the member's own folder, and allows 10 submissions per hour per member.
--   * Read: members see their own submissions; admins (is_admin()) see and update all. No delete for members.
--   * Storage: members can upload only into <auth.uid()>/ in a private bucket (10 MB, jpeg/png/webp). Only admins can
--     read or delete. Public has no access.
--   * Every status change is written to sealed_submission_log (who, when, from → to, note).

create table if not exists public.sealed_submissions (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  product_id text references public.products(id) on update cascade on delete set null,
  kind text not null check (kind in ('photo','packaging_photo','variant','edition','correction','missing_release','history','sale_evidence')),
  message text not null check (char_length(trim(message)) between 2 and 4000),
  files text[] not null default '{}' check (cardinality(files) <= 6),
  credit_ok boolean not null default false,          -- member agreed to be credited by their Jonin name
  license_ok boolean not null default false,         -- member owns the photos and lets Jonin show them
  page text check (page is null or char_length(page) <= 300),
  status text not null default 'pending' check (status in ('pending','approved','rejected','duplicate')),
  duplicate_of bigint references public.sealed_submissions(id) on delete set null,
  review_note text check (review_note is null or char_length(review_note) <= 2000),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (cardinality(files) = 0 or license_ok)       -- photos only with the member's permission
);
create index if not exists sealed_submissions_status_idx on public.sealed_submissions (status, created_at desc);
create index if not exists sealed_submissions_product_idx on public.sealed_submissions (product_id) where product_id is not null;
create index if not exists sealed_submissions_user_idx on public.sealed_submissions (user_id, created_at desc);

create table if not exists public.sealed_submission_log (
  id bigint generated always as identity primary key,
  submission_id bigint not null references public.sealed_submissions(id) on delete cascade,
  at timestamptz not null default now(),
  by_user uuid references auth.users(id) on delete set null,
  from_status text, to_status text, note text
);
create index if not exists sealed_submission_log_sub_idx on public.sealed_submission_log (submission_id);

alter table public.sealed_submissions enable row level security;
alter table public.sealed_submission_log enable row level security;
revoke all on public.sealed_submissions from anon;
revoke all on public.sealed_submission_log from anon, authenticated;
grant select, insert, update on public.sealed_submissions to authenticated;
grant select on public.sealed_submission_log to authenticated;

drop policy if exists "sealed sub insert own" on public.sealed_submissions;
create policy "sealed sub insert own" on public.sealed_submissions for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending');
drop policy if exists "sealed sub read own" on public.sealed_submissions;
create policy "sealed sub read own" on public.sealed_submissions for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "sealed sub admin update" on public.sealed_submissions;
create policy "sealed sub admin update" on public.sealed_submissions for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "sealed sub log admin read" on public.sealed_submission_log;
create policy "sealed sub log admin read" on public.sealed_submission_log for select to authenticated
  using ((select public.is_admin()));

-- Insert guard: who, status, file paths, rate limit.
create or replace function public.sealed_submission_guard()
 returns trigger language plpgsql security definer set search_path to 'public'
as $$
declare uid uuid := auth.uid(); f text;
begin
  if uid is null then
    raise exception 'Sign in to send a contribution';
  end if;
  new.user_id := uid;
  new.status := 'pending';
  new.duplicate_of := null; new.review_note := null; new.reviewed_by := null; new.reviewed_at := null;
  new.created_at := now();
  foreach f in array coalesce(new.files, '{}') loop
    if f !~ ('^' || uid::text || '/[A-Za-z0-9_-]{1,64}/[0-9]{1,2}\.(jpg|png|webp)$') then
      raise exception 'Bad file path';
    end if;
  end loop;
  if (select count(*) from public.sealed_submissions where user_id = uid and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Too many contributions in the last hour, please try again later';
  end if;
  return new;
end $$;
drop trigger if exists sealed_submission_guard on public.sealed_submissions;
create trigger sealed_submission_guard before insert on public.sealed_submissions
  for each row execute function public.sealed_submission_guard();

-- Review stamp + audit trail on every status change (admins only can update, see policy).
create or replace function public.sealed_submission_review()
 returns trigger language plpgsql security definer set search_path to 'public'
as $$
begin
  if new.user_id is distinct from old.user_id or new.files is distinct from old.files or new.message is distinct from old.message
     or new.created_at is distinct from old.created_at or new.credit_ok is distinct from old.credit_ok
     or new.license_ok is distinct from old.license_ok then
    raise exception 'Only the review fields and product can change';
  end if;
  if new.status is distinct from old.status or new.review_note is distinct from old.review_note
     or new.product_id is distinct from old.product_id then
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
    insert into public.sealed_submission_log (submission_id, by_user, from_status, to_status, note)
    values (new.id, auth.uid(), old.status, new.status,
            concat_ws(' · ', new.review_note,
                      case when new.product_id is distinct from old.product_id then 'product ' || coalesce(old.product_id, '—') || ' → ' || coalesce(new.product_id, '—') end));
  end if;
  return new;
end $$;
drop trigger if exists sealed_submission_review on public.sealed_submissions;
create trigger sealed_submission_review before update on public.sealed_submissions
  for each row execute function public.sealed_submission_review();
-- Trigger functions are not API endpoints.
revoke all on function public.sealed_submission_guard(), public.sealed_submission_review() from public, anon, authenticated;

-- Admin: queue a submitted photo in the existing sealed photo review (Jonin Hub → Review → Sealed → Photos).
-- p_url is a signed Storage URL the admin page makes (30 days), so the Sync workflow's --mirror step can download it.
create or replace function public.admin_sealed_photo_to_review(p_submission bigint, p_path text, p_url text)
 returns bigint language plpgsql security definer set search_path to 'public'
as $$
declare s public.sealed_submissions; new_id bigint;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  select * into s from public.sealed_submissions where id = p_submission;
  if s.id is null then raise exception 'No such submission'; end if;
  if s.product_id is null then raise exception 'Pick the product first'; end if;
  if not (p_path = any(s.files)) then raise exception 'File is not part of this submission'; end if;
  if p_url !~ '^https://[a-z0-9]+\.supabase\.co/storage/v1/object/sign/sealed-contributions/' then raise exception 'Bad URL'; end if;
  insert into public.sealed_image_candidates (product_id, image_url, source_url, title, note, status)
  values (s.product_id, p_url, 'community:' || s.id || ':' || p_path, 'Community photo (submission #' || s.id || ')',
          'From a member contribution' || case when s.credit_ok then ' (may be credited)' else '' end, 'pending')
  on conflict (product_id, image_url) do nothing
  returning id into new_id;
  return new_id;
end $$;
revoke all on function public.admin_sealed_photo_to_review(bigint, text, text) from public, anon;
grant execute on function public.admin_sealed_photo_to_review(bigint, text, text) to authenticated;

-- Admin list with the contributor's display name (profiles) for the review screen.
create or replace function public.admin_sealed_submissions(p_status text default 'pending')
 returns table (id bigint, created_at timestamptz, kind text, product_id text, product_name text, message text,
                files text[], credit_ok boolean, license_ok boolean, page text, status text, review_note text,
                duplicate_of bigint, reviewed_at timestamptz, user_id uuid, who text, email text)
 language plpgsql stable security definer set search_path to 'public'
as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return query
  select s.id, s.created_at, s.kind, s.product_id, p.name, s.message, s.files, s.credit_ok, s.license_ok, s.page,
         s.status, s.review_note, s.duplicate_of, s.reviewed_at, s.user_id, pr.handle::text, u.email::text
  from public.sealed_submissions s
  left join public.products p on p.id = s.product_id
  left join public.profiles pr on pr.id = s.user_id
  left join auth.users u on u.id = s.user_id
  where p_status = 'all' or s.status = p_status
  order by s.created_at desc
  limit 300;
end $$;
revoke all on function public.admin_sealed_submissions(text) from public, anon;
grant execute on function public.admin_sealed_submissions(text) to authenticated;

-- Admin: product names for the "which product is this?" picker (products has no API access otherwise).
create or replace function public.admin_sealed_products()
 returns table (id text, name text, public boolean)
 language plpgsql stable security definer set search_path to 'public'
as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return query select p.id, p.name, p.public from public.products p order by p.set_id, p.sort, p.name;
end $$;
revoke all on function public.admin_sealed_products() from public, anon;
grant execute on function public.admin_sealed_products() to authenticated;

-- Private bucket for the photos.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sealed-contributions', 'sealed-contributions', false, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "sealed contrib: own upload" on storage.objects;
create policy "sealed contrib: own upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'sealed-contributions' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "sealed contrib: admin read" on storage.objects;
create policy "sealed contrib: admin read" on storage.objects for select to authenticated
  using (bucket_id = 'sealed-contributions' and (select public.is_admin()));
drop policy if exists "sealed contrib: admin delete" on storage.objects;
create policy "sealed contrib: admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'sealed-contributions' and (select public.is_admin()));

-- Undo (only if nothing worth keeping was submitted):
--   drop function if exists public.admin_sealed_products(), public.admin_sealed_submissions(text), public.admin_sealed_photo_to_review(bigint,text,text);
--   drop table if exists public.sealed_submission_log, public.sealed_submissions;
--   drop function if exists public.sealed_submission_guard(), public.sealed_submission_review();
--   drop policy "sealed contrib: own upload" on storage.objects; drop policy "sealed contrib: admin read" on storage.objects;
--   drop policy "sealed contrib: admin delete" on storage.objects;
--   (empty the bucket in the dashboard, then) delete from storage.buckets where id = 'sealed-contributions';
