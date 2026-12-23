-- ⚠ Une partie de ce fichier a été remplacée par donnees-2026-12-23.sql (suivi en retour, notifications, nom affiché) : relancer ce fichier, puis donnees-2026-12-23.sql en dernier.
-- Cozy Spots : photos des amis, Espace resto (le resto réclame sa fiche, le propriétaire valide) et offres des restos.
-- À coller dans les DEUX projets Supabase (SQL Editor, puis « Run ») :
--   * vvxkkqcmjrwytagbxdfg (comptes de l'appli web)
--   * lgccirvrgrghlczdabch (« Good Food », comptes de l'appli des stores)
-- Sans effet sur les tables déjà là. On peut le relancer sans risque.

-- Qui est le propriétaire de l'appli (Tullio) : reconnu par son profil.
create or replace function public.gf_is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from gf_profiles where user_id = auth.uid() and is_owner);
$$;
grant execute on function public.gf_is_owner() to authenticated;

-- 1. Photos prises par les membres et par les restos : dossier « gf-photos », chacun écrit dans le sien.
--    Lecture publique (noms de fichiers impossibles à deviner, la liste des photos n'est donnée qu'aux amis).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gf-photos', 'gf-photos', true, 3145728, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "gf photos ajout" on storage.objects;
create policy "gf photos ajout" on storage.objects for insert to authenticated
  with check (bucket_id = 'gf-photos' and (storage.foldername(name))[1] = auth.uid()::text);
-- Voir ses propres fichiers : Supabase en a besoin pour lister et pour effacer (« Retirer l'image », suppression du compte).
drop policy if exists "gf photos mes fichiers" on storage.objects;
create policy "gf photos mes fichiers" on storage.objects for select to authenticated
  using (bucket_id = 'gf-photos' and ((storage.foldername(name))[1] = auth.uid()::text or public.gf_is_owner()));
drop policy if exists "gf photos retrait" on storage.objects;
create policy "gf photos retrait" on storage.objects for delete to authenticated
  using (bucket_id = 'gf-photos' and ((storage.foldername(name))[1] = auth.uid()::text or public.gf_is_owner()));

-- 2. Espace resto : un restaurant demande à gérer sa fiche ; le propriétaire vérifie (appel, e-mail pro) puis valide.
create table if not exists public.gf_venue_claims (
  place_id text not null,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  place_name text not null default '',
  contact text not null default '' check (char_length(contact) <= 200),
  role text not null default '' check (char_length(role) <= 80),
  status text not null default 'pending' check (status in ('pending', 'approved')),
  created_at timestamptz not null default now(),
  primary key (place_id, user_id)
);
alter table public.gf_venue_claims enable row level security;
drop policy if exists "mes demandes resto" on public.gf_venue_claims;
create policy "mes demandes resto" on public.gf_venue_claims for select to authenticated using (user_id = auth.uid() or public.gf_is_owner());
drop policy if exists "demander une fiche" on public.gf_venue_claims;
create policy "demander une fiche" on public.gf_venue_claims for insert to authenticated with check (user_id = auth.uid() and status = 'pending');
drop policy if exists "valider une fiche" on public.gf_venue_claims;
create policy "valider une fiche" on public.gf_venue_claims for update to authenticated using (public.gf_is_owner()) with check (public.gf_is_owner());
drop policy if exists "retirer une demande" on public.gf_venue_claims;
create policy "retirer une demande" on public.gf_venue_claims for delete to authenticated using (user_id = auth.uid() or public.gf_is_owner());
revoke all on public.gf_venue_claims from anon;
grant select, insert, delete on public.gf_venue_claims to authenticated;
grant update (status) on public.gf_venue_claims to authenticated;

-- 3. Offres et bons plans publiés par les restos validés (et par le propriétaire). Visibles par tous les membres.
create table if not exists public.gf_offers (
  id bigint generated always as identity primary key,
  place_id text not null,
  place_name text not null default '',
  author uuid not null default auth.uid() references auth.users on delete cascade,
  text text not null check (char_length(text) between 3 and 300),
  until date,
  photo text check (photo is null or char_length(photo) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists gf_offers_place on public.gf_offers (place_id);
alter table public.gf_offers enable row level security;
drop policy if exists "offres lisibles" on public.gf_offers;
create policy "offres lisibles" on public.gf_offers for select to authenticated using (until is null or until >= current_date or author = auth.uid());
drop policy if exists "publier une offre" on public.gf_offers;
create policy "publier une offre" on public.gf_offers for insert to authenticated with check (
  author = auth.uid() and (public.gf_is_owner() or exists (
    select 1 from public.gf_venue_claims c where c.place_id = gf_offers.place_id and c.user_id = auth.uid() and c.status = 'approved')));
drop policy if exists "retirer une offre" on public.gf_offers;
create policy "retirer une offre" on public.gf_offers for delete to authenticated using (author = auth.uid() or public.gf_is_owner());
revoke all on public.gf_offers from anon;
grant select, insert, delete on public.gf_offers to authenticated;

-- 4. Accord du resto pour afficher les photos de sa fiche (photos trouvées sur internet : Google Maps, TripAdvisor, son site…).
--    Sans cet accord, l'appli des stores les masque. Seul un resto validé pour cette fiche (ou le propriétaire) peut le donner.
create table if not exists public.gf_photo_consent (
  place_id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.gf_photo_consent enable row level security;
drop policy if exists "accords lisibles" on public.gf_photo_consent;
create policy "accords lisibles" on public.gf_photo_consent for select to authenticated using (true);
drop policy if exists "donner son accord" on public.gf_photo_consent;
create policy "donner son accord" on public.gf_photo_consent for insert to authenticated with check (
  user_id = auth.uid() and (public.gf_is_owner() or exists (
    select 1 from public.gf_venue_claims c where c.place_id = gf_photo_consent.place_id and c.user_id = auth.uid() and c.status = 'approved')));
drop policy if exists "retirer son accord" on public.gf_photo_consent;
create policy "retirer son accord" on public.gf_photo_consent for delete to authenticated using (user_id = auth.uid() or public.gf_is_owner() or exists (
    select 1 from public.gf_venue_claims c where c.place_id = gf_photo_consent.place_id and c.user_id = auth.uid() and c.status = 'approved'));
revoke all on public.gf_photo_consent from anon;
grant select, insert, delete on public.gf_photo_consent to authenticated;

-- 5. Suivre en retour quelqu'un qui nous suit déjà : accepté tout de suite (il a déjà choisi d'être ami).
--    Corrige aussi les demandes restées « en attente » dans ce cas.
-- Version à jour (via_public des influenceurs, exception du compte propriétaire, 23/12/2026) : la même que influenceurs.sql.
create or replace function public.gf_follow_mutual() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then new.via_public := old.via_public; return new; end if;
  new.via_public := false;
  if new.status = 'pending' then
    if exists (select 1 from gf_follows b where b.follower = new.followee and b.followee = new.follower and b.status = 'accepted' and not b.via_public)
       and not exists (select 1 from gf_profiles o where o.user_id = new.follower and o.is_owner) then
      new.status := 'accepted';
    elsif exists (select 1 from gf_profiles p where p.user_id = new.followee and p.public_status = 'oui') then
      new.status := 'accepted'; new.via_public := true;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.gf_follow_mutual() from public, anon, authenticated;
drop trigger if exists gf_follow_mutual on public.gf_follows;
create trigger gf_follow_mutual before insert on public.gf_follows for each row execute function public.gf_follow_mutual();
drop policy if exists "demander" on public.gf_follows;
create policy "demander" on public.gf_follows for insert to authenticated with check (
  follower = auth.uid() and not public.gf_blocked_between(auth.uid(), followee) and (status = 'pending' or exists (
    select 1 from public.gf_follows b where b.follower = gf_follows.followee and b.followee = auth.uid() and b.status = 'accepted')));
update public.gf_follows a set status = 'accepted'
where a.status = 'pending' and exists (select 1 from public.gf_follows b where b.follower = a.followee and b.followee = a.follower and b.status = 'accepted');
