-- 2026-12-04: Foil scan hunt, step 1 (sold-listing photos). Approved by David ("lets start").
-- The sold-photo cutting queue (Hub > Scans > From sold listings) comes back on, but only for the foil
-- printings David picked: Diamond/Wavy (sets 1-8, 10) and Prism/Spiral (set 9). Flat foil (set 11+) later.
-- One photo per printing at a time (the sale with the highest price), most valuable printings first,
-- at most daily_cap new printings per day (New York day). Everything else waiting is parked, not deleted.
-- David (Dec 4): one image per card per foil type -- edition doesn't matter. Photos from sales still waiting on
-- his price check are used too (cutting doesn't approve the price). daily_cap raised to 100 (PLACEHOLDER).

create table if not exists scan_hunt_settings (
  id int primary key default 1 check (id = 1),
  sets text[] not null,
  printings text[] not null,
  daily_cap int not null,
  include_pending_sales boolean not null default true,
  updated_at timestamptz default now()
);
alter table scan_hunt_settings enable row level security;  -- service role / connector only
insert into scan_hunt_settings (id, sets, printings, daily_cap)
values (1, array['1','2','3','4','5','6','7','8','9','10'],
        array['Diamond foil','Wavy foil','Prism foil','Spiral foil'], 100)
on conflict (id) do nothing;

alter table sale_scan_queue drop constraint if exists sale_scan_queue_status_check;
alter table sale_scan_queue add constraint sale_scan_queue_status_check
  check (status in ('pending','fetched','used','skipped','superseded','error','parked'));

create or replace function queue_sale_scans() returns int language plpgsql security definer set search_path=public as $$
declare n int := 0; cfg scan_hunt_settings; room int;
begin
  select * into cfg from scan_hunt_settings where id = 1;

  -- a printing that got a scan some other way doesn't need its waiting photos any more
  update sale_scan_queue q set status='superseded', photo_b64=null, decided_at=now()
  where q.status in ('pending','fetched','error','parked')
    and exists (select 1 from scans s where s.card_id=q.card_id and s.public and s.printing=q.printing);

  -- anything waiting that's outside the hunt gets parked (kept, not shown)
  update sale_scan_queue q set status='parked', photo_b64=null
  from cards k
  where k.id=q.card_id and q.status in ('pending','fetched','error')
    and not (k.set_id = any(cfg.sets) and q.printing = any(cfg.printings));

  -- only one photo per printing waiting at a time: keep the highest-priced sale, park the rest
  update sale_scan_queue q set status='parked', photo_b64=null
  from (select q2.sale_id, row_number() over (partition by q2.card_id, q2.printing
          order by (q2.status='fetched') desc, s.price desc nulls last, s.sold_at desc nulls last) rn
        from sale_scan_queue q2 join sales s on s.id=q2.sale_id
        where q2.status in ('pending','fetched','error')) r
  where r.sale_id=q.sale_id and r.rn > 1;

  -- room left today
  room := cfg.daily_cap - (select count(distinct (card_id, printing)) from sale_scan_queue
           where created_at >= date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York'
             and status <> 'parked');
  if room <= 0 then return 0; end if;

  -- new printings: best sale photo each, most valuable printings first
  insert into sale_scan_queue(sale_id, card_id, printing, edition, image_url)
  select b.id, b.card_id, b.printing, b.edition, ebay_photo_url(b.image_url)
  from (
    select distinct on (s.card_id, s.printing) s.id, s.card_id, s.printing, coalesce(s.edition,'') edition, s.image_url,
           max(s.price) over (partition by s.card_id, s.printing) top
    from sales s join cards k on k.id=s.card_id
    where (s.status='approved' or (cfg.include_pending_sales and s.status='pending')) and coalesce(s.image_url,'')<>''
      and k.set_id = any(cfg.sets) and s.printing = any(cfg.printings)
      and not exists (select 1 from scans x where x.card_id=s.card_id and x.public and x.printing=s.printing)
      and not exists (select 1 from scan_uploads u where u.card_id=s.card_id and u.printing=s.printing)
      and not exists (select 1 from sale_scan_queue q where q.card_id=s.card_id and q.printing=s.printing
                        and q.status in ('pending','fetched','error'))
      and not exists (select 1 from sale_scan_queue q where q.sale_id=s.id and q.status <> 'parked')
    order by s.card_id, s.printing, (s.status='approved') desc, s.price desc nulls last, s.sold_at desc nulls last
  ) b
  order by b.top desc nulls last
  limit room
  on conflict (sale_id) do update set status='pending', tries=0, error=null, created_at=now()
    where sale_scan_queue.status='parked';
  get diagnostics n = row_count;
  return n;
end $$;

select cron.alter_job((select jobid from cron.job where jobname='sale-photos'), active := true);
