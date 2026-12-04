-- Cozy Spots, appli App Store / Google Play : comptes à part, dans le projet Supabase « Good Food »
-- (lgccirvrgrghlczdabch), qui ne sert qu'à Cozy Spots. Le site web garde les comptes du projet Jobello.
-- Installé le 04/12/2026. Sans effet sur les tables déjà là (avis, ajouts, lectures).
-- Le propriétaire est reconnu par son e-mail, rangé à part dans gf_settings (pas dans ce fichier public) :
--   insert into public.gf_settings (id, owner_email) values (1, '…') on conflict (id) do update set owner_email = excluded.owner_email;

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_cron;

-- 0. Réglages privés (personne ne les lit par l'API)
create table if not exists public.gf_settings (
  id int primary key default 1 check (id = 1),
  owner_email text
);
alter table public.gf_settings enable row level security;
revoke all on public.gf_settings from anon, authenticated;

-- 1. Sauvegarde du carnet (notes, envies, ajouts…) : une ligne par donnée, privée à son compte
create table if not exists public.docs (
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  path text not null,
  col text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (owner, path)
);
create index if not exists docs_owner_col on public.docs (owner, col);
alter table public.docs enable row level security;
drop policy if exists "chacun ses donnees" on public.docs;
create policy "chacun ses donnees" on public.docs for all to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
revoke all on public.docs from anon;
grant select, insert, update, delete on public.docs to authenticated;

-- 2. Photos personnelles : dossier « fichiers », chacun le sien
insert into storage.buckets (id, name, public) values ('fichiers', 'fichiers', false) on conflict (id) do nothing;
drop policy if exists "chacun ses fichiers" on storage.objects;
create policy "chacun ses fichiers" on storage.objects for all to authenticated
  using (bucket_id = 'fichiers' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'fichiers' and (storage.foldername(name))[1] = auth.uid()::text);

-- 3. Profils, abonnements, adresses partagées
create table if not exists public.gf_profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  handle text not null unique check (handle ~ '^[a-z0-9._]{3,20}$'),
  name text,
  is_owner boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.gf_follows (
  follower uuid not null references auth.users on delete cascade,
  followee uuid not null references auth.users on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (follower, followee),
  check (follower <> followee)
);
create table if not exists public.gf_shared (
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (owner, id)
);
alter table public.gf_profiles enable row level security;
alter table public.gf_follows enable row level security;
alter table public.gf_shared enable row level security;

drop policy if exists "profils lisibles" on public.gf_profiles;
create policy "profils lisibles" on public.gf_profiles for select to authenticated using (true);
drop policy if exists "mon profil" on public.gf_profiles;
create policy "mon profil" on public.gf_profiles for insert to authenticated with check (user_id = auth.uid() and not is_owner);
drop policy if exists "mon profil modif" on public.gf_profiles;
create policy "mon profil modif" on public.gf_profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "mes abonnements" on public.gf_follows;
create policy "mes abonnements" on public.gf_follows for select to authenticated using (follower = auth.uid() or followee = auth.uid());
drop policy if exists "accepter" on public.gf_follows;
create policy "accepter" on public.gf_follows for update to authenticated using (followee = auth.uid()) with check (followee = auth.uid());
drop policy if exists "retirer" on public.gf_follows;
create policy "retirer" on public.gf_follows for delete to authenticated using (follower = auth.uid() or followee = auth.uid());

drop policy if exists "mes adresses" on public.gf_shared;
create policy "mes adresses" on public.gf_shared for all to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
drop policy if exists "adresses des gens suivis" on public.gf_shared;
create policy "adresses des gens suivis" on public.gf_shared for select to authenticated using (
  exists (select 1 from public.gf_follows f where f.follower = auth.uid() and f.followee = gf_shared.owner and f.status = 'accepted'));

revoke all on public.gf_profiles, public.gf_follows, public.gf_shared from anon;
revoke update on public.gf_profiles from authenticated;
grant select, insert on public.gf_profiles to authenticated;
grant update (handle, name) on public.gf_profiles to authenticated;
revoke update on public.gf_follows from authenticated;
grant select, insert, delete on public.gf_follows to authenticated;
grant update (status) on public.gf_follows to authenticated;
grant select, insert, update, delete on public.gf_shared to authenticated;

-- à la création d'un profil : le propriétaire est reconnu, et tout nouveau membre suit le propriétaire d'office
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
revoke all on function public.gf_on_profile() from public, anon, authenticated;
drop trigger if exists gf_profile_created on public.gf_profiles;
create trigger gf_profile_created after insert on public.gf_profiles for each row execute function public.gf_on_profile();

-- 4. Signaler et bloquer (règle 1.2 de l'App Store)
create table if not exists public.gf_reports (
  id bigint generated always as identity primary key,
  reporter uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('membre', 'adresse', 'avis')),
  target text not null check (char_length(target) between 1 and 200),
  target_user uuid references auth.users on delete set null,
  label text check (char_length(label) <= 200),
  reason text check (char_length(reason) <= 1000),
  status text not null default 'nouveau' check (status in ('nouveau', 'traite')),
  created_at timestamptz not null default now()
);
alter table public.gf_reports enable row level security;
drop policy if exists "signaler" on public.gf_reports;
create policy "signaler" on public.gf_reports for insert to authenticated with check (reporter = auth.uid() and status = 'nouveau');
drop policy if exists "mes signalements" on public.gf_reports;
create policy "mes signalements" on public.gf_reports for select to authenticated using (reporter = auth.uid());
revoke all on public.gf_reports from anon;
grant select, insert on public.gf_reports to authenticated;

create table if not exists public.gf_blocks (
  blocker uuid not null default auth.uid() references auth.users on delete cascade,
  blocked uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
alter table public.gf_blocks enable row level security;
drop policy if exists "mes blocages" on public.gf_blocks;
create policy "mes blocages" on public.gf_blocks for select to authenticated using (blocker = auth.uid());
drop policy if exists "debloquer" on public.gf_blocks;
create policy "debloquer" on public.gf_blocks for delete to authenticated using (blocker = auth.uid());
revoke all on public.gf_blocks from anon;
grant select, delete on public.gf_blocks to authenticated;

create or replace function public.gf_block(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'connexion nécessaire'; end if;
  if p_user is null or p_user = auth.uid() then raise exception 'membre invalide'; end if;
  if exists (select 1 from gf_profiles where user_id = p_user and is_owner) then raise exception 'impossible de bloquer la liste de base'; end if;
  insert into gf_blocks (blocker, blocked) values (auth.uid(), p_user) on conflict do nothing;
  delete from gf_follows where (follower = auth.uid() and followee = p_user) or (follower = p_user and followee = auth.uid());
end $$;
revoke all on function public.gf_block(uuid) from public, anon;
grant execute on function public.gf_block(uuid) to authenticated;

create or replace function public.gf_blocked_between(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from gf_blocks where (blocker = a and blocked = b) or (blocker = b and blocked = a))
$$;
revoke all on function public.gf_blocked_between(uuid, uuid) from public, anon;
grant execute on function public.gf_blocked_between(uuid, uuid) to authenticated;
drop policy if exists "demander" on public.gf_follows;
create policy "demander" on public.gf_follows for insert to authenticated with check (
  follower = auth.uid() and status = 'pending' and not public.gf_blocked_between(auth.uid(), followee));

-- 5. Supprimer son compte (exigé par Apple et Google) : tout part en cascade
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'connexion nécessaire'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- 6. Notifications : appareils et file d'envoi (la fonction d'envoi se déploie au lancement, voir APPLI-MOBILE.md)
create table if not exists public.push_config (
  id int primary key default 1 check (id = 1),
  cron_secret text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  vapid_public text,
  vapid_private jsonb
);
insert into public.push_config (id) values (1) on conflict do nothing;
alter table public.push_config enable row level security;
revoke all on public.push_config from anon, authenticated;

create table if not exists public.push_subs (
  endpoint text primary key,
  user_id uuid not null references auth.users on delete cascade,
  app text not null,
  sub jsonb not null,
  prefs jsonb not null default '{}'::jsonb,
  appareil text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subs_user on public.push_subs (user_id, app);
alter table public.push_subs enable row level security;
drop policy if exists "mes appareils" on public.push_subs;
create policy "mes appareils" on public.push_subs for select to authenticated using (user_id = auth.uid());
drop policy if exists "retirer mes appareils" on public.push_subs;
create policy "retirer mes appareils" on public.push_subs for delete to authenticated using (user_id = auth.uid());
revoke all on public.push_subs from anon;
grant select, delete on public.push_subs to authenticated;

create table if not exists public.push_queue (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  app text not null,
  key text not null,
  kind text not null,
  send_at timestamptz not null,
  title text not null,
  body text,
  url text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, app, key)
);
create index if not exists push_queue_due on public.push_queue (send_at) where sent_at is null;
alter table public.push_queue enable row level security;
drop policy if exists "mes rappels" on public.push_queue;
create policy "mes rappels" on public.push_queue for select to authenticated using (user_id = auth.uid());
revoke all on public.push_queue from anon;
grant select on public.push_queue to authenticated;

create or replace function public.push_register(p_app text, p_endpoint text, p_sub jsonb, p_prefs jsonb, p_appareil text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'connexion nécessaire'; end if;
  insert into push_subs (endpoint, user_id, app, sub, prefs, appareil) values (p_endpoint, auth.uid(), p_app, p_sub, coalesce(p_prefs, '{}'), p_appareil)
  on conflict (endpoint) do update set user_id = auth.uid(), app = excluded.app, sub = excluded.sub, prefs = excluded.prefs,
    appareil = coalesce(excluded.appareil, push_subs.appareil), updated_at = now();
end $$;
revoke all on function public.push_register(text, text, jsonb, jsonb, text) from public, anon;
grant execute on function public.push_register(text, text, jsonb, jsonb, text) to authenticated;

create or replace function public.push_test(p_app text, p_title text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'connexion nécessaire'; end if;
  insert into push_queue (user_id, app, key, kind, send_at, title, body, url)
  values (auth.uid(), p_app, 'test:' || extract(epoch from now())::bigint, 'test', now(), left(p_title, 80), left(p_body, 200), './');
end $$;
revoke all on function public.push_test(text, text, text) from public, anon;
grant execute on function public.push_test(text, text, text) to authenticated;

-- Lu par la fonction d'envoi (secret partagé)
create or replace function public.push_server_due(p_secret text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare out jsonb;
begin
  if (select cron_secret from push_config where id = 1) is distinct from p_secret then raise exception 'non autorisé'; end if;
  with due as (
    update push_queue set sent_at = now() where sent_at is null and send_at <= now()
    returning user_id, app, key, kind, send_at, title, body, url
  )
  select coalesce(jsonb_agg(jsonb_build_object('key', d.key, 'kind', d.kind, 'title', d.title, 'body', d.body, 'url', d.url,
    'subs', (select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'sub', s.sub)), '[]'::jsonb) from push_subs s
             where s.user_id = d.user_id and s.app = d.app and (d.kind = 'test' or coalesce((s.prefs->>d.kind)::boolean, true))))), '[]'::jsonb)
  into out from due d where d.send_at > now() - interval '12 hours';
  return out;
end $$;
revoke all on function public.push_server_due(text) from public, authenticated;
grant execute on function public.push_server_due(text) to anon, service_role; -- protégée par le secret (la fonction d'envoi n'a que la clé publique)

create or replace function public.push_server_gone(p_secret text, p_endpoints text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if (select cron_secret from push_config where id = 1) is distinct from p_secret then raise exception 'non autorisé'; end if;
  delete from push_subs where endpoint = any(p_endpoints);
end $$;
revoke all on function public.push_server_gone(text, text[]) from public, authenticated;
grant execute on function public.push_server_gone(text, text[]) to anon, service_role;

create or replace function public.push_server_keys(p_secret text, p_public text default null, p_private jsonb default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c push_config;
begin
  select * into c from push_config where id = 1;
  if c.cron_secret is distinct from p_secret then raise exception 'non autorisé'; end if;
  if c.vapid_public is null and p_public is not null then
    update push_config set vapid_public = p_public, vapid_private = p_private where id = 1 returning * into c;
  end if;
  return jsonb_build_object('public', c.vapid_public, 'private', c.vapid_private);
end $$;
revoke all on function public.push_server_keys(text, text, jsonb) from public, authenticated;
grant execute on function public.push_server_keys(text, text, jsonb) to anon, service_role;

create or replace function public.gf_handle(u uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select '@' || handle from gf_profiles where user_id = u), 'Quelqu''un')
$$;
revoke all on function public.gf_handle(uuid) from public, anon, authenticated;

create or replace function public.gf_push_follow() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    insert into push_queue (user_id, app, key, kind, send_at, title, body, url)
    values (new.followee, 'goodfood', 'demande:' || new.follower, 'social', now(),
            'Nouvelle demande', gf_handle(new.follower) || ' veut suivre tes adresses.', '#accueil')
    on conflict (user_id, app, key) do update set send_at = now(), sent_at = null, title = excluded.title, body = excluded.body;
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    insert into push_queue (user_id, app, key, kind, send_at, title, body, url)
    values (new.follower, 'goodfood', 'accepte:' || new.followee, 'social', now(),
            'Demande acceptée', gf_handle(new.followee) || ' a accepté : tu vois maintenant ses adresses.', '#accueil')
    on conflict (user_id, app, key) do update set send_at = now(), sent_at = null, title = excluded.title, body = excluded.body;
  end if;
  return new;
end $$;
revoke all on function public.gf_push_follow() from public, anon, authenticated;
drop trigger if exists gf_push_follow on public.gf_follows;
create trigger gf_push_follow after insert or update of status on public.gf_follows for each row execute function public.gf_push_follow();

create or replace function public.gf_push_shared() returns trigger
language plpgsql security definer set search_path = public as $$
declare nom text := left(coalesce(new.data->'place'->>'name', new.data->>'name', 'une adresse'), 80); qui text := gf_handle(new.owner);
begin
  insert into push_queue (user_id, app, key, kind, send_at, title, body, url)
  select f.follower, 'goodfood', 'ajout:' || new.owner || ':' || to_char(now(), 'YYYYMMDDHH24'), 'amis', now() + interval '10 minutes',
         'Nouvelle adresse', qui || ' a ajouté ' || nom || '.', '#accueil'
  from gf_follows f where f.followee = new.owner and f.status = 'accepted'
  on conflict (user_id, app, key) do update set body = qui || ' a ajouté plusieurs adresses.' where push_queue.sent_at is null;
  return new;
end $$;
revoke all on function public.gf_push_shared() from public, anon, authenticated;
drop trigger if exists gf_push_shared on public.gf_shared;
create trigger gf_push_shared after insert on public.gf_shared for each row execute function public.gf_push_shared();

create or replace function public.gf_on_report() returns trigger
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  select user_id into t from gf_profiles where is_owner limit 1;
  if t is not null then
    insert into push_queue (user_id, app, key, kind, send_at, title, body, url)
    values (t, 'goodfood', 'signalement:' || new.id, 'social', now(), 'Nouveau signalement',
            'Un ' || new.kind || ' a été signalé' || coalesce(' : ' || left(new.label, 80), '') || '.', '#accueil')
    on conflict do nothing;
  end if;
  return new;
end $$;
revoke all on function public.gf_on_report() from public, anon, authenticated;
drop trigger if exists gf_report_created on public.gf_reports;
create trigger gf_report_created after insert on public.gf_reports for each row execute function public.gf_on_report();

-- Signalements gardés 1 an, notifications envoyées gardées 30 jours
select cron.unschedule(jobid) from cron.job where jobname in ('gf-purge-signalements', 'gf-purge-notifications');
select cron.schedule('gf-purge-signalements', '23 4 * * *', $$delete from public.gf_reports where created_at < now() - interval '1 year'$$);
select cron.schedule('gf-purge-notifications', '29 4 * * *', $$delete from public.push_queue where sent_at < now() - interval '30 days'$$);
