-- Barème revu pour rester nettement moins cher que Citygo à toutes les distances du quotidien.
-- Repère : Citygo affiche 18 € pour 30 km, 25,50 € pour 32 km, 41,50 € pour 55 km (0,60 à 0,80 €/km
-- frais compris). CovoitGo : 0,50 € de prise en charge, 0,25 €/km jusqu'à 20 km, 0,20 €/km jusqu'à
-- 60 km, 0,12 €/km au-delà, 1,50 € minimum ; frais de service inchangés (0,35 € + 5 %).
update public.pricing_settings
   set price_base = 50, price_min = 150, km_short = 25, km_mid = 20, km_long = 12
 where id = 1;
alter table public.pricing_settings
  alter column price_base set default 50,
  alter column price_min  set default 150,
  alter column km_short   set default 25,
  alter column km_mid     set default 20,
  alter column km_long    set default 12;

-- Marge du conducteur autour du prix conseillé : 0,50 € + 10 % (3 € au plus), pour que même un prix
-- relevé reste sous la concurrence.
create or replace function public.price_margin(p_reco integer) returns integer
language sql immutable as $$
  select (round(least(300, 50 + p_reco * 0.10) / 50.0) * 50)::int
$$;

-- Trajets encore ouverts : prix recalculé avec le nouveau barème, en gardant l'ajustement choisi par
-- le conducteur. Les mises en relation déjà faites gardent leur prix (il est figé à la proposition).
update public.trips t
   set cost_share_cents = greatest(100, (round(public.price_for_km((st_length(t.route::geography) * t.route_factor / 1000.0)::numeric)
                                              * coalesce(t.price_ratio, 1) / 50.0) * 50)::int)
 where t.status = 'open' and t.window_end > now() and t.route is not null;
