-- Hub > Growth > Scanner: quick tries (card_snaps.status 'retry') are steps of one scan, not errors, so they're left out.
-- A try settled by art becomes 'ok' (card-identify {settled}). Applied live Dec 22 2026.
do $$ declare d text; begin
  select pg_get_functiondef('public.hub_scanner_json(integer,boolean)'::regprocedure) into d;
  if position('s.status <> ''retry''' in d) = 0 then
    execute replace(d, 'and s.user_id not in (select user_id from adm)),', 'and s.user_id not in (select user_id from adm) and s.status <> ''retry''),');
  end if;
end $$;
