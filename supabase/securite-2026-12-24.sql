-- Cozy Spots : sécurité, suite du 3e jugement (24/12/2026). À appliquer une fois l'accord de Tullio donné.
-- Relançable sans risque. Sections 1 : Jobello ET Good Food. Sections 2 et 3 : Good Food seulement.

-- 1. Suivre sans accord (2 bases). La règle « demander » acceptait encore une ligne envoyée directement avec
--    status = 'accepted' dès que l'autre nous suivait déjà : on voyait ses adresses sans son accord, sans qu'il soit
--    prévenu. Désormais, depuis le téléphone, une demande est toujours 'pending', sauf pour un profil public
--    d'influenceur (le déclencheur gf_follow_mutual la passe alors en 'accepted' + via_public avant ce contrôle).
--    Le suivi automatique du propriétaire à l'inscription (gf_on_profile, security definer) n'est pas touché.
drop policy if exists "demander" on public.gf_follows;
create policy "demander" on public.gf_follows for insert to authenticated with check (
  follower = auth.uid()
  and not gf_blocked_between(auth.uid(), followee)
  and (
    status = 'pending'
    or (via_public and exists (select 1 from gf_profiles p where p.user_id = gf_follows.followee and p.public_status = 'oui'))
  )
);

-- 2. (Good Food) Lectures par l'IA : on ne peut plus lister celles des autres. Lecture seulement avec le numéro exact
--    (un identifiant aléatoire que seul le téléphone qui a lancé la lecture connaît), par la fonction gf_lecture.
create or replace function public.gf_lecture(p_id text) returns table (text text, error text)
language sql security definer set search_path = public stable as $$
  select l.text, l.error from lectures l where l.id = p_id and l.created_at > now() - interval '15 minutes' limit 1
$$;
revoke all on function public.gf_lecture(text) from public;
grant execute on function public.gf_lecture(text) to anon, authenticated;
-- 2b. À lancer SEULEMENT quand la nouvelle version de l'appli (qui lit par gf_lecture) est chez les testeurs :
--     les anciennes versions lisent encore la table directement.
-- drop policy if exists "lecture par numero" on public.lectures;

-- 3. (Good Food) Photos Google : une seule personne ne peut plus vider le compteur du mois pour tout le monde.
--    Au plus 150 photos Google par appareil (adresse IP, gardée seulement en empreinte du jour) et par jour.
create table if not exists public.gf_gphoto_ip (jour date not null, cle text not null, n int not null default 0, primary key (jour, cle));
alter table public.gf_gphoto_ip enable row level security;
revoke all on public.gf_gphoto_ip from anon, authenticated;
create or replace function public.gf_gphoto_ip_ok() returns boolean
language plpgsql security definer set search_path = public as $$
declare j date := (now() at time zone 'Europe/Paris')::date; h json; ip text; c int;
begin
  h := coalesce(current_setting('request.headers', true), '{}')::json;
  -- cf-connecting-ip est posé par le serveur, pas par le visiteur ; sinon la dernière valeur de x-forwarded-for.
  ip := coalesce(nullif(h ->> 'cf-connecting-ip', ''), nullif(trim(reverse(split_part(reverse(coalesce(h ->> 'x-forwarded-for', '')), ',', 1))), ''));
  if ip is null then return true; end if;
  insert into gf_gphoto_ip as v (jour, cle, n) values (j, md5(j::text || '|' || ip), 1)
  on conflict (jour, cle) do update set n = v.n + 1 returning n into c;
  if random() < 0.01 then delete from gf_gphoto_ip where jour < j - 2; end if;
  return c <= 150;
end $$;
revoke all on function public.gf_gphoto_ip_ok() from public;

create or replace function public.gf_gphoto_ok() returns boolean
language plpgsql security definer set search_path = public as $$
declare m text := to_char(now() at time zone 'Europe/Paris', 'YYYY-MM');
begin
  if not gf_gphoto_ip_ok() then return false; end if;
  insert into gf_gphoto_compteur(mois, n) values (m, 0) on conflict (mois) do nothing;
  update gf_gphoto_compteur set n = n + 1 where mois = m and n < plafond;
  return found;
end $$;

create or replace function public.gf_gphoto_galerie_ok() returns boolean
language plpgsql security definer set search_path = public as $$
declare m text := 'galerie-' || to_char(now() at time zone 'Europe/Paris', 'YYYY-MM');
begin
  if not gf_gphoto_ip_ok() then return false; end if;
  insert into gf_gphoto_compteur(mois, n, plafond) values (m, 0, 1000) on conflict (mois) do nothing;
  update gf_gphoto_compteur set n = n + 1 where mois = m and n < plafond;
  return found;
end $$;
