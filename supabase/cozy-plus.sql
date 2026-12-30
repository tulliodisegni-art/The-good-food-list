-- Cozy+ : l'interrupteur et les clés PUBLIQUES RevenueCat (30/12/2026). Projet Supabase « Good Food » (lgccirvrgrghlczdabch).
-- Rejouable sans risque. ÉTEINT au départ : gf_cozyplus_cles() ne donne aucune clé, Cozy+ reste invisible et rien n'est limité en plus.
-- Ouvrir (ou refermer) ne demande pas de nouvelle version de l'appli.
create table if not exists public.gf_cozyplus (
  id int primary key default 1 check (id = 1),
  ouvert boolean not null default false,          -- Cozy+ proposé à tous
  essai uuid[] not null default '{}',             -- comptes qui le voient avant l'ouverture (compte de revue, essais TestFlight)
  rc_ios text not null default '',
  rc_android text not null default '',
  -- jamais une clé secrète ici (sk_…) : ces deux colonnes partent vers les téléphones
  constraint gf_cozyplus_ios check (rc_ios = '' or rc_ios ~ '^appl_'),
  constraint gf_cozyplus_android check (rc_android = '' or rc_android ~ '^goog_')
);
-- Lectures par l'IA offertes chaque mois, sur chaque téléphone (choix de Tullio du 30/12/2026). Lu par l'appli à l'ouverture,
-- que Cozy+ soit ouvert ou fermé. LE CHANGER : update public.gf_cozyplus set gratuites = 15 where id = 1;
alter table public.gf_cozyplus add column if not exists gratuites int not null default 15 check (gratuites between 1 and 200);
-- Lectures par mois d'un abonné Cozy+ (au-delà de 80 environ, il coûte plus qu'il ne rapporte). Même façon de le changer (« abonnes »).
alter table public.gf_cozyplus add column if not exists abonnes int not null default 80 check (abonnes between 1 and 1000);
insert into public.gf_cozyplus (id) values (1) on conflict (id) do nothing;
alter table public.gf_cozyplus enable row level security;
revoke all on public.gf_cozyplus from public, anon, authenticated;

-- Appelée par l'appli à l'ouverture (cozyplus.js), avec ou sans compte. Sans « ios » ni « android » : Cozy+ est fermé pour cette personne.
create or replace function public.gf_cozyplus_cles()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('gratuites', c.gratuites, 'abonnes', c.abonnes)
    || case when c.ouvert or coalesce((select auth.uid()) = any (c.essai), false)
       then jsonb_build_object('ios', c.rc_ios, 'android', c.rc_android) else '{}'::jsonb end
  from public.gf_cozyplus c where c.id = 1
$$;
revoke execute on function public.gf_cozyplus_cles() from public;
grant execute on function public.gf_cozyplus_cles() to anon, authenticated;

-- LE JOUR OÙ TULLIO DIT OUI (pas avant) : lancer supabase/retractation.sql (obligatoire, droit de rétractation), poser « brevo_cle » dans le coffre, écrire le nom du médiateur dans cgu.html, puis abonnements acceptés par Apple et formules activées chez Google, clés posées, essai réussi.
-- update public.gf_cozyplus set ouvert = true where id = 1 and rc_ios <> '' and rc_android <> '';
-- REFERMER : update public.gf_cozyplus set ouvert = false where id = 1;   (les abonnés gardent leurs avantages)
-- ESSAYER AVANT, avec un seul compte :
-- update public.gf_cozyplus set essai = array(select id from auth.users where email = '…') where id = 1;
