-- Comp a lot rules (David OK 2026-12-18). A card is itemized ("main") when it is a card on one of the jonin.cards
-- character pages, a Super Rare / Promo / Alt Art /20, or a diamond, wavy or rare foil (prism, spiral, black & gold, platinum).
-- comp_char_names mirrors the character pages: the homepage QUICK list (public/index.html) + settings.CHARACTER_EXTRA_NAMES,
-- matched the way pipeline/build_pages.py char_cards() does. Keep in step if character pages are added.
create table if not exists public.comp_char_names (slug text not null, name text not null, exact boolean not null default false, primary key (slug, name));
alter table public.comp_char_names enable row level security;
insert into public.comp_char_names (slug, name, exact) values
 ('naruto','Naruto Uzumaki',false),
 ('sasuke','Sasuke Uchiha',false),
 ('kakashi','Kakashi Hatake',false),
 ('itachi','Itachi Uchiha',false),
 ('gaara','Gaara of the Desert',false),
 ('sakura','Sakura Haruno',false),
 ('hinata','Hinata Hyuga',false),
 ('jiraiya','Jiraiya',false),
 ('minato','Minato Namikaze',false),
 ('minato','The Fourth Hokage',false),
 ('minato','The 4th Hokage',false),
 ('madara','Madara Uchiha',false),
 ('obito','Obito Uchiha',false),
 ('obito','Tobi',false),
 ('pain','Pain',false),
 ('pain','Nagato',false),
 ('shikamaru','Shikamaru Nara',false),
 ('rock-lee','Rock Lee',false),
 ('neji','Neji Hyuga',false),
 ('orochimaru','Orochimaru',false),
 ('tsunade','Tsunade',false),
 ('deidara','Deidara',false),
 ('might-guy','Might Guy',false),
 ('killer-bee','Killer Bee',false),
 ('ino','Ino Yamanaka',false),
 ('choji','Choji Akimichi',false),
 ('temari','Temari',false),
 ('kiba','Kiba Inuzuka',false),
 ('tenten','Tenten',false),
 ('shino','Shino Aburame',false),
 ('kabuto','Kabuto Yakushi',false),
 ('kisame','Kisame Hoshigaki',false),
 ('kankuro','Kankuro',false),
 ('haku','Haku',false),
 ('zabuza','Zabuza Momochi',false),
 ('asuma','Asuma Sarutobi',false),
 ('sai','Sai',false),
 ('third-hokage','The Third Hokage',false),
 ('sasori','Sasori',false),
 ('sasori','Sasori of the Red Sand',false),
 ('hidan','Hidan',false),
 ('kakuzu','Kakuzu',false),
 ('konohamaru','Konohamaru',false),
 ('iruka','Iruka Umino',false),
 ('yamato','Yamato',false),
 ('sasuke','Susano''o (Sasuke)',true)
on conflict do nothing;
create or replace view public.page_char_cards as
  select distinct k.id card_id, n.slug
  from cards k
  cross join lateral regexp_split_to_table(k.name, '\s*&\s*') part
  join comp_char_names n on case when n.exact then trim(part) = n.name
                                  else trim(regexp_replace(part, '\s*\(.*?\)\s*', ' ', 'g')) = n.name end;

-- Comp lines: bucket 'check' = scanner wasn't sure of the name or foil (never silently bulk);
-- maybe_foil = a foil printing this card might be (high end of the offer range uses it).
alter table public.lead_comp add column if not exists maybe_foil text;
alter table public.lead_comp add column if not exists check_reason text;
