-- Applied to Supabase on 2026-12-12 (migration profile_titles). Kept here as the record.
-- Special titles (David, 2026-12-12): admins can give a member a title (first one: "Diamond King" for Adsil_cs,
--   who is close to the full Diamond Foil master set). Shown as a diamond-foil pill on the collection page,
--   the leaderboard and slab listings. Members can't set or change their own title.

alter table public.profiles add column if not exists title text;
alter table public.profiles drop constraint if exists profiles_title_len;
alter table public.profiles add constraint profiles_title_len check (title is null or length(title) between 1 and 32);

-- Only admins (or the service role) may change a title.
create or replace function public.profiles_title_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.title is distinct from old.title and auth.uid() is not null and not coalesce(public.is_admin(), false) then
    new.title := old.title;
  end if;
  return new;
end $$;
drop trigger if exists profiles_title_guard on public.profiles;
create trigger profiles_title_guard before update on public.profiles
  for each row execute function public.profiles_title_guard();

-- admin_set_title('Adsil_cs', 'Diamond King'); pass null or '' to remove.
create or replace function public.admin_set_title(p_handle text, p_title text)
returns text language plpgsql security definer set search_path = public as $$
declare t text := nullif(trim(coalesce(p_title, '')), ''); n int;
begin
  if auth.uid() is not null and not public.is_admin() then raise exception 'not allowed'; end if;
  update profiles set title = t where lower(handle) = lower(trim(p_handle));
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No member with handle %', p_handle; end if;
  return t;
end $$;
revoke all on function public.admin_set_title(text, text) from public, anon;
grant execute on function public.admin_set_title(text, text) to authenticated;

-- shared_profile: + title
drop function if exists public.shared_profile(text);
create function public.shared_profile(slug text)
returns table(handle text, instagram text, fav_character text, avatar text, badge text, show_slabs boolean,
              joined timestamptz, rank text, xp integer, title text)
language sql stable security definer set search_path = public as $$
  select p.handle, p.instagram, p.fav_character, p.avatar,
    case when m.active and (m.until is null or m.until > now()) then case when m.founding then 'founding' else 'premium' end end,
    p.show_slabs, p.created_at, x->>'rank', (x->>'xp')::int, p.title
  from public.profiles p
  left join public.memberships m on m.user_id = p.id
  cross join lateral (select public.user_xp(p.id) x) xx
  where p.share_slug = slug and p.sharing
$$;
revoke all on function public.shared_profile(text) from public;
grant execute on function public.shared_profile(text) to anon, authenticated;

-- scroll_leaderboard: + title
create or replace function public.scroll_leaderboard(p_limit integer default 25)
returns jsonb language sql stable security definer set search_path = public as $$
  with s as (
    select p.id, p.handle, p.fav_character fav, p.avatar, p.created_at, p.title,
      p.share_slug slug,
      case when m.active and (m.until is null or m.until > now()) then case when m.founding then 'founding' else 'premium' end end badge,
      x->>'rank' rank, (x->>'xp')::int xp
    from public.profiles p
    left join public.memberships m on m.user_id = p.id
    cross join lateral (select public.user_xp(p.id) x) xx
    where p.sharing
  ),
  r as (select s.*, rank() over (order by xp desc) pos, row_number() over (order by xp desc, created_at) ord from s where xp > 0)
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(jsonb_build_object('pos', pos, 'handle', handle, 'fav', fav, 'avatar', avatar, 'slug', slug,
                       'badge', badge, 'title', title, 'rank', rank, 'xp', xp, 'me', id = auth.uid()) order by ord)
                      from r where ord <= least(greatest(coalesce(p_limit, 25), 1), 100)), '[]'::jsonb),
    'total', (select count(*) from r),
    'me_hidden', exists (select 1 from public.profiles p where p.id = auth.uid() and not p.sharing),
    'me', (select jsonb_build_object('pos', pos, 'handle', handle, 'fav', fav, 'avatar', avatar, 'slug', slug, 'badge', badge,
                  'title', title, 'rank', rank, 'xp', xp, 'me', true, 'shown', ord <= least(greatest(coalesce(p_limit, 25), 1), 100))
           from r where id = auth.uid()))
$$;

-- featured_slab_json: + vendor_title (only for member listings)
create or replace function public.featured_slab_json(f featured_slabs)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', f.id, 'card_id', f.card_id, 'name', c.name, 'number', c.number, 'set_id', c.set_id,
    'set_name', s.name, 'set_kind', s.kind, 'set_released', s.released,
    'rarity', c.rarity, 'rarity_code', c.rarity_code, 'character', c.character, 'printings', c.printings, 'editions', c.editions,
    'grader', f.grader, 'grade', f.grade, 'price', f.price, 'photo_url', f.photo_url, 'verified', f.psa_verified,
    'pop', f.pop, 'pop_higher', f.pop_higher,
    'vendor_name', coalesce(p.handle, f.vendor_name, 'Seller'),
    'vendor_title', p.title,
    'vendor_avatar', coalesce(p.sell_avatar_url, f.vendor_avatar),
    'seller_verified', case when f.user_id is null then true else coalesce(p.seller_verified, false) end,
    'contact_kind', coalesce(seller_contact_kind(p), 'instagram'),
    'contact_label', case coalesce(seller_contact_kind(p), 'instagram')
                       when 'website' then regexp_replace(seller_contact(p), '^https://(www\.)?([^/]+).*$', '\2')
                       else '@' || coalesce(seller_contact(p), f.vendor_ig) end,
    'contact_url', case when p.id is not null then featured_contact_url(seller_contact_kind(p), seller_contact(p))
                        else featured_contact_url('instagram', f.vendor_ig) end,
    'vendor_link', case when p.id is not null then featured_profile_url(seller_contact_kind(p), seller_contact(p))
                        when f.vendor_ig is not null then featured_profile_url('instagram', f.vendor_ig) end,
    'profile_url', case when p.sharing and p.share_slug is not null then '/u/' || p.share_slug || '/' end,
    'vendor_ig', coalesce(f.vendor_ig, ''), 'note', f.note, 'added', coalesce(f.approved_at, f.created_at),
    'sold', f.sold, 'sold_price', f.sold_price, 'sold_at', f.sold_at)
  from cards c left join sets s on s.id = c.set_id left join profiles p on p.id = f.user_id
  where c.id = f.card_id;
$$;

select public.admin_set_title('Adsil_cs', 'Diamond King');
