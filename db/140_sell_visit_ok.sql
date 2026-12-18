-- Dec 18, 2026 (David): /sell gets an "Open to an in-person visit" checkbox for big collections (fly-out).
-- Stored in sell_leads.visit_ok, and also noted at the top of "about" so it shows everywhere leads are read.
alter table public.sell_leads add column if not exists visit_ok boolean not null default false;

CREATE OR REPLACE FUNCTION public.submit_sell_lead(p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id bigint; v_email text := lower(trim(p->>'email')); v_photos text[]; v_sell text[];
  v_country text := nullif(left(trim(coalesce(p->>'country','')),60),'');
  v_state text := nullif(upper(left(trim(coalesce(p->>'state','')),40)),'');
  v_postal text := nullif(left(trim(coalesce(p->>'postal','')),20),'');
  v_city text := nullif(left(trim(coalesce(p->>'city','')),80),'');
  v_handoff text := left(p->>'handoff',60); v_town text;
  v_pref text := nullif(p->>'contact_pref','');
  v_ig text := nullif(regexp_replace(left(trim(coalesce(p->>'instagram','')),60),'^@+',''),'');
  v_visit boolean := coalesce(p->>'visit_ok','') = 'true';
  v_about text := left(p->>'about',4000);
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
  if v_visit then
    v_about := 'Open to an in-person visit.' || case when coalesce(trim(v_about),'') <> '' then E'\n' || v_about else '' end;
  end if;
  v_town := coalesce(nullif(p->>'town',''), case when v_country = 'United States'
              then concat_ws(' ', v_state, v_postal)
              else concat_ws(', ', v_city, v_country) end);
  insert into sell_leads(name,email,phone,town,country,state,postal,city,card_count,has_foils,about,handoff,
                         selling,language,value_range,photos,user_id,page,
                         contact_pref,instagram,asking,whole_lot,direct_ok,visit_ok)
  values (left(trim(p->>'name'),120), left(v_email,200), left(p->>'phone',40), left(v_town,80),
          v_country, v_state, v_postal, v_city,
          left(p->>'card_count',40), left(p->>'has_foils',20), v_about, v_handoff,
          v_sell, left(p->>'language',30), left(p->>'value_range',30),
          v_photos, auth.uid(), left(p->>'page',200),
          v_pref, v_ig, nullif(left(trim(coalesce(p->>'asking','')),60),''),
          case when p->>'whole_lot' in ('Whole lot only','Open to splitting') then p->>'whole_lot' end,
          coalesce(p->>'direct','') = 'true', v_visit)
  returning id into v_id;
  return v_id;
end $function$;
