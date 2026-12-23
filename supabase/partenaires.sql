-- Cozy Spots : partenaires (23/12/2026). À lancer dans le projet « Jobello » SEULEMENT (vvxkkqcmjrwytagbxdfg) :
-- le site ET l'appli des stores lisent les partenaires au même endroit. On peut le relancer sans risque.
-- Tullio gère la liste dans QG (compte propriétaire). Chaque lieu change son offre et voit ses chiffres avec un lien
-- personnel (partenaire.html#<code>), sans compte à créer. Un nouveau code annule l'ancien lien.

create table if not exists public.gf_partenaires (
  place_id text primary key check (char_length(place_id) between 3 and 120),
  nom text not null check (char_length(nom) between 1 and 120),
  statut text not null default 'contact' check (statut in ('contact', 'partenaire', 'arrete')),
  contact text not null default '' check (char_length(contact) <= 300),
  debut date,
  gratuit_jusqu date, -- vide tant que le lieu n'est pas partenaire, sauf date promise (voir gf_partenaire_debut)
  prix_mois numeric(8,2) not null default 29 check (prix_mois >= 0),
  offre text not null default '' check (char_length(offre) <= 160),
  offre_jusqu date,
  offre_maj timestamptz,
  note text not null default '' check (char_length(note) <= 2000),
  code uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);
alter table public.gf_partenaires enable row level security;
drop policy if exists "partenaires proprietaire" on public.gf_partenaires;
create policy "partenaires proprietaire" on public.gf_partenaires for all to authenticated
  using (public.gf_is_owner()) with check (public.gf_is_owner());
revoke all on public.gf_partenaires from anon, authenticated;
grant select, insert, update, delete on public.gf_partenaires to authenticated;

-- Paiement (Stripe) et arrêt : écrits seulement par la fonction « partenaires » (supabase/functions/partenaires).
-- Rien n'est débité tant que le lieu n'a pas dit oui et donné lui-même son moyen de paiement sur la page de Stripe.
alter table public.gf_partenaires add column if not exists stripe_session text;
alter table public.gf_partenaires add column if not exists stripe_client text;
alter table public.gf_partenaires add column if not exists stripe_abo text;
alter table public.gf_partenaires add column if not exists abo_statut text not null default '';
alter table public.gf_partenaires add column if not exists abo_verif timestamptz;
alter table public.gf_partenaires add column if not exists arret_le date; -- dernier jour de mise en avant, une fois l'arrêt demandé

-- Mis en avant : partenaire, pendant la période gratuite, ou avec un abonnement en cours. Ensuite, un lieu
-- qui n'a pas dit oui n'est plus mis en avant (et n'est jamais débité).
create or replace function public.gf_partenaire_actif(p public.gf_partenaires) returns boolean
language sql stable set search_path = public as $$
  select p.statut = 'partenaire' and (p.prix_mois = 0 or p.abo_statut in ('trialing', 'active', 'past_due')
    or p.gratuit_jusqu >= (now() at time zone 'Europe/Paris')::date);
$$;
revoke all on function public.gf_partenaire_actif(public.gf_partenaires) from public, anon, authenticated;

-- Le jour où un lieu devient partenaire : 90 jours gratuits, sauf si une date a déjà été promise
-- (les lieux contactés le 23/12/2026 ont le 31 mars 2027).
alter table public.gf_partenaires alter column gratuit_jusqu drop default;
create or replace function public.gf_partenaire_debut() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.statut = 'partenaire' then
    new.debut := coalesce(new.debut, (now() at time zone 'Europe/Paris')::date);
    new.gratuit_jusqu := coalesce(new.gratuit_jusqu, new.debut + 90);
  end if;
  return new;
end $$;
revoke all on function public.gf_partenaire_debut() from public, anon, authenticated;
drop trigger if exists gf_partenaire_debut on public.gf_partenaires;
create trigger gf_partenaire_debut before insert or update on public.gf_partenaires
  for each row execute function public.gf_partenaire_debut();

-- Compteurs anonymes par lieu et par jour (aucune donnée sur la personne).
create table if not exists public.gf_vues (
  place_id text not null references public.gf_partenaires(place_id) on delete cascade,
  jour date not null,
  type text not null check (type in ('fiche', 'offre', 'appel', 'resa', 'insta', 'trajet', 'offre_utilisee', 'offre_reservee')),
  n integer not null default 0,
  primary key (place_id, jour, type)
);
alter table public.gf_vues enable row level security;
drop policy if exists "vues proprietaire" on public.gf_vues;
create policy "vues proprietaire" on public.gf_vues for select to authenticated using (public.gf_is_owner());
revoke all on public.gf_vues from anon, authenticated;
grant select on public.gf_vues to authenticated;

-- Ce que tout le monde voit : les partenaires actifs et leur offre en cours (les lieux seulement contactés n'y sont pas).
drop function if exists public.gf_public_partners();
create function public.gf_public_partners()
returns table (place_id text, offre text, offre_jusqu date)
language sql stable security definer set search_path = public as $$
  select p.place_id,
    case when p.offre_jusqu is null or p.offre_jusqu >= (now() at time zone 'Europe/Paris')::date then p.offre else '' end,
    p.offre_jusqu
  from public.gf_partenaires p where public.gf_partenaire_actif(p) order by p.debut nulls last, p.place_id;
$$;
revoke all on function public.gf_public_partners() from public;
grant execute on function public.gf_public_partners() to anon, authenticated;

-- L'appli l'appelle à chaque fiche ouverte ; seuls les lieux suivis (contactés ou partenaires) sont comptés.
create or replace function public.gf_compte(p_place text, p_type text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_type not in ('fiche', 'offre', 'appel', 'resa', 'insta', 'trajet', 'offre_utilisee', 'offre_reservee') then return; end if;
  if not exists (select 1 from gf_partenaires where place_id = p_place and statut <> 'arrete') then return; end if;
  insert into gf_vues as v (place_id, jour, type, n) values (p_place, (now() at time zone 'Europe/Paris')::date, p_type, 1)
  on conflict (place_id, jour, type) do update set n = v.n + 1 where v.n < 20000;
end $$;
revoke all on function public.gf_compte(text, text) from public;
grant execute on function public.gf_compte(text, text) to anon, authenticated;

-- Espace partenaire, ouvert avec le lien personnel.
create or replace function public.gf_espace_partenaire(p_code uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('nom', p.nom, 'place_id', p.place_id, 'offre', p.offre, 'offre_jusqu', p.offre_jusqu,
    'gratuit_jusqu', p.gratuit_jusqu, 'prix_mois', p.prix_mois, 'statut', p.statut, 'actif', gf_partenaire_actif(p),
    'abo', p.abo_statut, 'arret_le', p.arret_le,
    'vues', coalesce((select jsonb_agg(jsonb_build_object('jour', v.jour, 'type', v.type, 'n', v.n) order by v.jour)
      from gf_vues v where v.place_id = p.place_id and v.jour > current_date - 400), '[]'::jsonb))
  from gf_partenaires p where p.code = p_code and p.statut in ('partenaire', 'arrete');
$$;
revoke all on function public.gf_espace_partenaire(uuid) from public;
grant execute on function public.gf_espace_partenaire(uuid) to anon, authenticated;

create or replace function public.gf_offre_partenaire(p_code uuid, p_offre text, p_jusqu date) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if char_length(trim(coalesce(p_offre, ''))) > 160 then return false; end if;
  update gf_partenaires set offre = trim(coalesce(p_offre, '')), offre_jusqu = p_jusqu, offre_maj = now()
  where code = p_code and statut = 'partenaire';
  return found;
end $$;
revoke all on function public.gf_offre_partenaire(uuid, text, date) from public;
grant execute on function public.gf_offre_partenaire(uuid, text, date) to anon, authenticated;

-- Chaque matin : l'état des abonnements est relu chez Stripe (paiement refusé, fin d'abonnement).
select cron.schedule('cozy-partenaires', '35 5 * * *', $cron$
  select net.http_post(url := 'https://vvxkkqcmjrwytagbxdfg.supabase.co/functions/v1/partenaires',
    headers := '{"content-type":"application/json"}'::jsonb, body := '{"action":"verifier"}'::jsonb, timeout_milliseconds := 60000);
$cron$);
