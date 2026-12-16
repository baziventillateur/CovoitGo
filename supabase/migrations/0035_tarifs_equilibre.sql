-- Barème « Équilibre » : le conducteur touche à peu près ce que paie Citygo sur les petits trajets,
-- et le passager paie 20 à 50 % de moins, parce que nos frais sont faibles (0,35 € + 5 %, payés à
-- part par le passager) quand Citygo retient 0,20 € + 25 % au conducteur.
-- 1 € de prise en charge, 0,45 €/km jusqu'à 20 km, 0,35 €/km jusqu'à 60 km, 0,20 €/km au-delà,
-- 2,50 € minimum. Épône → Argenteuil (≈ 40 km) : 18,20 € pour le passager, 17 € pour le conducteur.
update public.pricing_settings
   set price_base = 100, price_min = 250, km_short = 45, km_mid = 35, km_long = 20
 where id = 1;
alter table public.pricing_settings
  alter column price_base set default 100,
  alter column price_min  set default 250,
  alter column km_short   set default 45,
  alter column km_mid     set default 35,
  alter column km_long    set default 20;

-- Trajets encore ouverts : prix recalculé, en gardant l'ajustement choisi par le conducteur.
update public.trips t
   set cost_share_cents = greatest(100, (round(public.price_for_km((st_length(t.route::geography) * t.route_factor / 1000.0)::numeric)
                                              * coalesce(t.price_ratio, 1) / 50.0) * 50)::int)
 where t.status = 'open' and t.window_end > now() and t.route is not null;
