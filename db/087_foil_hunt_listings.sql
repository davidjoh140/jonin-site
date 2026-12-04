-- 2026-12-04: Foil scan hunt, step 2 (approved by David: "go after all active then the rest").
-- Active eBay listings already saved in `listings` (matched card + foil, with a photo) now feed the same
-- cutting queue as sold photos. A listing row uses sale_id = -listings.id (negative, so it can't clash with a
-- sale), and carries its own src/url/price so the Hub doesn't need a sales row. Pick order per card+foil:
-- approved sale, then sale awaiting price check, then active listing; highest price first within each.
-- daily_cap raised to 1000 (PLACEHOLDER).

alter table sale_scan_queue drop constraint if exists sale_scan_queue_sale_id_fkey;
alter table sale_scan_queue add column if not exists src text not null default 'sale';
alter table sale_scan_queue add column if not exists src_url text;
alter table sale_scan_queue add column if not exists src_price numeric;
alter table sale_scan_queue add column if not exists listing_id bigint;
update scan_hunt_settings set daily_cap = 1000, updated_at = now() where id = 1;

create or replace function queue_sale_scans() returns int language plpgsql security definer set search_path=public as $$
declare n int := 0; cfg scan_hunt_settings; room int;
begin
  select * into cfg from scan_hunt_settings where id = 1;

  -- a card+foil that got a scan some other way doesn't need its waiting photos any more
  update sale_scan_queue q set status='superseded', photo_b64=null, decided_at=now()
  where q.status in ('pending','fetched','error','parked')
    and exists (select 1 from scans s where s.card_id=q.card_id and s.public and s.printing=q.printing);

  -- anything waiting that's outside the hunt gets parked (kept, not shown)
  update sale_scan_queue q set status='parked', photo_b64=null
  from cards k
  where k.id=q.card_id and q.status in ('pending','fetched','error')
    and not (k.set_id = any(cfg.sets) and q.printing = any(cfg.printings));

  -- one photo per card+foil waiting at a time
  update sale_scan_queue q set status='parked', photo_b64=null
  from (select q2.sale_id, row_number() over (partition by q2.card_id, q2.printing
          order by (q2.status='fetched') desc, coalesce(s.price, q2.src_price) desc nulls last, s.sold_at desc nulls last) rn
        from sale_scan_queue q2 left join sales s on s.id=q2.sale_id
        where q2.status in ('pending','fetched','error')) r
  where r.sale_id=q.sale_id and r.rn > 1;

  room := cfg.daily_cap - (select count(distinct (card_id, printing)) from sale_scan_queue
           where created_at >= date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York'
             and status <> 'parked');
  if room <= 0 then return 0; end if;

  insert into sale_scan_queue(sale_id, card_id, printing, edition, image_url, src, src_url, src_price, listing_id)
  select b.qid, b.card_id, b.printing, b.edition, ebay_photo_url(b.image_url), b.src, b.url, b.price, b.listing_id
  from (
    select distinct on (c.card_id, c.printing) c.*, max(c.price) over (partition by c.card_id, c.printing) top
    from (
      select s.id qid, s.card_id, s.printing, coalesce(s.edition,'') edition, s.image_url, 'sale'::text src, s.url,
             s.price, null::bigint listing_id, case when s.status='approved' then 0 else 1 end rank_src, s.sold_at ts
      from sales s
      where (s.status='approved' or (cfg.include_pending_sales and s.status='pending')) and coalesce(s.image_url,'')<>''
      union all
      select -l.id, l.card_id, l.printing, coalesce(l.edition,''), l.image_url, 'listing', l.url,
             l.price, l.id, 2, l.seen_at
      from listings l
      where l.state='active' and coalesce(l.image_url,'')<>'' and l.card_id is not null
    ) c join cards k on k.id=c.card_id
    where k.set_id = any(cfg.sets) and c.printing = any(cfg.printings)
      and not exists (select 1 from scans x where x.card_id=c.card_id and x.public and x.printing=c.printing)
      and not exists (select 1 from scan_uploads u where u.card_id=c.card_id and u.printing=c.printing)
      and not exists (select 1 from sale_scan_queue q where q.card_id=c.card_id and q.printing=c.printing
                        and q.status in ('pending','fetched','error'))
      and not exists (select 1 from sale_scan_queue q where q.sale_id=c.qid and q.status <> 'parked')
    order by c.card_id, c.printing, c.rank_src, c.price desc nulls last, c.ts desc nulls last
  ) b
  order by b.top desc nulls last
  limit room
  on conflict (sale_id) do update set status='pending', tries=0, error=null, created_at=now()
    where sale_scan_queue.status='parked';
  get diagnostics n = row_count;
  return n;
end $$;
