-- Jonin Hub Traffic: leave out one-hit visitors nobody sent (David, Dec 26 2026).
-- The visitor count grew 39% week over week while everything else grew 11-20%: most of the growth was visitors with a
-- single page view and no source (hundreds on /report-sale/ alone), plus Baidu's crawler. They now count as bots, next to
-- the existing rule, so they show in the Hub's "bots" number instead of in visitors and views.
-- A real person who opens one page from an app that hides its source, then leaves, is dropped too.
-- Only what the Hub shows changes; no rows are deleted from site_events. PLACEHOLDER rule: tune with David.
do $mig$
declare
  def text := pg_get_functiondef('public.hub_traffic_json(integer)'::regprocedure);
  old text := 'and bool_and(ref is null) and count(*)<=2),';
  new text := 'and bool_and(ref is null) and count(*)<=2'
           || E'\n  or count(*)=1 and bool_and(kind=''view'') and bool_and(ref is null or ref ~* ''(^|\\.)baidu\\.com$'')),';
begin
  if position('baidu' in def) > 0 then return; end if;                       -- already applied
  if position(old in def) = 0 then raise exception 'hub_traffic_json changed; update this migration'; end if;
  execute replace(def, old, new);
end $mig$;
