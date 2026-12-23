-- ⚠ Une partie de ce fichier a été remplacée par donnees-2026-12-23.sql (suivi en retour, notifications, nom affiché) : relancer ce fichier, puis donnees-2026-12-23.sql en dernier.
-- Cozy Spots : influenceurs à suivre (profils publics validés par le propriétaire).
-- À appliquer dans les deux projets de comptes : Jobello (site) et Good Food (applis des stores).
-- Un profil public se suit sans accord ; la personne, elle, ne voit pas les adresses de ses abonnés pour autant.

alter table public.gf_profiles add column if not exists public_status text not null default 'non' check (public_status in ('non', 'demande', 'oui'));
alter table public.gf_profiles add column if not exists bio text check (char_length(bio) <= 160);
alter table public.gf_profiles add column if not exists insta text check (insta ~ '^[A-Za-z0-9._]{1,30}$');
alter table public.gf_profiles add column if not exists photo text check (photo ~ '^[0-9a-f-]{36}/[A-Za-z0-9_.-]{6,80}$');
-- vrai quand l'abonnement existe seulement parce que le profil suivi est public
alter table public.gf_follows add column if not exists via_public boolean not null default false;

-- on ne se déclare pas public soi-même à la création du profil (les mises à jour sont déjà limitées à handle et name)
drop policy if exists "mon profil" on public.gf_profiles;
create policy "mon profil" on public.gf_profiles for insert to authenticated
  with check (user_id = auth.uid() and not is_owner and public_status = 'non');

create or replace function public.gf_follow_mutual() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then new.via_public := old.via_public; return new; end if;
  new.via_public := false;
  if new.status = 'pending' then
    -- suivi en retour accepté tout seul, sauf pour le compte propriétaire : chaque membre le suit d'office,
    -- il ne doit pas voir les adresses d'un membre sans son accord (jugement du 23/12/2026)
    if exists (select 1 from gf_follows b where b.follower = new.followee and b.followee = new.follower and b.status = 'accepted' and not b.via_public)
       and not exists (select 1 from gf_profiles o where o.user_id = new.follower and o.is_owner) then
      new.status := 'accepted';
    elsif exists (select 1 from gf_profiles p where p.user_id = new.followee and p.public_status = 'oui') then
      new.status := 'accepted'; new.via_public := true;
    end if;
  end if;
  return new;
end $$;

drop policy if exists "demander" on public.gf_follows;
create policy "demander" on public.gf_follows for insert to authenticated with check (
  follower = auth.uid() and not gf_blocked_between(auth.uid(), followee) and (
    status = 'pending'
    or exists (select 1 from public.gf_follows b where b.follower = gf_follows.followee and b.followee = auth.uid() and b.status = 'accepted' and not b.via_public)
    or (via_public and exists (select 1 from public.gf_profiles p where p.user_id = gf_follows.followee and p.public_status = 'oui'))));

-- la personne demande
create or replace function public.gf_demande_public(p_bio text, p_insta text, p_photo text) returns void
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if p_photo not like auth.uid()::text || '/%' then raise exception 'photo invalide'; end if;
  update gf_profiles set photo = p_photo, bio = left(trim(p_bio), 160), insta = nullif(trim(leading '@' from trim(p_insta)), ''),
    public_status = 'demande'
  where user_id = auth.uid() and public_status <> 'oui';
  if not found then raise exception 'pas de pseudo, ou profil déjà public'; end if;
  select user_id into t from gf_profiles where is_owner limit 1;
  if t is not null and t <> auth.uid() then
    insert into push_queue (user_id, app, key, kind, send_at, title, body, url)
    values (t, 'goodfood', 'influenceur:' || auth.uid(), 'social', now(), 'Influenceur à valider', gf_handle(auth.uid()) || ' demande un profil public.', '#accueil')
    on conflict (user_id, app, key) do nothing;
  end if;
end $$;

-- fin du profil public : les abonnés venus par là ne voient plus les adresses
create or replace function public.gf_fin_public(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not (p_user = auth.uid() or gf_is_owner()) then raise exception 'non autorisé'; end if;
  update gf_profiles set public_status = 'non' where user_id = p_user;
  delete from gf_follows where followee = p_user and via_public;
end $$;

-- le propriétaire valide
create or replace function public.gf_valide_public(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not gf_is_owner() then raise exception 'non autorisé'; end if;
  update gf_profiles set public_status = 'oui' where user_id = p_user and public_status = 'demande';
  if not found then raise exception 'pas de demande'; end if;
  insert into push_queue (user_id, app, key, kind, send_at, title, body, url)
  values (p_user, 'goodfood', 'public-ok', 'social', now(), 'Ton profil est public', 'Tout le monde peut maintenant suivre tes adresses.', '#accueil')
  on conflict (user_id, app, key) do update set send_at = now(), sent_at = null;
end $$;

-- la rangée « Influenceurs à suivre », lisible sans compte
create or replace function public.gf_publics()
returns table (user_id uuid, handle text, name text, bio text, insta text, photo text, adresses bigint, abonnes bigint)
language sql stable security definer set search_path = public as $$
  select p.user_id, p.handle, p.name, p.bio, p.insta, p.photo,
    (select count(*) from gf_shared s where s.owner = p.user_id),
    (select count(*) from gf_follows f where f.followee = p.user_id and f.status = 'accepted')
  from gf_profiles p
  where p.public_status = 'oui' and not (auth.uid() is not null and gf_blocked_between(auth.uid(), p.user_id))
  order by 8 desc, 7 desc limit 50;
$$;

-- aperçu avant de suivre : quelques adresses d'un profil public
create or replace function public.gf_public_apercu(p_user uuid)
returns table (id text, nom text, note int, commentaire text, collab boolean)
language sql stable security definer set search_path = public as $$
  select s.id, left(s.data->'place'->>'name', 120),
    case when s.data->>'rating' ~ '^[0-5]$' then (s.data->>'rating')::int else 0 end,
    left(s.data->>'comment', 300), coalesce(s.data->>'collab', '') = 'true'
  from gf_shared s join gf_profiles p on p.user_id = s.owner
  where s.owner = p_user and p.public_status = 'oui' and not (auth.uid() is not null and gf_blocked_between(auth.uid(), p_user))
  order by (s.data ? 'comment') desc, s.updated_at desc limit 6;
$$;

revoke all on function public.gf_demande_public(text, text, text), public.gf_fin_public(uuid), public.gf_valide_public(uuid), public.gf_publics(), public.gf_public_apercu(uuid) from public, anon;
grant execute on function public.gf_demande_public(text, text, text), public.gf_fin_public(uuid), public.gf_valide_public(uuid) to authenticated;
grant execute on function public.gf_publics(), public.gf_public_apercu(uuid) to anon, authenticated;

-- signalements : l'appli envoie aussi « offre », « bonplan » et « photo », que la base refusait
alter table public.gf_reports drop constraint if exists gf_reports_kind_check;
alter table public.gf_reports add constraint gf_reports_kind_check check (kind in ('membre', 'adresse', 'avis', 'offre', 'bonplan', 'photo', 'reponse'));
