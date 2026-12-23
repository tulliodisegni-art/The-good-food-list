-- Cozy Spots : données et sécurité, suite des jugements du 23/12/2026. À appliquer sur Jobello ET Good Food
-- (sauf mention), une fois l'accord de Tullio donné. Relançable sans risque.

-- 1. Notification « Nouvelle demande » : une seule par personne et par jour, même si elle s'abonne et se désabonne
--    en boucle (avant : une notification à chaque fois).
create or replace function public.gf_push_follow() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    insert into push_queue as q (user_id, app, key, kind, send_at, title, body, url)
    values (new.followee, 'goodfood', 'demande:' || new.follower, 'social', now(),
            'Nouvelle demande', gf_handle(new.follower) || ' veut suivre tes adresses.', '#accueil')
    on conflict (user_id, app, key) do update set send_at = now(), sent_at = null, title = excluded.title, body = excluded.body
      where q.sent_at is null or q.sent_at < now() - interval '1 day';
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    insert into push_queue as q (user_id, app, key, kind, send_at, title, body, url)
    values (new.follower, 'goodfood', 'accepte:' || new.followee, 'social', now(),
            'Demande acceptée', gf_handle(new.followee) || ' a accepté : tu vois maintenant ses adresses.', '#accueil')
    on conflict (user_id, app, key) do update set send_at = now(), sent_at = null, title = excluded.title, body = excluded.body
      where q.sent_at is null or q.sent_at < now() - interval '1 day';
  end if;
  return new;
end $$;

-- 2. Nom affiché : 30 caractères au plus, et pas de « Cozy Spots » ni « officiel » (sauf le propriétaire).
alter table public.gf_profiles drop constraint if exists gf_profiles_name_check;
alter table public.gf_profiles add constraint gf_profiles_name_check
  check (name is null or (char_length(name) <= 30 and (is_owner or name !~* 'cozy ?spots|officiel'))) not valid; -- not valid : les noms déjà en place ne bloquent pas le script

-- 3. (Jobello seulement, là où sont les partenaires) Comptages vus par les partenaires payants : au plus 3 par
--    appareil (adresse IP, gardée seulement sous forme d'empreinte du jour), par lieu, par type et par jour.
create table if not exists public.gf_vues_ip (jour date not null, cle text not null, n int not null default 0, primary key (jour, cle));
alter table public.gf_vues_ip enable row level security;
revoke all on public.gf_vues_ip from anon, authenticated;
create or replace function public.gf_compte(p_place text, p_type text) returns void
language plpgsql security definer set search_path = public as $$
declare j date := (now() at time zone 'Europe/Paris')::date; ip text; c int;
begin
  if p_type not in ('fiche', 'offre', 'appel', 'resa', 'insta', 'trajet', 'offre_utilisee', 'offre_reservee') then return; end if;
  if not exists (select 1 from gf_partenaires where place_id = p_place and statut <> 'arrete') then return; end if;
  ip := trim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1));
  if ip <> '' then -- sans adresse IP connue, pas de limite (sinon tous les visiteurs partageraient la même clé)
    insert into gf_vues_ip as v (jour, cle, n) values (j, md5(j::text || '|' || ip || '|' || p_place || '|' || p_type), 1)
    on conflict (jour, cle) do update set n = v.n + 1 returning n into c;
    if c > 3 then return; end if;
  end if;
  if random() < 0.01 then delete from gf_vues_ip where jour < j - 2; end if;
  insert into gf_vues as v (place_id, jour, type, n) values (p_place, j, p_type, 1)
  on conflict (place_id, jour, type) do update set n = v.n + 1 where v.n < 20000;
end $$;
revoke all on function public.gf_compte(text, text) from public;
grant execute on function public.gf_compte(text, text) to anon, authenticated;

-- 4. (Jobello) L'e-mail du propriétaire n'est plus écrit dans les fichiers du dépôt : il est rangé dans gf_settings,
--    comme dans la base Good Food. Remplir une fois : insert into gf_settings (id, owner_email) values (1, '<e-mail>');
create table if not exists public.gf_settings (id int primary key default 1 check (id = 1), owner_email text);
alter table public.gf_settings enable row level security;
revoke all on public.gf_settings from anon, authenticated;
create or replace function public.gf_on_profile() returns trigger
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  select u.id into t from auth.users u join gf_settings s on s.id = 1 where lower(u.email) = lower(s.owner_email) limit 1;
  if new.user_id = t then
    update gf_profiles set is_owner = true where user_id = new.user_id;
  elsif t is not null then
    insert into gf_follows (follower, followee, status) values (new.user_id, t, 'accepted') on conflict do nothing;
  end if;
  return new;
end $$;

-- 5. (Good Food, là où sont les tables avis et ajouts) Supprimer son compte efface aussi ses avis et ses adresses
--    publiées (ils n'étaient reliés au compte que par author_id, sans suppression en cascade).
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'connexion nécessaire'; end if;
  if to_regclass('public.avis') is not null then execute 'delete from public.avis where author_id = $1' using auth.uid(); end if;
  if to_regclass('public.ajouts') is not null then execute 'delete from public.ajouts where author_id = $1' using auth.uid(); end if;
  delete from auth.users where id = auth.uid();
end $$;

-- 6. Suivre en retour : plus d'acceptation automatique (2e jugement du 23/12). Avant, si B suivait déjà A, la demande
--    de A vers B était acceptée toute seule : quelqu'un qui se faisait suivre (lien ?suivre=) voyait ensuite les
--    adresses de l'autre sans son accord. Désormais chaque demande attend l'accord de la personne suivie, sauf
--    pour un profil public d'influenceur (via_public), qui se suit sans accord. Remplace les versions de
--    amis-offres.sql, influenceurs.sql et jugement-2026-12-23.sql.
create or replace function public.gf_follow_mutual() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then new.via_public := old.via_public; return new; end if;
  new.via_public := false;
  if new.status = 'pending' and exists (select 1 from gf_profiles p where p.user_id = new.followee and p.public_status = 'oui') then
    new.status := 'accepted'; new.via_public := true;
  end if;
  return new;
end $$;
