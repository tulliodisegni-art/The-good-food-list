-- La semaine de bienvenue IA une seule fois par téléphone (26/12/2026). Projet Supabase « Good Food » (lgccirvrgrghlczdabch).
-- Problème : réinstaller l'appli remettait à zéro les 7 jours (date gardée seulement sur le téléphone).
-- Parade : l'appli iPhone / Android envoie une empreinte SHA-256 de l'identifiant du téléphone (appareil.js) et reçoit
-- la date de la PREMIÈRE fois que ce téléphone a ouvert l'appli. Aucun identifiant en clair n'est gardé, aucun lien avec un compte.
-- Appelable sans compte (l'appli s'utilise sans compte).
-- Limite connue : quelqu'un qui fabrique lui-même des appels au serveur peut inventer des empreintes.

create table if not exists public.gf_appareils (
  empreinte text primary key check (empreinte ~ '^[0-9a-f]{64}$'),
  premier_le timestamptz not null default now(),
  vu_le timestamptz not null default now()
);
alter table public.gf_appareils enable row level security;
revoke all on public.gf_appareils from public, anon, authenticated;

create or replace function public.gf_appareil_debut(p_empreinte text)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare d timestamptz;
begin
  if p_empreinte is null or p_empreinte !~ '^[0-9a-f]{64}$' then return null; end if;
  insert into public.gf_appareils (empreinte) values (p_empreinte)
    on conflict (empreinte) do update set vu_le = now()
    returning premier_le into d;
  -- ménage : empreintes plus vues depuis 3 ans
  delete from public.gf_appareils where vu_le < now() - interval '3 years';
  return d;
end $$;
revoke execute on function public.gf_appareil_debut(text) from public;
grant execute on function public.gf_appareil_debut(text) to anon, authenticated;
