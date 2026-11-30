-- Decklists (2026-11-30, David: "record the decklists we have and put them up on the site").
-- deck_cards: one row per card line in a theme / starter deck: which product, which card, how many, and which part of
--   the box it's in (main deck or a sideboard). card_id is null when we only know the card's name (The Chosen
--   sideboards on stop2shop list names, no numbers); the page still shows the name.
-- Not readable with the publishable key (same as the sealed tables): export_cards.py (service key) writes what the
-- site shows into pipeline/sealed.json (sealed pages) and public/cards.json (card pages: "In decks").
-- Data loaded the same day from the lists collected in harness entry 136 (David's files, bandaicg.com posts he
-- pasted, stop2shop deck pages). The database is the source of truth from here on.

create table if not exists deck_cards (
  id bigint generated always as identity primary key,
  product_id text not null references products(id) on update cascade on delete cascade,
  card_id text references cards(id) on update cascade on delete set null,
  number text,                       -- as the source printed it, e.g. N-US014
  name text not null,                -- as the source printed it
  qty int not null default 1 check (qty > 0),
  section text not null default 'main',   -- 'main', 'sideboard', 'sideboard red', ...
  sort int not null default 0,       -- order within the section, as the source lists them
  source text,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists deck_cards_product on deck_cards (product_id, section, sort);
create index if not exists deck_cards_card on deck_cards (card_id);
alter table deck_cards enable row level security;   -- no policies: service key only

-- The Path to Hokage: 4 starter decks (David 2026-11-30, harness 129). Naruto #1/#2 share one 40-card main deck and
-- differ in the sideboard (starter exclusives); same for Sasuke. They sit under the Naruto / Sasuke deck entries, which
-- keep collecting every sale (titles almost never say #1 or #2), so they get no match words of their own.
update products set confirmed = true, note = '2 versions (#1 and #2): same main deck, different sideboard (David 2026-11-30)'
 where id in ('1-starter-naruto', '1-starter-sasuke');

insert into products (id, set_id, name, kind, confirmed, note, slug, released, sort, parent_id, art)
select v.id, '1', v.name, 'starter', true, v.note, v.slug, p.released, p.sort, v.parent, v.art
  from (values
    ('1-starter-naruto-1', 'The Path to Hokage starter deck: Naruto #1', 'the-path-to-hokage-starter-deck-naruto-1', '1-starter-naruto', 'Naruto #1', 'Exclusives: J-012, N-016, M-028'),
    ('1-starter-naruto-2', 'The Path to Hokage starter deck: Naruto #2', 'the-path-to-hokage-starter-deck-naruto-2', '1-starter-naruto', 'Naruto #2', 'Exclusives: J-008, J-023, M-004'),
    ('1-starter-sasuke-1', 'The Path to Hokage starter deck: Sasuke #1', 'the-path-to-hokage-starter-deck-sasuke-1', '1-starter-sasuke', 'Sasuke #1', 'Exclusives: J-025, J-029, M-040'),
    ('1-starter-sasuke-2', 'The Path to Hokage starter deck: Sasuke #2', 'the-path-to-hokage-starter-deck-sasuke-2', '1-starter-sasuke', 'Sasuke #2', 'Exclusives: J-011, J-031, N-042')
  ) v(id, name, slug, parent, art, note)
  join products p on p.id = v.parent
on conflict (id) do nothing;
