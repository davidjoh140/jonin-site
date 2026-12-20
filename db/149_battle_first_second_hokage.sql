-- First and Second Hokage join the character list (David, Dec 20 2026), so they join the daily battle too.
insert into public.battle_characters(slug, label) values
  ('first-hokage', 'First Hokage'),
  ('second-hokage', 'Second Hokage')
on conflict (slug) do update set label = excluded.label;
