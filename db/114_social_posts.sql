-- Weekly Instagram + Facebook posts, reviewed one by one (David, 2026-12-09). See pipeline/social_week.py.
--   * The Sunday build writes next week's posts here (status draft) and renders their images to jonin.cards/social/.
--   * David reviews each post at jonin.cards/admin/social/: Approve, Skip, edit the caption, or Replace photo.
--     A replaced photo goes to the social-photos bucket; the post is set to 'rerender' and the next 15-minute run
--     draws it again (back to draft for another look). The photo is also kept in social_photos for that card + grade,
--     so later posts of the same card use it.
--   * The 15-minute run posts approved posts whose time has come (status posted, with the Instagram/Facebook ids).
-- Admin only (RLS); the pipeline uses the service key.

create table if not exists public.social_weeks (
  week date primary key,                 -- Monday
  built_at timestamptz not null default now(),
  pack jsonb not null default '[]'       -- copy-paste posts for the Facebook groups and r/jonincards
);

create table if not exists public.social_posts (
  id bigserial primary key,
  week date not null references public.social_weeks(week) on delete cascade,
  slot text not null,                    -- mon, tue, thu, fri, sun
  day date not null,
  post_at text not null default '19:00', -- New York time
  kind text not null,                    -- report, new_sale, spotlight, sold_listed, vote, guide, most_valuable
  title text not null default '',
  caption text not null default '',
  link text not null default '',
  data jsonb not null default '{}',      -- what the picture is drawn from (cards, prices, photos)
  images text[] not null default '{}',   -- public URLs of the rendered pictures
  needs_photo boolean not null default false,
  status text not null default 'draft'
    check (status in ('draft', 'rerender', 'approved', 'skipped', 'posted', 'failed')),
  ig_id text, fb_id text,
  tries int not null default 0,
  error text,
  updated_at timestamptz not null default now(),
  unique (week, slot)
);

create table if not exists public.social_photos (
  card_id text not null,
  grade_key text not null default '',    -- 'PSA 10', 'BGS 9.5' or '' for the card itself
  url text not null,
  created_at timestamptz not null default now(),
  primary key (card_id, grade_key)
);

alter table public.social_weeks enable row level security;
alter table public.social_posts enable row level security;
alter table public.social_photos enable row level security;

drop policy if exists "social weeks: admin" on public.social_weeks;
create policy "social weeks: admin" on public.social_weeks for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "social posts: admin" on public.social_posts;
create policy "social posts: admin" on public.social_posts for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "social photos: admin" on public.social_photos;
create policy "social photos: admin" on public.social_photos for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

grant select, insert, update, delete on public.social_weeks, public.social_posts, public.social_photos to authenticated;
grant usage on sequence public.social_posts_id_seq to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('social-photos', 'social-photos', true, 15728640, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "social photos bucket: admin upload" on storage.objects;
create policy "social photos bucket: admin upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'social-photos' and (select public.is_admin()));
drop policy if exists "social photos bucket: admin delete" on storage.objects;
create policy "social photos bucket: admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'social-photos' and (select public.is_admin()));
