-- A promo with one foil kind (PS001, PS003, PS004, PR007R, PR008): a title that just says "foil" means that one. The
-- database already did that for sales waiting for review, but also when the title names a foil the card isn't listed in
-- ("Wavy" on a card with only Diamond). That now stays "?" for review. Twin of prices.parse_printing.
-- David, Dec 22 2026. Applied live Dec 22 2026.
do $do$
declare d text := pg_get_functiondef('public.settle_sale_version()'::regprocedure); n text;
begin
  n := replace(d, $a$elsif array_length(foils,1) = 1 then new.printing := foils[1];$a$,
    $b$elsif array_length(foils,1) = 1 and not ('Promo' = any(prs) and not 'Normal' = any(prs) and t ~ '(diamond|wavy|prism|spiral|\mflat\M)')
        then new.printing := foils[1];$b$);
  if n = d then raise exception 'settle_sale_version: one-foil line not found'; end if;
  execute n;
end $do$;
