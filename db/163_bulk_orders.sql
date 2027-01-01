-- Bulk mail-in buying (David, Dec 31 2026): jonin.cards/sell/bulk + Hub "Bulk orders".
-- Sellers enter counts by type, see a live total and send the order. David approves, sends a label, counts, pays.
-- Rates and rules live in bulk_config (one row), edited in the Hub; the page reads the public ones live.
-- Everything is locked down: no public table access. The page uses two functions only.

create table if not exists public.bulk_config (
  id int primary key default 1 check (id = 1),
  -- $ per card. nc = ninja common/uncommon, nr = ninja gold/rainbow name, kd/kf = Naruto, Sasuke, Itachi, Kakashi diamond / other foil
  -- (minimums, NM or LP), nf = every other ninja foil (NM or LP), wf = worn ninja foil (MP or HP),
  -- oc = jutsu/mission/client regular, of = jutsu/mission/client foil.
  rates jsonb not null default '{"nc":0.04,"nr":0.10,"kd":3,"kf":2,"nf":0.40,"wf":0.10,"oc":0.01,"of":0.10}',
  min_ninjas int not null default 250,
  free_label_ninjas int not null default 1000,
  pull_min numeric not null default 10,      -- cards worth this much (NM) are pulled and paid separately
  -- Value for a pull (David, Jan 1 2027): 2+ sales = the lowest of the last two sales and the Jonin price; 1 sale = David sets it by hand.
  pull_pct numeric not null default 50,      -- % of that value paid, adjusted for condition (LP 60, MP 38, HP 24)
  pull_pct_other numeric not null default 30, -- same, for cards that are not Naruto, Sasuke, Itachi or Kakashi (pull_pct is for those four)
  tolerance_pct numeric not null default 5,  -- PLACEHOLDER: shortfall that needs the seller's OK
  pay_days int not null default 3,           -- PLACEHOLDER: business days to pay after arrival
  ship_to text not null default '',          -- where boxes go; private, only emailed to approved sellers
  open boolean not null default true,        -- off = page says we're not taking bulk right now
  updated_at timestamptz not null default now()
);
insert into public.bulk_config(id) values (1) on conflict do nothing;
alter table public.bulk_config enable row level security;

create table if not exists public.bulk_orders (
  id bigint generated always as identity (start with 101) primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null, email text not null,
  street text not null, street2 text, city text not null, state text not null, postal text not null,
  pay_method text not null check (pay_method in ('PayPal','Venmo','Zelle')),
  pay_to text not null,
  note text,
  counts jsonb not null,                     -- what the seller said
  rates jsonb not null,                      -- rates promised when they ordered; later rate changes don't touch it
  terms jsonb not null,                      -- pull_min, pull_pct, pull_pct_other, tolerance_pct, pay_days at order time
  est_total numeric not null,
  free_label boolean not null,
  status text not null default 'new' check (status in ('new','approved','waiting_ok','to_pay','paid','returned','declined')),
  label_url text check (label_url is null or label_url ~ '^https://'), tracking text,
  received_at date,
  counted jsonb, damaged int, pulled jsonb not null default '[]',
  final_total numeric,
  approved_at timestamptz, paid_at timestamptz,
  hub_note text
);
create index if not exists bulk_orders_status on public.bulk_orders(status, id desc);
alter table public.bulk_orders enable row level security;

-- Emails to sellers. A row here = one email; the trigger wakes the bulk-mail edge function.
create table if not exists public.bulk_mail (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.bulk_orders(id) on delete cascade,
  kind text not null check (kind in ('received','approved','label','declined','recount','paid')),
  created_at timestamptz not null default now(),
  sent_at timestamptz, error text
);
create index if not exists bulk_mail_order on public.bulk_mail(order_id);
alter table public.bulk_mail enable row level security;
revoke all on public.bulk_config, public.bulk_orders, public.bulk_mail from anon, authenticated;

create or replace function public.kick_bulk_mail()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url := 'https://cfzpayanhvvqtkuqfgof.supabase.co/functions/v1/bulk-mail',
    headers := jsonb_build_object('Content-Type','application/json','x-drain-token',(select value from app_secrets where name='drain_token')),
    body := '{}'::jsonb, timeout_milliseconds := 60000);
  return null;
end $$;
revoke all on function public.kick_bulk_mail() from public, anon, authenticated;
drop trigger if exists bulk_mail_send on public.bulk_mail;
create trigger bulk_mail_send after insert on public.bulk_mail for each statement execute function public.kick_bulk_mail();

create or replace function public.bulk_total(c jsonb, r jsonb)
returns numeric language sql immutable set search_path = public as $$
  select round(coalesce(sum(coalesce((c->>k)::numeric,0) * coalesce((r->>k)::numeric,0)),0),2)
  from unnest(array['nc','nr','kd','kf','nf','wf','oc','of']) k $$;
revoke all on function public.bulk_total(jsonb,jsonb) from public, anon, authenticated;

