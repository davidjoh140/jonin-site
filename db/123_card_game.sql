-- Bandai's new NARUTO CARD GAME (2027) on jonin.cards (David, Dec 16 2026).
-- Own tables, kept apart from the vintage sets/cards, so the scanner, prices, cards.json and the Card Index never
-- pick up new-game cards. Pages: /card-game/ and /card-game/<card>/ (pipeline/card_game.py). Card pages + card text
-- only for now: no collections, prices, alerts or deck builder.
-- status: demo = Gen Con 2026 demo card (may change before release), revealed = Bandai reveal of a release card,
-- confirmed = checked against the released product.
-- Card text is written in Jonin's own words (not copied), with the source named on every card.

create table if not exists public.ncg_sets (
  id text primary key,
  name text not null,
  code text,
  kind text not null default 'booster',          -- demo | starter | booster | promo
  released text,                                 -- free text until Bandai gives a date ('June 2027')
  sort int not null default 100,
  notes text,
  public boolean not null default true
);

create table if not exists public.ncg_cards (
  id text primary key,                           -- '<set id>-<number>' lower case, e.g. gencon-2026-demo-n-001
  set_id text not null references public.ncg_sets(id) on update cascade,
  number text not null,                          -- as printed, e.g. N-001
  name text not null,
  card_type text not null,                       -- Leader | Character | EX Character | Support | Chakra | Summon
  traits text,                                   -- slash-separated, as printed
  dmg int, pow int, hp int, life int,
  rarity text,                                   -- as shown on the card, null when not known
  text text,                                     -- effect in Jonin's own words
  status text not null default 'demo' check (status in ('demo', 'revealed', 'confirmed')),
  source_name text,
  source_url text,
  image_url text,                                -- Bandai's official image when there is one
  image_credit text default '© Masashi Kishimoto / Shueisha · Bandai',
  revealed_on date,
  public boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (set_id, number)
);

alter table public.ncg_sets enable row level security;
alter table public.ncg_cards enable row level security;
drop policy if exists ncg_sets_read on public.ncg_sets;
create policy ncg_sets_read on public.ncg_sets for select using (public);
drop policy if exists ncg_cards_read on public.ncg_cards;
create policy ncg_cards_read on public.ncg_cards for select using (public);

create or replace function public.ncg_touch() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists ncg_cards_touch on public.ncg_cards;
create trigger ncg_cards_touch before update on public.ncg_cards for each row execute function public.ncg_touch();
