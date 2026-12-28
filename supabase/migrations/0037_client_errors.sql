-- Erreurs rencontrées dans l'appli (écran figé à l'ouverture, plantage d'affichage…), notées
-- pour pouvoir les corriger. Écriture seulement par log_client_error ; lecture réservée à l'admin.
create table if not exists public.client_errors (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid,
  kind text not null,
  message text,
  stack text,
  url text,
  version text,
  ua text
);
create index if not exists client_errors_created_idx on public.client_errors (created_at desc);
alter table public.client_errors enable row level security;
revoke all on public.client_errors from anon, authenticated;

create or replace function public.log_client_error(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Garde-fou : au plus 60 erreurs par minute pour tout le monde, 30 jours d'historique.
  if (select count(*) from client_errors where created_at > now() - interval '1 minute') >= 60 then return; end if;
  insert into client_errors (user_id, kind, message, stack, url, version, ua)
  values (auth.uid(), left(coalesce(nullif(p->>'kind', ''), 'error'), 40), left(p->>'message', 500), left(p->>'stack', 4000),
          left(p->>'url', 300), left(p->>'version', 20), left(p->>'ua', 300));
  if random() < 0.02 then delete from client_errors where created_at < now() - interval '30 days'; end if;
end $$;
revoke all on function public.log_client_error(jsonb) from public;
grant execute on function public.log_client_error(jsonb) to anon, authenticated;