-- Public: what the page shows. Never includes the ship-to address.
create or replace function public.bulk_rates()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('rates',rates,'min_ninjas',min_ninjas,'free_label_ninjas',free_label_ninjas,
    'pull_min',pull_min,'pull_pct',pull_pct,'pull_pct_other',pull_pct_other,'pay_days',pay_days,'open',open) from bulk_config where id = 1 $$;
revoke all on function public.bulk_rates() from public;
grant execute on function public.bulk_rates() to anon, authenticated, service_role;

create or replace function public.submit_bulk_order(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cfg bulk_config; c jsonb := '{}'; k text; v text; n int; o int; tot numeric; v_id bigint;
  v_email text := lower(trim(coalesce(p->>'email','')));
  f text[] := array['name','street','city','state','postal','pay_to'];
begin
  select * into cfg from bulk_config where id = 1;
  if not cfg.open then raise exception 'We''re not taking bulk right now. Check back soon.'; end if;
  foreach k in array f loop
    if trim(coalesce(p->>k,'')) = '' then raise exception 'Please fill in every box.'; end if;
  end loop;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please add a valid email.'; end if;
  if p->>'state' !~ '^[A-Z]{2}$' or p->>'postal' !~ '^\d{5}(-\d{4})?$' then raise exception 'Please add your state and a 5-digit ZIP code.'; end if;
  if coalesce(p->>'pay_method','') not in ('PayPal','Venmo','Zelle') then raise exception 'Please pick how you want to be paid.'; end if;
  foreach k in array array['nc','nr','kd','kf','nf','wf','oc','of'] loop
    v := coalesce(p->'counts'->>k,'0');
    if v !~ '^\d{1,6}$' or v::int > 100000 then raise exception 'Please check your card counts.'; end if;
    c := c || jsonb_build_object(k, v::int);
  end loop;
  n := (c->>'nc')::int + (c->>'nr')::int + (c->>'kd')::int + (c->>'kf')::int + (c->>'nf')::int + (c->>'wf')::int;
  o := (c->>'oc')::int + (c->>'of')::int;
  if n < cfg.min_ninjas then raise exception 'We need at least % ninjas.', cfg.min_ninjas; end if;
  if o > n then raise exception 'Jutsus, missions and clients can''t outnumber your ninjas.'; end if;
  if (select count(*) from bulk_orders where email = v_email and created_at > now() - interval '1 day') >= 3 then
    raise exception 'We already have your order. We''ll be in touch soon.';
  end if;
  -- Stops a script from using the form to spam strangers' inboxes. PLACEHOLDER: 60 a day.
  if (select count(*) from bulk_orders where created_at > now() - interval '1 day') >= 60 then
    raise exception 'We''re swamped today. Please email buy@jonin.cards.';
  end if;
  tot := bulk_total(c, cfg.rates);
  insert into bulk_orders(name,email,street,street2,city,state,postal,pay_method,pay_to,note,counts,rates,terms,est_total,free_label)
  values (left(trim(p->>'name'),120), left(v_email,200), left(trim(p->>'street'),160), nullif(left(trim(coalesce(p->>'street2','')),80),''),
    left(trim(p->>'city'),80), p->>'state', p->>'postal', p->>'pay_method', left(trim(p->>'pay_to'),160),
    nullif(left(trim(coalesce(p->>'note','')),2000),''), c, cfg.rates,
    jsonb_build_object('pull_min',cfg.pull_min,'pull_pct',cfg.pull_pct,'pull_pct_other',cfg.pull_pct_other,'tolerance_pct',cfg.tolerance_pct,'pay_days',cfg.pay_days),
    tot, n >= cfg.free_label_ninjas)
  returning id into v_id;
  insert into bulk_mail(order_id,kind) values (v_id,'received');
  insert into email_outbox(subject,body_text) values (
    format('New bulk order B%s: %s ninjas, $%s', v_id, n, to_char(tot,'FM999999990.00')),
    format(E'Bulk order B%s\n%s, %s %s\n%s ninjas (%s regular, %s gold/rainbow, %s key diamond, %s key foil, %s other foil, %s worn foil)\n%s jutsus/missions/clients (%s foil)\nEstimate: $%s\nShipping: %s\n\nApprove it in Jonin Hub: https://claude.ai/artifact/Ay7MPQfKNGMbU7xRVB6ucg#bulk',
      v_id, left(trim(p->>'name'),120), left(trim(p->>'city'),80), p->>'state', n, c->>'nc', c->>'nr', c->>'kd', c->>'kf', c->>'nf', c->>'wf', o, c->>'of',
      to_char(tot,'FM999999990.00'), case when n >= cfg.free_label_ninjas then 'we send a label' else 'seller pays' end));
  return jsonb_build_object('order','B'||v_id,'total',tot,'free_label',n >= cfg.free_label_ninjas);
end $$;
revoke all on function public.submit_bulk_order(jsonb) from public;
grant execute on function public.submit_bulk_order(jsonb) to anon, authenticated, service_role;
