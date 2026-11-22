-- Parcours de bienvenue (premiers pas) : l'étape atteinte et le mode choisi sont gardés côté serveur.
-- Sur iPhone, l'appli installée ne partage pas la session du navigateur : après l'installation, la
-- personne se reconnecte dans l'appli et le parcours reprend à l'étape suivante (notifications…).
alter table public.profiles
  add column onboarding_step    text,
  add column onboarding_done_at timestamptz,
  add column preferred_mode     text check (preferred_mode in ('driver', 'passenger'));

-- Les comptes existants connaissent déjà l'appli : la carte « Termine ta configuration » de l'Accueil
-- leur propose seulement ce qui manque (installation, notifications, position).
update public.profiles set onboarding_done_at = now() where onboarding_done_at is null;

create function public.onboarding_save(p_step text default null, p_mode text default null, p_done boolean default false)
returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  if p_step is not null and p_step not in ('welcome', 'mode', 'install', 'push', 'gps', 'car', 'done') then
    raise exception 'Étape inconnue';
  end if;
  if p_mode is not null and p_mode not in ('driver', 'passenger') then raise exception 'Mode inconnu'; end if;
  update profiles
     set onboarding_step    = coalesce(p_step, onboarding_step),
         preferred_mode     = coalesce(p_mode, preferred_mode),
         onboarding_done_at = case when p_done then coalesce(onboarding_done_at, now()) else onboarding_done_at end
   where id = auth.uid();
end $$;

-- « Revoir l'accueil » depuis le profil.
create function public.onboarding_restart() returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  update profiles set onboarding_done_at = null, onboarding_step = 'welcome' where id = auth.uid();
end $$;

revoke execute on function public.onboarding_save(text, text, boolean), public.onboarding_restart() from public, anon;
grant execute on function public.onboarding_save(text, text, boolean), public.onboarding_restart() to authenticated;
