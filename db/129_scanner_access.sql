-- Slab scanner access list (David, Dec 17 2026): its own list, separate from verified sellers.
-- profiles.can_scan, changed only by David (Jonin Hub → Members → a member's page → "Slab scanner" toggle, or SQL).
-- Members can't turn it on for themselves: profiles_guard_seller keeps it as it was for non-admin updates.
-- Starts with David's own account (davytcg) only.
alter table public.profiles
  add column if not exists can_scan boolean not null default false;

create or replace function public.profiles_guard_seller()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.seller_verified := false; new.seller_verified_at := null; new.sell_avatar_url := null; new.can_scan := false;
    else
      new.seller_verified := old.seller_verified; new.seller_verified_at := old.seller_verified_at; new.sell_avatar_url := old.sell_avatar_url;
      new.can_scan := old.can_scan;
    end if;
  elsif tg_op = 'UPDATE' and new.seller_verified and not old.seller_verified then
    new.seller_verified_at := now();
  end if;
  return new;
end $function$;

update public.profiles set can_scan = true where lower(handle) = 'davytcg';
