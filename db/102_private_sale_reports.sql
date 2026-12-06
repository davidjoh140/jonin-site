-- Applied to Supabase on 2026-12-06 (migration private_sale_reports). Kept here as the record.
-- Private slab sale reports (David, 2026-12-06).
-- Signed-in members report a private sale of any Naruto slab at jonin.cards/report-sale/.
--   * Verified sellers (private_sale_sellers, a list David keeps by hand in Jonin Hub): the sale goes straight into
--     card price data (a 'Private' row in sales, status 'approved').
--   * Everyone else: the buyer's handle is required and the report waits in Jonin Hub -> Review -> Private sales
--     until David approves it (then the same 'Private' sales row is made) or rejects it.
-- How they paid is Cash / Online / Trade (for a trade, the price is the agreed trade value).
-- No daily limit and no cert check (David). Buyer handles stay private (Hub only).

create table if not exists public.private_sale_sellers (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  note       text,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.private_sale_sellers enable row level security;
-- no policies: only Jonin Hub (SQL) and the functions below read it

create table if not exists public.private_sale_reports (
  id           bigserial primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  card_id      text not null references public.cards(id),
  printing     text not null default '',
  edition      text not null default '',
  grader       text not null,
  grade        text not null,
  cert         text,
  price        numeric not null check (price > 0),
  sold_on      date not null,
  paid_by      text not null check (paid_by in ('Cash','Online','Trade')),
  buyer_handle text,
  note         text,
  verified     boolean not null default false,   -- sent by a verified seller (counted right away)
  status       text not null default 'pending' check (status in ('pending','approved','rejected')),
  sale_id      bigint references public.sales(id) on delete set null,
  review_note  text,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists private_sale_reports_status on public.private_sale_reports(status, created_at desc);
create index if not exists private_sale_reports_user on public.private_sale_reports(user_id, created_at desc);
alter table public.private_sale_reports enable row level security;
drop policy if exists "own reports" on public.private_sale_reports;
create policy "own reports" on public.private_sale_reports for select to authenticated using (user_id = auth.uid());

-- turn a report into an approved sale (used for verified sellers and for David's approvals)
create or replace function public.private_report_to_sale(p_id bigint) returns bigint
language plpgsql security definer set search_path = public as $$
declare r private_sale_reports; v_sale bigint;
begin
  select * into r from private_sale_reports where id = p_id for update;
  if r.id is null then raise exception 'No report %', p_id; end if;
  if r.sale_id is not null then return r.sale_id; end if;
  insert into sales (card_id, title, price, sold_at, source, sale_type, price_basis, printing, edition, grader, grade, cert,
                     status, reviewed_at, review_note, match_reason, confidence, external_id, condition)
  values (r.card_id, case when r.paid_by = 'Trade' then 'Private sale (trade)' else 'Private sale' end,
          r.price, r.sold_on::timestamptz + interval '12 hours', 'Private', 'Private', 'sold',
          r.printing, r.edition, r.grader, r.grade, nullif(r.cert,''),
          'approved', now(),
          concat_ws(' · ', 'Reported on jonin.cards', case when r.verified then 'verified seller' end, 'paid: ' || r.paid_by,
                    case when r.buyer_handle is not null then 'buyer: ' || r.buyer_handle end, r.note),
          'private sale report', 1, 'report:' || r.id, '')
  returning id into v_sale;
  update private_sale_reports set sale_id = v_sale, status = 'approved', reviewed_at = coalesce(reviewed_at, now()) where id = p_id;
  perform public.refresh_price_ranges();
  return v_sale;
end $$;
revoke execute on function public.private_report_to_sale(bigint) from public, anon, authenticated;

-- the form calls this (signed in)
create or replace function public.submit_private_sale(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_card cards; v_ver boolean; v_id bigint;
  v_grader text := left(trim(coalesce(p->>'grader','')), 20);
  v_grade  text := left(trim(coalesce(p->>'grade','')), 10);
  v_price  numeric; v_date date; v_paid text := p->>'paid_by';
  v_buyer  text := nullif(left(regexp_replace(trim(coalesce(p->>'buyer','')), '^@', ''), 80), '');
  v_print  text := left(coalesce(p->>'printing',''), 60);
  v_ed     text := left(coalesce(p->>'edition',''), 30);
begin
  if v_uid is null then raise exception 'Please sign in to report a sale.'; end if;
  select * into v_card from cards where id = p->>'card_id';
  if v_card.id is null then raise exception 'Pick the card from the list.'; end if;
  if v_grader not in ('PSA','BGS','CGC','SGC','TAG','Other') then raise exception 'Pick the grading company.'; end if;
  if v_grade = '' then raise exception 'Add the grade.'; end if;
  begin v_price := round((p->>'price')::numeric, 2); exception when others then v_price := null; end;
  if v_price is null or v_price <= 0 or v_price > 10000000 then raise exception 'Add the sale price in US dollars.'; end if;
  begin v_date := (p->>'sold_on')::date; exception when others then v_date := null; end;
  if v_date is null or v_date > current_date + 1 or v_date < date '2006-01-01' then raise exception 'Add the date it sold.'; end if;
  if v_paid is null or v_paid not in ('Cash','Online','Trade') then raise exception 'Pick how they paid.'; end if;
  if v_print <> '' and not (v_print = any(coalesce(v_card.printings, '{}'))) then v_print := ''; end if;
  if v_ed <> '' and not (v_ed = any(coalesce(v_card.editions, '{}'))) then v_ed := ''; end if;
  v_ver := exists (select 1 from private_sale_sellers where user_id = v_uid and active);
  if not v_ver and v_buyer is null then raise exception 'Add the buyer''s handle (Instagram or Jonin username).'; end if;
  insert into private_sale_reports (user_id, card_id, printing, edition, grader, grade, cert, price, sold_on, paid_by,
                                    buyer_handle, note, verified)
  values (v_uid, v_card.id, v_print, v_ed, v_grader, v_grade, nullif(regexp_replace(coalesce(p->>'cert',''), '\D', '', 'g'), ''),
          v_price, v_date, v_paid, v_buyer, nullif(left(trim(coalesce(p->>'note','')), 500), ''), v_ver)
  returning id into v_id;
  if v_ver then perform public.private_report_to_sale(v_id); end if;
  return jsonb_build_object('id', v_id, 'counted', v_ver);
end $$;
revoke execute on function public.submit_private_sale(jsonb) from public, anon;
grant execute on function public.submit_private_sale(jsonb) to authenticated;

-- lets the form tell a verified seller their sales count right away
create or replace function public.am_private_seller() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from private_sale_sellers where user_id = auth.uid() and active) $$;
revoke execute on function public.am_private_seller() from public, anon;
grant execute on function public.am_private_seller() to authenticated;
