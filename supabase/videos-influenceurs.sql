-- Cozy Spots : la vidéo d'un influenceur en haut de la fiche d'un lieu, visible par tout le monde.
-- À appliquer dans les deux projets de comptes : Jobello (site) et Good Food (applis des stores).
-- L'influenceur partage le lien (data.video) et l'image (data.videoPhoto) avec son avis ; le propriétaire choisit.
-- Le choix vaut pour ce lien et cette image précis : s'ils changent, la vidéo disparaît jusqu'à un nouveau choix.

create table if not exists public.gf_videos (
  place_id text not null check (char_length(place_id) <= 200),
  owner uuid not null references auth.users (id) on delete cascade,
  url text not null check (char_length(url) <= 400 and url ~ '^https://(www\.instagram\.com|www\.tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com|youtu\.be|www\.youtube\.com|www\.facebook\.com|fb\.watch)/[A-Za-z0-9@._/?=&-]+$'),
  photo text not null check (photo ~ '^[0-9a-f-]{36}/[A-Za-z0-9_.-]{6,80}$'),
  statut text not null check (statut in ('oui', 'non')),
  created_at timestamptz not null default now(),
  primary key (place_id, owner)
);
-- une seule vidéo en haut d'une fiche
create unique index if not exists gf_videos_une_par_lieu on public.gf_videos (place_id) where statut = 'oui';
-- aucun accès direct : tout passe par les fonctions ci-dessous
alter table public.gf_videos enable row level security;
revoke all on public.gf_videos from anon, authenticated;

-- lisible sans compte
create or replace function public.gf_videos_publiques()
returns table (place_id text, user_id uuid, nom text, url text, photo text, collab boolean)
language sql stable security definer set search_path = public as $$
  select v.place_id, v.owner, coalesce(nullif(p.name, ''), '@' || p.handle), v.url, v.photo, coalesce(s.data->>'collab', '') = 'true'
  from gf_videos v
  join gf_profiles p on p.user_id = v.owner and p.public_status = 'oui'
  join gf_shared s on s.owner = v.owner and s.id = v.place_id and s.data->>'video' = v.url and s.data->>'videoPhoto' = v.photo
  where v.statut = 'oui' and not (auth.uid() is not null and gf_blocked_between(auth.uid(), v.owner))
  order by v.created_at desc limit 1000;
$$;

-- pour le propriétaire : toutes les vidéos partagées avec une image, celles à choisir d'abord
create or replace function public.gf_videos_a_choisir()
returns table (place_id text, lieu text, user_id uuid, nom text, url text, photo text, collab boolean, statut text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not gf_is_owner() then raise exception 'non autorisé'; end if;
  return query
  select s.id, left(s.data->'place'->>'name', 120), s.owner, coalesce(nullif(p.name, ''), '@' || p.handle),
    left(s.data->>'video', 500), left(s.data->>'videoPhoto', 200), coalesce(s.data->>'collab', '') = 'true', v.statut
  from gf_shared s
  join gf_profiles p on p.user_id = s.owner and p.public_status = 'oui'
  left join gf_videos v on v.owner = s.owner and v.place_id = s.id and v.url = s.data->>'video' and v.photo = s.data->>'videoPhoto'
  where s.data->>'video' is not null and s.data->>'videoPhoto' is not null
  order by (v.statut is null) desc, (v.statut = 'oui') desc, s.updated_at desc limit 100;
end $$;

-- le propriétaire choisit la vidéo qu'il vient de voir (le lien et l'image doivent être encore les mêmes)
create or replace function public.gf_video_choix(p_place text, p_user uuid, p_url text, p_photo text, p_oui boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not gf_is_owner() then raise exception 'non autorisé'; end if;
  if p_photo not like p_user::text || '/%' then raise exception 'image invalide'; end if;
  if not exists (select 1 from gf_shared s join gf_profiles p on p.user_id = s.owner and p.public_status = 'oui'
    where s.owner = p_user and s.id = p_place and s.data->>'video' = p_url and s.data->>'videoPhoto' = p_photo) then raise exception 'la vidéo a changé'; end if;
  if p_oui then update gf_videos set statut = 'non' where place_id = p_place and owner <> p_user and statut = 'oui'; end if;
  insert into gf_videos (place_id, owner, url, photo, statut) values (p_place, p_user, p_url, p_photo, case when p_oui then 'oui' else 'non' end)
  on conflict (place_id, owner) do update set url = excluded.url, photo = excluded.photo, statut = excluded.statut, created_at = now();
end $$;

-- prévenir le propriétaire d'une vidéo à choisir
create or replace function public.gf_push_video() returns trigger
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  if new.data->>'video' is null or new.data->>'videoPhoto' is null then return new; end if;
  if tg_op = 'UPDATE' and old.data->>'video' is not distinct from new.data->>'video' and old.data->>'videoPhoto' is not distinct from new.data->>'videoPhoto' then return new; end if;
  if not exists (select 1 from gf_profiles where user_id = new.owner and public_status = 'oui') then return new; end if;
  select user_id into t from gf_profiles where is_owner limit 1;
  if t is null or t = new.owner then return new; end if;
  insert into push_queue (user_id, app, key, kind, send_at, title, body, url)
  values (t, 'goodfood', 'video:' || new.owner || ':' || md5(new.id), 'social', now(), 'Vidéo à choisir', gf_handle(new.owner) || ' a ajouté une vidéo sur un lieu.', '#accueil')
  on conflict (user_id, app, key) do nothing;
  return new;
end $$;
drop trigger if exists gf_push_video on public.gf_shared;
create trigger gf_push_video after insert or update on public.gf_shared for each row execute function public.gf_push_video();

revoke all on function public.gf_videos_publiques(), public.gf_videos_a_choisir(), public.gf_video_choix(text, uuid, text, text, boolean), public.gf_push_video() from public, anon, authenticated;
grant execute on function public.gf_videos_publiques() to anon, authenticated;
grant execute on function public.gf_videos_a_choisir(), public.gf_video_choix(text, uuid, text, text, boolean) to authenticated;
