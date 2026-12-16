-- Chaque nouvel inscrit CovoitGo entre dans l'appli Contacts (projet Supabase Malino, fonction
-- crm_inscrit_app) avec les étiquettes « CovoitGo » et « Inscrit CovoitGo », sa ville et son rôle.
-- Les réglages (adresse, clé publique, clé de synchronisation) sont dans app_settings, jamais dans le dépôt :
--   contacts_rpc_url, contacts_anon_key, contacts_cle
create or replace function public._contacts_sync(p_user uuid, p_notifier boolean default true) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_url text; v_key text; v_cle text;
  v_email text; v_created timestamptz; v_prenom text; v_ville text; v_role text;
begin
  select value into v_url from app_settings where key = 'contacts_rpc_url';
  select value into v_key from app_settings where key = 'contacts_anon_key';
  select value into v_cle from app_settings where key = 'contacts_cle';
  if v_url is null or v_key is null or v_cle is null then return; end if;
  select email, created_at into v_email, v_created from auth.users where id = p_user;
  if v_email is null then return; end if;
  select split_part(coalesce(display_name, ''), ' ', 1) into v_prenom from profiles where id = p_user;
  select z.name, case m.role when 'driver' then 'conducteur' when 'passenger' then 'passager'
                             when 'both' then 'conducteur et passager' end
    into v_ville, v_role
    from launch_members m left join launch_zones z on z.code = m.zone_code where m.user_id = p_user;
  begin
    perform net.http_post(
      url := v_url,
      body := jsonb_build_object('p_cle', v_cle, 'p', jsonb_build_object(
        'email', v_email, 'prenom', nullif(v_prenom, ''), 'app', 'covoitgo', 'created_at', v_created,
        'provider', 'code', 'notifier', p_notifier, 'ville', v_ville, 'role', v_role)),
      headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', v_key, 'Authorization', 'Bearer ' || v_key));
  exception when others then
    null; -- Contacts indisponible : l'inscription CovoitGo n'est jamais bloquée.
  end;
end $$;
revoke execute on function public._contacts_sync(uuid, boolean) from public, anon, authenticated;

-- Inscription par la page d'arrivée : dès que la personne a choisi son quartier.
create or replace function public._contacts_on_join() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if (tg_op = 'UPDATE' and old.joined_at is null and new.joined_at is not null)
     or (tg_op = 'INSERT' and new.admitted_at is not null and new.admitted_by is distinct from 'existant') then
    perform _contacts_sync(new.user_id, true);
  end if;
  return new;
end $$;
revoke execute on function public._contacts_on_join() from public, anon, authenticated;

drop trigger if exists launch_members_contacts on public.launch_members;
create trigger launch_members_contacts after insert or update of joined_at on public.launch_members
  for each row execute function public._contacts_on_join();
