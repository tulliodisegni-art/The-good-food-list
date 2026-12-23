-- Cozy Spots : aimer l'avis d'un ami et lui répondre. Projets Jobello (site) et Good Food (applis des stores).
-- Une conversation = un avis (owner + place_id) et la personne qui y répond (fan). Eux deux seulement la voient.

create table if not exists public.gf_coeurs (
  owner uuid not null references auth.users on delete cascade,
  place_id text not null check (char_length(place_id) between 1 and 200),
  fan uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner, place_id, fan), check (owner <> fan)
);
create table if not exists public.gf_reponses (
  id bigint generated always as identity primary key,
  owner uuid not null references auth.users on delete cascade,
  place_id text not null check (char_length(place_id) between 1 and 200),
  fan uuid not null references auth.users on delete cascade,
  author uuid not null default auth.uid() references auth.users on delete cascade,
  lieu text check (char_length(lieu) <= 80),
  texte text not null check (char_length(btrim(texte)) between 1 and 500),
  created_at timestamptz not null default now(),
  check (owner <> fan), check (author in (owner, fan))
);
create index if not exists gf_reponses_owner on public.gf_reponses (owner, created_at desc);
create index if not exists gf_reponses_fan on public.gf_reponses (fan, created_at desc);
create index if not exists gf_coeurs_fan on public.gf_coeurs (fan);
alter table public.gf_coeurs enable row level security;
alter table public.gf_reponses enable row level security;

-- le fan voit-il cet avis ? (les réponses sont réservées aux amis : pas aux abonnés d'un profil public)
create or replace function public.gf_voit_avis(p_owner uuid, p_place text, p_fan uuid, p_ami boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() in (p_owner, p_fan) and not gf_blocked_between(p_owner, p_fan)
    and exists (select 1 from gf_follows f where f.follower = p_fan and f.followee = p_owner and f.status = 'accepted' and not (p_ami and f.via_public))
    and exists (select 1 from gf_shared s where s.owner = p_owner and s.id = p_place);
$$;
revoke all on function public.gf_voit_avis(uuid, text, uuid, boolean) from public, anon;
grant execute on function public.gf_voit_avis(uuid, text, uuid, boolean) to authenticated;

drop policy if exists "coeurs lire" on public.gf_coeurs;
create policy "coeurs lire" on public.gf_coeurs for select to authenticated using (auth.uid() in (owner, fan) and not gf_blocked_between(owner, fan));
drop policy if exists "coeurs aimer" on public.gf_coeurs;
create policy "coeurs aimer" on public.gf_coeurs for insert to authenticated with check (fan = auth.uid() and gf_voit_avis(owner, place_id, fan, false));
drop policy if exists "coeurs retirer" on public.gf_coeurs;
create policy "coeurs retirer" on public.gf_coeurs for delete to authenticated using (fan = auth.uid());

drop policy if exists "reponses lire" on public.gf_reponses;
create policy "reponses lire" on public.gf_reponses for select to authenticated using (auth.uid() in (owner, fan) and not gf_blocked_between(owner, fan));
drop policy if exists "reponses ecrire" on public.gf_reponses;
create policy "reponses ecrire" on public.gf_reponses for insert to authenticated with check (author = auth.uid() and gf_voit_avis(owner, place_id, fan, true));
drop policy if exists "reponses effacer" on public.gf_reponses;
create policy "reponses effacer" on public.gf_reponses for delete to authenticated using (author = auth.uid());

revoke all on public.gf_coeurs, public.gf_reponses from anon, authenticated;
grant select, delete on public.gf_coeurs, public.gf_reponses to authenticated;
grant insert (owner, place_id) on public.gf_coeurs to authenticated;
grant insert (owner, place_id, fan, lieu, texte) on public.gf_reponses to authenticated;

create or replace function public.gf_on_reponse() returns trigger
language plpgsql security definer set search_path = public as $$
declare a uuid := case when new.author = new.owner then new.fan else new.owner end;
begin
  if (select count(*) from gf_reponses where author = new.author and created_at > now() - interval '1 hour') > 60 then raise exception 'trop de réponses, réessaie plus tard'; end if;
  insert into push_queue (user_id, app, key, kind, send_at, title, body, url)
  values (a, 'goodfood', 'reponse:' || new.id, 'amis', now(), gf_handle(new.author) || ' t''a répondu',
          coalesce(nullif(btrim(new.lieu), '') || ' : ', '') || left(new.texte, 140), './?avis=' || new.place_id)
  on conflict do nothing;
  return new;
end $$;
drop trigger if exists gf_reponse_push on public.gf_reponses;
create trigger gf_reponse_push after insert on public.gf_reponses for each row execute function public.gf_on_reponse();

create or replace function public.gf_on_coeur() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- une seule notification par avis et par ami, même s'il retire puis remet son cœur
  insert into push_queue (user_id, app, key, kind, send_at, title, body, url)
  values (new.owner, 'goodfood', 'coeur:' || new.fan || ':' || new.place_id, 'amis', now(), gf_handle(new.fan) || ' aime ton avis', 'Touche pour voir.', './?avis=' || new.place_id)
  on conflict do nothing;
  return new;
end $$;
drop trigger if exists gf_coeur_push on public.gf_coeurs;
create trigger gf_coeur_push after insert on public.gf_coeurs for each row execute function public.gf_on_coeur();

alter table public.gf_reports drop constraint if exists gf_reports_kind_check;
alter table public.gf_reports add constraint gf_reports_kind_check check (kind in ('membre', 'adresse', 'avis', 'offre', 'bonplan', 'photo', 'reponse'));
