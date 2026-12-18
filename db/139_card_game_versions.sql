-- Naruto Card Game (2027): versions under each card, plus pre-release promos and products (David, Dec 18 2026).
-- One card number can have several versions (like vintage foil printings): base, parallel / alt art, special,
-- manga-style and so on. Bandai hasn't named the first set's rare versions yet, so treatment names are PLACEHOLDERS
-- until the reveals (Jump Festa, Dec 19-20 2026), then renamed with David.
-- English only for now (David, Dec 18).

create table if not exists public.ncg_printings (
  id bigserial primary key,
  card_id text not null references public.ncg_cards(id) on update cascade on delete cascade,
  treatment text not null default 'Base',       -- PLACEHOLDER names: Base | Parallel | Special | Manga-style | other
  source text,                                  -- Booster | Starter deck | Promo | Event | Prize
  pull_rate text,                               -- free text once collectors work it out, e.g. 'about 1 per box'
  serial text,                                  -- e.g. '/99' when numbered
  language text not null default 'English',
  image_url text,
  notes text,
  sort int not null default 100,
  public boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (card_id, treatment, source)
);

alter table public.ncg_printings enable row level security;
drop policy if exists ncg_printings_read on public.ncg_printings;
create policy ncg_printings_read on public.ncg_printings for select using (public);
drop trigger if exists ncg_printings_touch on public.ncg_printings;
create trigger ncg_printings_touch before update on public.ncg_printings for each row execute function public.ncg_touch();

-- New set kinds: promo (promo cards), collection (premium card collections), accessory (playmats etc.).
-- Rows below start hidden (public = false) and are switched on when David merges the page change.
insert into public.ncg_sets (id, name, code, kind, released, sort, notes, public) values
  ('promos', 'Promo cards', null, 'promo', 'From July 2026', 30,
   'Event and promotional cards handed out ahead of and after launch.', false),
  ('pcc-vol00', 'Premium Card Collection vol.00 -Chakra Set-', null, 'collection',
   'Early 2027 · trial events and select Bandai Card Games Fest venues', 40,
   'Sold ahead of launch at trial events only. Card list not revealed yet.', false),
  ('playmat-naruto-vs-sasuke', 'Official Playmat -Naruto vs. Sasuke-', null, 'accessory',
   'Early 2027 · trial events and select Bandai Card Games Fest venues', 41,
   'Sold ahead of launch at trial events only.', false)
on conflict (id) do nothing;

insert into public.ncg_cards (id, set_id, number, name, card_type, status, source_name, source_url, revealed_on, public)
values ('promos-cp-001', 'promos', 'CP-001', 'Chakra Card (Gen Con 2026 Ver.)', 'Chakra', 'revealed',
        'Bandai press release (Anime News Network)',
        'https://www.animenewsnetwork.com/press-release/2026-06-19/bandai-card-games-reveals-naruto-card-game/.238692',
        '2026-06-18', false)
on conflict (id) do nothing;

insert into public.ncg_printings (card_id, treatment, source, notes, public)
values ('promos-cp-001', 'Promo', 'Event', 'Given with the Gen Con 2026 tutorial session gift set.', false)
on conflict do nothing;
