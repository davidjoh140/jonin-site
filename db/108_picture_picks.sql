-- Picture review (David, Dec 6 2026): his pick for each Top 100 / article picture, set from the review page on the
-- picture-review preview branch. One row per card + version. Locked rows are final; the site build reads them.
-- The page has no Jonin sign-in (it runs on a pages.dev preview), so writes go through two RPCs that check a review
-- passcode. Only its SHA-256 is stored here; David has the code.
create table if not exists public.picture_picks (
  key text primary key,                 -- '<card_id>|<version>', e.g. '26:N-1537|Unlimited · Full art'
  card_id text not null,
  version text not null,
  choice text not null check (choice in ('new', 'current', 'link', 'upload')),
  image_url text,                       -- choice = 'link'
  image_data text,                      -- choice = 'upload': data:image/jpeg;base64,... (resized in the browser)
  note text,
  locked boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.picture_picks enable row level security;
drop policy if exists "picture picks: admin read" on public.picture_picks;
create policy "picture picks: admin read" on public.picture_picks for select to authenticated using ((select is_admin()));

create table if not exists public.picture_review_code (hash text primary key);
alter table public.picture_review_code enable row level security;   -- no policies: RPCs only
insert into public.picture_review_code values ('12946fae1c03c2649a2b139c9f13663355790a525734bd6ec7f30b50aae6ed6a') on conflict do nothing;

create or replace function public.picture_picks_get(p_code text)
returns setof public.picture_picks language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from picture_review_code where hash = encode(sha256(convert_to(p_code, 'UTF8')), 'hex')) then
    raise exception 'wrong code' using errcode = '28000';
  end if;
  return query select * from picture_picks;
end $$;

create or replace function public.picture_pick_save(p_code text, p_key text, p_card text, p_version text, p_choice text,
  p_url text, p_image text, p_note text, p_locked boolean)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare t timestamptz := now();
begin
  if not exists (select 1 from picture_review_code where hash = encode(sha256(convert_to(p_code, 'UTF8')), 'hex')) then
    raise exception 'wrong code' using errcode = '28000';
  end if;
  if length(coalesce(p_image, '')) > 2000000 then raise exception 'image too big'; end if;
  if p_image is not null and p_image !~ '^data:image/(jpeg|png|webp);base64,' then raise exception 'not an image'; end if;
  if p_url is not null and p_url !~ '^https://' then raise exception 'link must start with https://'; end if;
  insert into picture_picks (key, card_id, version, choice, image_url, image_data, note, locked, updated_at)
  values (p_key, p_card, p_version, p_choice, p_url, p_image, p_note, coalesce(p_locked, false), t)
  on conflict (key) do update set choice = excluded.choice, image_url = excluded.image_url,
    image_data = coalesce(excluded.image_data, case when excluded.choice = 'upload' then picture_picks.image_data end),
    note = excluded.note, locked = excluded.locked, updated_at = t;
  return t;
end $$;
revoke all on function public.picture_picks_get(text) from public;
revoke all on function public.picture_pick_save(text, text, text, text, text, text, text, text, boolean) from public;
grant execute on function public.picture_picks_get(text) to anon, authenticated;
grant execute on function public.picture_pick_save(text, text, text, text, text, text, text, text, boolean) to anon, authenticated;
