-- One-click Discord join (David, 2026-12-02): "Connect Discord & join" links a member's Discord, adds them to the
-- Jonin Club server through the bot (Discord guilds.join) and gives the Club role right away when they have Club.
-- discord_joins remembers the last join per member, so the site can show "Discord connected" instead of the button.
create table if not exists public.discord_joins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  discord_id text not null,
  last_status integer,           -- Discord's answer: 201 joined, 204 was already in the server
  joined_at timestamptz,         -- last successful join (201 or 204)
  updated_at timestamptz not null default now()
);
alter table public.discord_joins enable row level security;
drop policy if exists "own discord join" on public.discord_joins;
create policy "own discord join" on public.discord_joins for select to authenticated using (user_id = auth.uid());
grant select on public.discord_joins to authenticated;
