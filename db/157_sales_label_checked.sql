-- 157: when a slab sale's photo label was read for foil and edition (pipeline/slab_label_version.py, David Dec 22 2026).
alter table public.sales add column if not exists label_checked_at timestamptz;
