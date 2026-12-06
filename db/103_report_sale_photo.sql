-- Applied to Supabase on 2026-12-06 (migration report_sale_photo). Kept here as the record.
-- Photo scan on jonin.cards/report-sale/ (David, 2026-12-06).
--   * The member can add a photo of the slab (optional). The page reads the label in the browser (Tesseract.js,
--     free, no Claude/API and NO PSA cert lookups) and fills in card, grader, grade, cert, edition, printing.
--     If the label can't be read it compares the card art with Jonin's scans (public/art-sigs.json) and offers picks.
--   * The photo is saved with the report (public bucket, random file name in the member's own folder). David sees it
--     in Jonin Hub -> Review -> Private sales. Once a report becomes a sale, the photo is that sale's image_url, so it
--     can show publicly like any sold-slab photo (e.g. the most-valuable lists).
--   * scan = what the label read found (text + the fields it filled), so the Hub can flag fields the member changed.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sale-report-photos', 'sale-report-photos', true, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "sale report photos: own upload" on storage.objects;
create policy "sale report photos: own upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'sale-report-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "sale report photos: admin delete" on storage.objects;
create policy "sale report photos: admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'sale-report-photos' and (select public.is_admin()));

alter table public.private_sale_reports add column if not exists photo_url text;
alter table public.private_sale_reports add column if not exists scan jsonb;

create or replace function public.private_report_to_sale(p_id bigint) returns bigint
language plpgsql security definer set search_path = public as $$
declare r private_sale_reports; v_sale bigint;
begin
  select * into r from private_sale_reports where id = p_id for update;
  if r.id is null then raise exception 'No report %', p_id; end if;
  if r.sale_id is not null then return r.sale_id; end if;
  insert into sales (card_id, title, price, sold_at, source, sale_type, price_basis, printing, edition, grader, grade, cert,
                     status, reviewed_at, review_note, match_reason, confidence, external_id, condition, image_url)
  values (r.card_id, case when r.paid_by = 'Trade' then 'Private sale (trade)' else 'Private sale' end,
          r.price, r.sold_on::timestamptz + interval '12 hours', 'Private', 'Private', 'sold',
          r.printing, r.edition, r.grader, r.grade, nullif(r.cert,''),
          'approved', now(),
          concat_ws(' · ', 'Reported on jonin.cards', case when r.verified then 'verified seller' end, 'paid: ' || r.paid_by,
                    case when r.buyer_handle is not null then 'buyer: ' || r.buyer_handle end, r.note),
          'private sale report', 1, 'report:' || r.id, '', r.photo_url)
  returning id into v_sale;
  update private_sale_reports set sale_id = v_sale, status = 'approved', reviewed_at = coalesce(reviewed_at, now()) where id = p_id;
  perform public.refresh_price_ranges();
  return v_sale;
end $$;
revoke execute on function public.private_report_to_sale(bigint) from public, anon, authenticated;

create or replace function public.submit_private_sale(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_card cards; v_ver boolean; v_id bigint;
  v_grader text := left(trim(coalesce(p->>'grader','')), 20);
  v_grade  text := left(trim(coalesce(p->>'grade','')), 10);
  v_price  numeric; v_date date; v_paid text := p->>'paid_by';
  v_buyer  text := nullif(left(regexp_replace(trim(coalesce(p->>'buyer','')), '^@', ''), 80), '');
  v_print  text := left(coalesce(p->>'printing',''), 60);
  v_ed     text := left(coalesce(p->>'edition',''), 30);
  v_photo  text := nullif(trim(coalesce(p->>'photo','')), '');
  v_scan   jsonb := case when jsonb_typeof(p->'scan') = 'object' then p->'scan' end;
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
  -- only a photo this member uploaded to their own folder in the report bucket
  if v_photo is not null and v_photo !~ ('^https://cfzpayanhvvqtkuqfgof\.supabase\.co/storage/v1/object/public/sale-report-photos/'
                                         || v_uid::text || '/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$') then
    v_photo := null;
  end if;
  if v_scan is not null and length(v_scan::text) > 4000 then v_scan := v_scan - 'text'; end if;
  v_ver := exists (select 1 from private_sale_sellers where user_id = v_uid and active);
  if not v_ver and v_buyer is null then raise exception 'Add the buyer''s handle (Instagram or Jonin username).'; end if;
  insert into private_sale_reports (user_id, card_id, printing, edition, grader, grade, cert, price, sold_on, paid_by,
                                    buyer_handle, note, verified, photo_url, scan)
  values (v_uid, v_card.id, v_print, v_ed, v_grader, v_grade, nullif(regexp_replace(coalesce(p->>'cert',''), '\D', '', 'g'), ''),
          v_price, v_date, v_paid, v_buyer, nullif(left(trim(coalesce(p->>'note','')), 500), ''), v_ver, v_photo, v_scan)
  returning id into v_id;
  if v_ver then perform public.private_report_to_sale(v_id); end if;
  return jsonb_build_object('id', v_id, 'counted', v_ver);
end $$;
revoke execute on function public.submit_private_sale(jsonb) from public, anon;
grant execute on function public.submit_private_sale(jsonb) to authenticated;
