-- Lancement quartier par quartier. CovoitGo fonctionne déjà : les nouveaux s'inscrivent dans leur
-- ville (ou arrondissement), réservent leur place et entrent quand leur quartier ouvre (depuis l'admin).
-- Parrainage : chaque proche inscrit avec ton lien te fait avancer dans la file ; au seuil (3 par
-- défaut), ta première course est offerte (payée par carte, jusqu'au plafond réglé).

-- ============ Réglages ============
create table public.launch_settings (
  id                int primary key default 1 check (id = 1),
  gated             boolean not null default true,                                       -- accès par quartier
  referral_goal     int not null default 3 check (referral_goal between 1 and 20),        -- proches pour la course offerte
  referral_days     int not null default 7 check (referral_days between 0 and 60),        -- jours gagnés par proche inscrit
  reward_cap_cents  int not null default 1500 check (reward_cap_cents between 0 and 10000),
  zone_goal         int not null default 50 check (zone_goal between 5 and 5000)          -- inscrits visés pour ouvrir
);
insert into public.launch_settings (id) values (1);
alter table public.launch_settings enable row level security;
create policy launch_settings_read on public.launch_settings for select using (true);
revoke all on public.launch_settings from public, anon, authenticated;
grant select on public.launch_settings to anon, authenticated;

-- ============ Quartiers (communes ou arrondissements, code INSEE) ============
create table public.launch_zones (
  code       text primary key check (code ~ '^[0-9][0-9AB][0-9]{3}$'),
  name       text not null check (char_length(name) between 1 and 80),
  goal       int check (goal between 5 and 5000),
  opened_at  timestamptz,
  created_at timestamptz not null default now()
);
alter table public.launch_zones enable row level security;
revoke all on public.launch_zones from public, anon, authenticated;

-- ============ Membres ============
create table public.launch_members (
  user_id         uuid primary key references public.profiles (id) on delete cascade,
  role            text check (role in ('driver', 'passenger', 'both')),
  zone_code       text references public.launch_zones (code),
  joined_at       timestamptz,
  admitted_at     timestamptz,
  admitted_by     text,
  referral_code   text not null unique,
  referrer_id     uuid references public.profiles (id) on delete set null,
  reward_at       timestamptz,
  reward_used_at  timestamptz,
  reward_match_id uuid,
  created_at      timestamptz not null default now()
);
create index launch_members_zone on public.launch_members (zone_code) where joined_at is not null;
create index launch_members_referrer on public.launch_members (referrer_id);
alter table public.launch_members enable row level security;
revoke all on public.launch_members from public, anon, authenticated;

-- Code court sans caractères ambigus (ni 0/O, ni 1/I).
create function public._launch_code() returns text
language plpgsql volatile set search_path = public, extensions as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v text;
begin
  loop
    v := '';
    for i in 1..6 loop
      v := v || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from launch_members where referral_code = v);
  end loop;
  return v;
end $$;

-- Les comptes existants gardent leur accès (et reçoivent leur lien d'invitation).
insert into public.launch_members (user_id, joined_at, admitted_at, admitted_by, referral_code)
select p.id, p.created_at, now(), 'existant', public._launch_code() from public.profiles p;

-- Chaque nouveau compte a sa fiche : admis d'office si l'accès par quartier est coupé.
create function public._launch_new_profile() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  insert into launch_members (user_id, referral_code, admitted_at, admitted_by)
  select new.id, _launch_code(),
         case when s.gated then null else now() end,
         case when s.gated then null else 'ouvert' end
    from launch_settings s where s.id = 1
  on conflict (user_id) do nothing;
  return new;
end $$;
create trigger profiles_launch after insert on public.profiles
  for each row execute function public._launch_new_profile();

-- ============ File d'attente ============
-- Proches inscrits avec le lien de quelqu'un.
create function public._launch_friends(p_user uuid) returns integer
language sql stable security definer set search_path = public, extensions as $$
  select count(*)::int from launch_members where referrer_id = p_user and joined_at is not null
$$;

-- Rang dans la file de son quartier (1 = prochain à entrer) : date d'inscription, avancée de
-- N jours par proche inscrit. Vide si la personne n'attend pas.
create function public._launch_rank(p_user uuid) returns integer
language sql stable security definer set search_path = public, extensions as $$
  with me as (select zone_code from launch_members where user_id = p_user and admitted_at is null and joined_at is not null),
  waiting as (
    select m.user_id,
           m.joined_at - make_interval(days => s.referral_days * coalesce(f.n, 0)) as eff
      from launch_members m
      cross join launch_settings s
      left join (select referrer_id, count(*)::int n from launch_members where joined_at is not null group by 1) f
             on f.referrer_id = m.user_id
     where m.zone_code = (select zone_code from me) and m.admitted_at is null and m.joined_at is not null
  )
  select r::int from (select user_id, row_number() over (order by eff, user_id) r from waiting) x where user_id = p_user
$$;

create function public._launch_zone(p_code text) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object(
    'code', z.code, 'name', z.name, 'opened', z.opened_at is not null,
    'goal', coalesce(z.goal, s.zone_goal),
    'count', (select count(*) from launch_members m where m.zone_code = z.code and m.joined_at is not null),
    'waiting', (select count(*) from launch_members m where m.zone_code = z.code and m.joined_at is not null and m.admitted_at is null),
    'drivers', (select count(*) from launch_members m where m.zone_code = z.code and m.joined_at is not null and m.role in ('driver', 'both')),
    'passengers', (select count(*) from launch_members m where m.zone_code = z.code and m.joined_at is not null and m.role in ('passenger', 'both'))
  )
  from launch_zones z cross join launch_settings s where z.code = p_code and s.id = 1
$$;

-- Tout ce que l'écran d'attente (et la carte d'invitation du profil) affiche.
create function public.launch_status() returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object(
    'gated', s.gated,
    'admitted', m.admitted_at is not null or not s.gated,
    'joined', m.joined_at is not null,
    'role', m.role,
    'zone', case when m.zone_code is null then null else _launch_zone(m.zone_code) end,
    'rank', _launch_rank(m.user_id),
    'code', m.referral_code,
    'friends', _launch_friends(m.user_id),
    'goal', s.referral_goal,
    'days', s.referral_days,
    'reward_cap', s.reward_cap_cents,
    'reward', m.reward_at is not null,
    'reward_used', m.reward_used_at is not null
  )
  from launch_members m cross join launch_settings s
  where m.user_id = auth.uid() and s.id = 1
$$;

-- Vrais chiffres, lisibles sans compte (page d'arrivée). L'appli ne les montre qu'à partir de 20 inscrits.
create function public.launch_public() returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object(
    'gated', (select gated from launch_settings where id = 1),
    'goal', (select referral_goal from launch_settings where id = 1),
    'reward_cap', (select reward_cap_cents from launch_settings where id = 1),
    'joined', (select count(*) from launch_members where joined_at is not null and admitted_by is distinct from 'existant'),
    'members', (select count(*) from launch_members where joined_at is not null),
    'zones', (select count(distinct zone_code) from launch_members where zone_code is not null),
    'open_zones', coalesce((select jsonb_agg(name order by opened_at) from (select name, opened_at from launch_zones where opened_at is not null order by opened_at limit 30) z), '[]'::jsonb),
    'today', (select count(*) from launch_members
              where joined_at >= ((now() at time zone 'Europe/Paris')::date)::timestamp at time zone 'Europe/Paris'
                and admitted_by is distinct from 'existant')
  )
$$;

-- Ville choisie sur la page d'arrivée : où en est ce quartier (vrais chiffres, sans compte).
create function public.launch_zone_public(p_code text) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select case when p_code ~ '^[0-9][0-9AB][0-9]{3}$' then
    coalesce(
      (select jsonb_build_object('known', true, 'opened', (z->>'opened')::boolean, 'count', (z->>'count')::int,
                                 'goal', (z->>'goal')::int, 'gated', s.gated)
         from (select _launch_zone(p_code) as z) q cross join launch_settings s where s.id = 1 and q.z is not null),
      (select jsonb_build_object('known', false, 'opened', false, 'count', 0, 'goal', zone_goal, 'gated', gated)
         from launch_settings where id = 1))
  end
$$;

-- Inscription dans son quartier (ou changement de quartier / de rôle). Le parrain n'est retenu qu'à
-- la première inscription, et jamais soi-même.
create function public.launch_join(p_role text, p_zone_code text, p_zone_name text, p_referral text default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  m        launch_members;
  s        launch_settings;
  v_ref    uuid;
  v_n      int;
  v_name   text;
  v_open   boolean;
  v_first  boolean;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  if p_role not in ('driver', 'passenger', 'both') then raise exception 'Choisis conducteur, passager ou les deux'; end if;
  if p_zone_code is null or p_zone_code !~ '^[0-9][0-9AB][0-9]{3}$' then raise exception 'Choisis ta ville dans la liste'; end if;
  if coalesce(char_length(btrim(p_zone_name)), 0) not between 1 and 80 then raise exception 'Choisis ta ville dans la liste'; end if;
  select * into s from launch_settings where id = 1;
  -- Lien ouvert dans un navigateur intégré (Facebook, Instagram…) puis rouvert ailleurs : le code du
  -- parrain voyage aussi avec le compte, enregistré à l'inscription.
  p_referral := coalesce(nullif(btrim(p_referral), ''), auth.jwt() -> 'user_metadata' ->> 'referral');

  insert into launch_zones (code, name) values (p_zone_code, btrim(p_zone_name)) on conflict (code) do nothing;
  insert into launch_members (user_id, referral_code) values (auth.uid(), _launch_code()) on conflict (user_id) do nothing;
  select * into m from launch_members where user_id = auth.uid() for update;
  v_first := m.joined_at is null;

  if v_first and p_referral is not null and m.referrer_id is null then
    select user_id into v_ref from launch_members
     where referral_code = upper(btrim(p_referral)) and user_id <> auth.uid();
  end if;
  select opened_at is not null into v_open from launch_zones where code = p_zone_code;

  update launch_members set
    role = p_role,
    zone_code = p_zone_code,
    joined_at = coalesce(joined_at, now()),
    referrer_id = coalesce(referrer_id, v_ref),
    admitted_at = case when admitted_at is null and (v_open or not s.gated) then now() else admitted_at end,
    admitted_by = case when admitted_at is null and (v_open or not s.gated) then 'quartier_ouvert' else admitted_by end
  where user_id = auth.uid();

  -- Bienvenue dans la file (e-mail avec le rang et le lien d'invitation).
  if v_first and (select admitted_at is null from launch_members where user_id = auth.uid()) then
    insert into notifications (user_id, role, kind, title, body)
    values (auth.uid(), case when p_role = 'driver' then 'driver' else 'passenger' end, 'waitlist',
            'Ta place est réservée à ' || btrim(p_zone_name),
            'On ouvre CovoitGo quartier par quartier. Invite tes proches pour faire ouvrir le tien plus vite.');
  end if;

  -- Le parrain avance dans la file ; au seuil, sa première course est offerte.
  if v_ref is not null then
    v_n := _launch_friends(v_ref);
    select display_name into v_name from profiles where id = auth.uid();
    insert into notifications (user_id, role, kind, title, body)
    values (v_ref, 'passenger', 'referral', coalesce(v_name, 'Un proche') || ' a rejoint CovoitGo avec ton lien',
            case when v_n < s.referral_goal
                 then v_n || ' sur ' || s.referral_goal || ' pour ta course offerte. Tu gagnes aussi des places dans la file.'
                 else 'Merci ! Tu gagnes des places dans la file.' end);
    if v_n >= s.referral_goal then
      update launch_members set reward_at = now() where user_id = v_ref and reward_at is null;
      if found then
        insert into notifications (user_id, role, kind, title, body)
        values (v_ref, 'passenger', 'reward', 'Ta première course est offerte 🎁',
                v_n || ' proches inscrits avec ton lien : ta première course payée par carte est offerte, jusqu''à '
                || replace(to_char(s.reward_cap_cents / 100.0, 'FM990.00'), '.', ',') || ' €.');
      end if;
    end if;
  end if;

  return launch_status();
end $$;

-- Entrée : notification (et e-mail) « c'est ouvert », une seule fois.
create function public._launch_admitted() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_zone text;
begin
  if old.admitted_at is null and new.admitted_at is not null and new.joined_at is not null then
    select name into v_zone from launch_zones where code = new.zone_code;
    insert into notifications (user_id, role, kind, title, body)
    values (new.user_id, case when new.role = 'driver' then 'driver' else 'passenger' end, 'access',
            'C''est ouvert' || coalesce(' à ' || v_zone, '') || ' !',
            'Ton accès CovoitGo est prêt : publie ton premier trajet ou trouve quelqu''un sur ta route.');
  end if;
  return new;
end $$;
create trigger launch_members_admitted after update of admitted_at on public.launch_members
  for each row execute function public._launch_admitted();

-- Pas d'annonce ni de demande tant que son quartier n'est pas ouvert.
create function public._launch_allowed() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if auth.uid() is null then return new; end if;
  if (select gated from launch_settings where id = 1)
     and not exists (select 1 from launch_members where user_id = auth.uid() and admitted_at is not null) then
    raise exception 'CovoitGo n''est pas encore ouvert dans ton quartier : on te prévient dès que c''est le cas.';
  end if;
  return new;
end $$;
create trigger trips_launch_allowed before insert on public.trips for each row execute function public._launch_allowed();
create trigger requests_launch_allowed before insert on public.requests for each row execute function public._launch_allowed();

-- ============ Course offerte ============
-- Montant offert pour ce trajet (0 si rien) : passager, récompense gagnée et pas encore utilisée,
-- pas déjà réservée pour un autre trajet encore confirmé.
create function public.reward_for_match(p_match_id uuid, p_user uuid) returns integer
language sql stable security definer set search_path = public, extensions as $$
  select case
    when l.reward_at is null or l.reward_used_at is not null then 0
    when l.reward_match_id is not null and l.reward_match_id <> p_match_id
         and exists (select 1 from matches x where x.id = l.reward_match_id and x.status = 'accepted' and x.paid_at is null) then 0
    else least(coalesce(m.price_cents, 0), s.reward_cap_cents)
  end
  from matches m
  join launch_members l on l.user_id = m.passenger_id
  cross join launch_settings s
  where m.id = p_match_id and m.passenger_id = p_user and m.pay_method = 'card' and s.id = 1
$$;

create function public.reward_reserve(p_match_id uuid, p_user uuid) returns void
language sql security definer set search_path = public, extensions as $$
  update launch_members set reward_match_id = p_match_id where user_id = p_user and reward_used_at is null
$$;

-- Sans p_user (paiement relu par le conducteur), c'est le passager du trajet qui est retenu.
create function public.reward_use(p_match_id uuid, p_user uuid, p_cents integer) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_user uuid := coalesce(p_user, (select passenger_id from matches where id = p_match_id));
begin
  if v_user is distinct from (select passenger_id from matches where id = p_match_id) then return false; end if;
  update launch_members set reward_used_at = now(), reward_match_id = p_match_id
   where user_id = v_user and reward_at is not null and reward_used_at is null;
  if not found then return false; end if;
  update matches set offered_cents = p_cents where id = p_match_id;
  return true;
end $$;

alter table public.matches add column offered_cents integer not null default 0;

-- Trajet annulé après paiement : la course offerte est rendue ; un trajet entièrement offert n'a
-- rien à rembourser chez Stripe.
create or replace function public.match_refund_claim(p_match_id uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_pi text;
  v_p  uuid;
begin
  update matches set refunded_at = now()
   where id = p_match_id and status in ('cancelled', 'declined') and paid_at is not null
     and refunded_at is null and payment_intent_id is not null
  returning payment_intent_id, passenger_id into v_pi, v_p;
  if not found then return null; end if;
  update launch_members set reward_used_at = null, reward_match_id = null
   where user_id = v_p and reward_match_id = p_match_id and reward_used_at is not null;
  if found then
    insert into notifications (user_id, role, kind, title, body, match_id)
    values (v_p, 'passenger', 'reward', 'Ta course offerte t''est rendue',
            'Le trajet a été annulé : ta course offerte reste disponible pour le prochain.', p_match_id);
  end if;
  if v_pi = 'offert' then return null; end if;
  return v_pi;
end $$;

-- ============ E-mails : bienvenue dans la file et ouverture ============
create or replace function public._email_hook() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_url text;
begin
  if new.kind not in ('accepted', 'completed', 'waitlist', 'access') then return new; end if;
  select value into v_url from app_settings where key = 'email_function_url';
  if v_url is null then return new; end if;
  begin
    perform net.http_post(url := v_url, body := jsonb_build_object('notification_id', new.id),
                          headers := '{"Content-Type": "application/json"}'::jsonb);
  exception when others then
    null;
  end;
  return new;
end $$;

-- Pour l'e-mail (fonction serveur) : quartier, rang, lien d'invitation.
create function public.launch_for_email(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object(
    'zone', case when m.zone_code is null then null else _launch_zone(m.zone_code) end,
    'rank', _launch_rank(m.user_id), 'code', m.referral_code,
    'goal', s.referral_goal, 'reward_cap', s.reward_cap_cents
  )
  from launch_members m cross join launch_settings s where m.user_id = p_user and s.id = 1
$$;

-- ============ Admin ============
create function public.admin_launch() returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not is_admin() then raise exception 'Accès réservé'; end if;
  return jsonb_build_object(
    'settings', (select to_jsonb(s) - 'id' from launch_settings s where id = 1),
    'kpi', jsonb_build_object(
      'waiting', (select count(*) from launch_members where joined_at is not null and admitted_at is null),
      'admitted', (select count(*) from launch_members where admitted_at is not null and admitted_by is distinct from 'existant'),
      'today', (select count(*) from launch_members where joined_at >= ((now() at time zone 'Europe/Paris')::date)::timestamp at time zone 'Europe/Paris' and admitted_by is distinct from 'existant'),
      'referred', (select count(*) from launch_members where referrer_id is not null),
      'rewards', (select count(*) from launch_members where reward_at is not null),
      'rewards_used', (select count(*) from launch_members where reward_used_at is not null),
      'zones', (select count(*) from launch_zones),
      'zones_open', (select count(*) from launch_zones where opened_at is not null)
    ),
    'zones', coalesce((select jsonb_agg(_launch_zone(z.code) || jsonb_build_object('opened_at', z.opened_at)
                                         order by (z.opened_at is null) desc, (select count(*) from launch_members m where m.zone_code = z.code and m.admitted_at is null and m.joined_at is not null) desc, z.name)
                        from launch_zones z), '[]'::jsonb),
    'waiting', coalesce((select jsonb_agg(x order by x.zone_name, x.rank) from (
        select m.user_id, p.display_name as name, u.email, m.role, m.joined_at, m.zone_code as zone, z.name as zone_name,
               _launch_friends(m.user_id) as friends, _launch_rank(m.user_id) as rank
          from launch_members m
          join profiles p on p.id = m.user_id
          left join auth.users u on u.id = m.user_id
          left join launch_zones z on z.code = m.zone_code
         where m.joined_at is not null and m.admitted_at is null
         order by m.joined_at desc limit 300) x), '[]'::jsonb)
  );
end $$;

-- Ouvre un quartier : tous ceux qui attendent entrent, et les suivants entreront dès l'inscription.
-- Avec un nombre : seulement les N premiers de la file (le quartier reste fermé aux suivants).
create function public.admin_launch_open(p_zone text, p_count integer default null) returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_n integer;
begin
  if not is_admin() then raise exception 'Accès réservé'; end if;
  if p_count is not null and p_count not between 1 and 1000 then raise exception 'Nombre entre 1 et 1000'; end if;
  with chosen as (
    select m.user_id from launch_members m
     where m.zone_code = p_zone and m.admitted_at is null and m.joined_at is not null
     order by _launch_rank(m.user_id) nulls last, m.joined_at
     limit coalesce(p_count, 100000)
  )
  update launch_members l set admitted_at = now(), admitted_by = case when p_count is null then 'quartier_ouvert' else 'vague' end
    from chosen c where l.user_id = c.user_id;
  get diagnostics v_n = row_count;
  if p_count is null then update launch_zones set opened_at = coalesce(opened_at, now()) where code = p_zone; end if;
  return v_n;
end $$;

create function public.admin_launch_close(p_zone text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not is_admin() then raise exception 'Accès réservé'; end if;
  update launch_zones set opened_at = null where code = p_zone;
end $$;

create function public.admin_launch_admit(p_user uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not is_admin() then raise exception 'Accès réservé'; end if;
  update launch_members set admitted_at = now(), admitted_by = 'admin' where user_id = p_user and admitted_at is null;
end $$;

create function public.admin_launch_settings(p jsonb) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not is_admin() then raise exception 'Accès réservé'; end if;
  update launch_settings set
    gated            = coalesce((p ->> 'gated')::boolean, gated),
    referral_goal    = coalesce((p ->> 'referral_goal')::int, referral_goal),
    referral_days    = coalesce((p ->> 'referral_days')::int, referral_days),
    reward_cap_cents = coalesce((p ->> 'reward_cap_cents')::int, reward_cap_cents),
    zone_goal        = coalesce((p ->> 'zone_goal')::int, zone_goal)
  where id = 1;
  -- Accès par quartier coupé : tout le monde entre.
  if not (select gated from launch_settings where id = 1) then
    update launch_members set admitted_at = now(), admitted_by = 'ouvert' where admitted_at is null and joined_at is not null;
  end if;
end $$;

create function public.admin_launch_zone_goal(p_code text, p_goal integer) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not is_admin() then raise exception 'Accès réservé'; end if;
  update launch_zones set goal = p_goal where code = p_code;
end $$;

-- ============ Droits ============
revoke execute on function public._launch_code(), public._launch_new_profile(), public._launch_friends(uuid),
  public._launch_rank(uuid), public._launch_zone(text), public._launch_admitted(), public._launch_allowed(),
  public.reward_for_match(uuid, uuid), public.reward_reserve(uuid, uuid), public.reward_use(uuid, uuid, integer),
  public.launch_for_email(uuid)
  from public, anon, authenticated;
revoke execute on function public.launch_status(), public.launch_join(text, text, text, text), public.admin_launch(),
  public.admin_launch_open(text, integer), public.admin_launch_close(text), public.admin_launch_admit(uuid),
  public.admin_launch_settings(jsonb), public.admin_launch_zone_goal(text, integer) from public, anon;
grant execute on function public.launch_status(), public.launch_join(text, text, text, text), public.admin_launch(),
  public.admin_launch_open(text, integer), public.admin_launch_close(text), public.admin_launch_admit(uuid),
  public.admin_launch_settings(jsonb), public.admin_launch_zone_goal(text, integer) to authenticated;
revoke execute on function public.launch_public(), public.launch_zone_public(text) from public;
grant execute on function public.launch_public(), public.launch_zone_public(text) to anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.reward_for_match(uuid, uuid), public.reward_reserve(uuid, uuid),
      public.reward_use(uuid, uuid, integer), public.launch_for_email(uuid) to service_role;
  end if;
end $$;
