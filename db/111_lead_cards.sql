-- Card list per seller lead (David OK 2026-12-07). Claude reads the seller's photos in chat and writes the rows;
-- David checks/edits them in Jonin Hub (lead dialog). Shown on every vendor lot page for that lead, with a link
-- to the jonin.cards card page and Jonin's price range for that printing/edition/grade. unconfirmed = shown with "?".
create table if not exists public.lead_cards (
  id           bigserial primary key,
  hub_lead_id  text not null,
  card_id      text references public.cards(id) on delete set null,
  label        text not null,            -- what vendors read, e.g. "Sasuke Uchiha N-670"
  printing     text,                     -- price_ranges vocabulary: Normal, Diamond, Wavy, Super Rare...
  edition      text,                     -- 1st Edition | Unlimited
  grader       text not null default 'Raw',
  grade        text not null default '',
  qty          int not null default 1,
  unconfirmed  boolean not null default false,
  note         text,
  sort         int not null default 0,
  created_at   timestamptz not null default now()
);
create index if not exists lead_cards_lead on public.lead_cards(hub_lead_id);
alter table public.lead_cards enable row level security;
revoke all on public.lead_cards from anon, authenticated;
