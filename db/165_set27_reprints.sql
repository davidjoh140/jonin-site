-- 14 older cards reprinted with the S27 symbol (Hero's Ascension), each confirmed on a listing photo (Jan 1 2027).
-- RUN ONLY AFTER pipeline/match.py with reprint_pick's set 27 rule is on main: the older matcher can't choose between two
-- main sets that share a number and would stop matching the originals.
begin;
insert into cards(id,set_id,number,name,type,rarity,printings,editions,note,character,rarity_code,sort,starter_exclusive)
select '27:'||c.number,'27',c.number,c.name,c.type,v.r,'{Normal}','{Unlimited}',
       'Reprint of the '||s.name||' card with the S27 symbol by the number. Unlimited only.',c.character,v.rc,4380+row_number() over (order by c.sort),false
from (values ('5:N-213','Common','C'),('12:J-437','Common','C'),('18:N-912','Common','C'),('19:M-722','Rare','R'),('19:N-1002','Common','C'),
  ('19:N-1003','Common','C'),('20:N-1065','Common','C'),('20:N-1101','Rare','R'),('21:N-1116','Common','C'),('21:N-1148','Uncommon','U'),
  ('21:N-1150','Uncommon','U'),('22:N-1235','Common','C'),('23:N-1301','Uncommon','U'),('23:N-1302','Rare','R')) v(o,r,rc)
join cards c on c.id=v.o join sets s on s.id=c.set_id on conflict (id) do nothing;
update sets set card_count=(select count(*) from cards where set_id='27'),
  rarity_counts=(select jsonb_object_agg(rarity,n) from (select rarity,count(*) n from cards where set_id='27' group by 1) x) where id='27' and card_count=132;
insert into card_links(card_a,card_b,note) select least(c.id,'27:'||c.number),greatest(c.id,'27:'||c.number),'Reprinted in Hero''s Ascension'
  from cards c where c.id in ('5:N-213','12:J-437','18:N-912','19:M-722','19:N-1002','19:N-1003','20:N-1065','20:N-1101','21:N-1116','21:N-1148','21:N-1150','22:N-1235','23:N-1301','23:N-1302') on conflict do nothing;
insert into listing_card_fixes(external_id,card_id,printing,note) select ext,card,pr,'S27 symbol in photo, Jan 1 2027' from harness.reconcile_plan_20270101
  where k='L' and card like '27:%' on conflict (external_id) do update set card_id=excluded.card_id, printing=excluded.printing, note=excluded.note;
update listings l set card_id=p.card, printing=p.pr, edition=p.ed from harness.reconcile_plan_20270101 p where p.k='L' and p.card like '27:%' and p.id=l.id;
update harness.reconcile_plan_20270101 set applied_at=now() where k='L' and card like '27:%';
commit;
