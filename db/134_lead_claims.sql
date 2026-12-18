-- Direct-to-vendor leads (David OK 2026-12-18).
-- David passes a lead to his trusted vendors; the first vendor to Claim the lot page gets the seller's
-- contact and reaches out directly. No time limit on a claim. A vendor who passes releases it to the others.

alter table public.lot_shares
  add column if not exists claimed_at timestamptz,
  add column if not exists outcome text check (outcome in ('contacted','bought','passed')),
  add column if not exists outcome_at timestamptz;

-- Seller info vendors need to reach out directly, asked on the sell form.
alter table public.sell_leads
  add column if not exists contact_pref text,      -- Email | Text | Instagram
  add column if not exists instagram text,
  add column if not exists asking text,            -- seller's asking price, or blank = buyer makes the first offer
  add column if not exists whole_lot text,         -- Whole lot only | Open to splitting
  add column if not exists direct_ok boolean not null default false; -- seller agreed a trusted buyer can contact them directly

-- One live claim per lead. Locks the lead's links so two vendors can't claim at once.
-- Returns 'ok', 'taken' (another vendor holds it), 'mine' (already claimed by this link), 'no_ok' (seller hasn't agreed), 'gone'.
create or replace function public.lot_claim(p_token text) returns text
language plpgsql security definer set search_path = public as $$
declare r lot_shares; v_ok boolean;
begin
  select * into r from lot_shares where token = p_token;
  if not found or r.revoked_at is not null then return 'gone'; end if;
  perform 1 from lot_shares where hub_lead_id = r.hub_lead_id for update;
  select * into r from lot_shares where id = r.id;
  if r.claimed_at is not null and coalesce(r.outcome,'') <> 'passed' then return 'mine'; end if;
  if r.outcome = 'passed' then return 'gone'; end if;
  if r.sell_lead_id is not null then
    select direct_ok into v_ok from sell_leads where id = r.sell_lead_id;
    if not coalesce(v_ok,false) then return 'no_ok'; end if;
  end if;
  if exists (select 1 from lot_shares where hub_lead_id = r.hub_lead_id and id <> r.id and revoked_at is null
             and claimed_at is not null and coalesce(outcome,'') <> 'passed') then return 'taken'; end if;
  update lot_shares set claimed_at = now(), response = 'claim', responded_at = now(),
         response_count = coalesce(response_count,0) + 1 where id = r.id;
  return 'ok';
end $$;
revoke all on function public.lot_claim(text) from public, anon, authenticated;

-- Sell form: new fields. direct_ok is true for every lead sent with the new wording (p.direct = true).
create or replace function public.submit_sell_lead(p jsonb)
 returns bigint language plpgsql security definer set search_path to 'public' as $function$
declare v_id bigint; v_email text := lower(trim(p->>'email')); v_photos text[]; v_sell text[];
  v_country text := nullif(left(trim(coalesce(p->>'country','')),60),'');
  v_state text := nullif(upper(left(trim(coalesce(p->>'state','')),40)),'');
  v_postal text := nullif(left(trim(coalesce(p->>'postal','')),20),'');
  v_city text := nullif(left(trim(coalesce(p->>'city','')),80),'');
  v_handoff text := left(p->>'handoff',60); v_town text;
  v_pref text := nullif(p->>'contact_pref','');
  v_ig text := nullif(regexp_replace(left(trim(coalesce(p->>'instagram','')),60),'^@+',''),'');
begin
  if coalesce(trim(p->>'name'),'')='' or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Please add your name and a valid email.';
  end if;
  if (select count(*) from sell_leads where lower(email)=v_email and created_at > now()-interval '1 day') >= 3 then
    raise exception 'We already have your submission. We''ll be in touch soon.';
  end if;
  if v_pref is not null and v_pref not in ('Email','Text','Instagram') then v_pref := null; end if;
  select coalesce(array_agg(x),'{}') into v_photos from (
    select x from jsonb_array_elements_text(coalesce(p->'photos','[]'::jsonb)) x
    where x like 'https://cfzpayanhvvqtkuqfgof.supabase.co/storage/v1/object/public/sell-photos/%' limit 20) s;
  select coalesce(array_agg(x),'{}') into v_sell from (
    select x from jsonb_array_elements_text(coalesce(p->'selling','[]'::jsonb)) x
    where x in ('Singles','Graded slabs','Sealed')) s;
  if v_country is not null and not (v_country = 'United States' and v_state in ('NJ','NY','PA')) then
    v_handoff := 'Ship';
  end if;
  v_town := coalesce(nullif(p->>'town',''), case when v_country = 'United States'
              then concat_ws(' ', v_state, v_postal)
              else concat_ws(', ', v_city, v_country) end);
  insert into sell_leads(name,email,phone,town,country,state,postal,city,card_count,has_foils,about,handoff,
                         selling,language,value_range,photos,user_id,page,
                         contact_pref,instagram,asking,whole_lot,direct_ok)
  values (left(trim(p->>'name'),120), left(v_email,200), left(p->>'phone',40), left(v_town,80),
          v_country, v_state, v_postal, v_city,
          left(p->>'card_count',40), left(p->>'has_foils',20), left(p->>'about',4000), v_handoff,
          v_sell, left(p->>'language',30), left(p->>'value_range',30),
          v_photos, auth.uid(), left(p->>'page',200),
          v_pref, v_ig, nullif(left(trim(coalesce(p->>'asking','')),60),''),
          case when p->>'whole_lot' in ('Whole lot only','Open to splitting') then p->>'whole_lot' end,
          coalesce(p->>'direct','') = 'true')
  returning id into v_id;
  return v_id;
end $function$;

-- Hand-added Hub leads (no sell_leads row): the Hub snapshots the seller contact here when passing to vendors.
alter table public.lot_shares add column if not exists seller_contact jsonb;

-- Allow the new response kinds (applied 2026-12-18 as 136_lot_shares_response_kinds).
alter table public.lot_shares drop constraint if exists lot_shares_response_check;
alter table public.lot_shares add constraint lot_shares_response_check
  check (response is null or response in ('offer','pass','more_photos','claim','contacted','bought','passed'));
