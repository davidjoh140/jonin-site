-- Dec 6, 2026: fill vague set release dates from Ace Collecting's dated set list (via AWBS Card Shop,
-- https://awbscardshop.com/game-info/every-set-dated). Their dates are approximations except Broken Promises
-- (Feb 11, 2010, from Bandai's forum). Exact dates we already had (ICv2 etc.) are kept. Set 12 stays
-- "By Feb 2009": the Feb 2009 Guardian of the Village tin already held A New Chronicle packs, so AWBS's April 2009 is too late.
update public.sets set released = 'Sep 2008 (approx.)'   where id = '10';
update public.sets set released = 'Fall 2009 (approx.)'  where id = '14';
update public.sets set released = 'Dec 2009 (approx.)'   where id = '15';
update public.sets set released = 'Feb 11, 2010'         where id = '16';
update public.sets set released = 'May 2011 (approx.)'   where id = '21';
update public.sets set released = 'Dec 2011 (approx.)'   where id = '23';
update public.sets set released = 'Feb 2012 (approx.)'   where id = '24';
update public.sets set released = 'Spring 2011 (approx.)' where id = 'TP2';
update public.sets set released = 'Spring 2012 (approx.)' where id = 'TP4';
update public.sets set released = 'Mar 2010 (approx.)'   where id = 'T1';
update public.sets set released = 'Late 2010 (Oct–Nov)'  where id = 'T2';
update public.sets set released = 'Dec 2011 (approx.)'   where id = 'T4';
update public.sets set notes = 'Includes a US-numbered subset (US001–US040). Mail-in promo packs were offered with this set.' where id = '6';
update public.sets set notes = notes || ' First set with reprint Super Rares.' where id = '9' and notes not like '%reprint Super Rares%';
