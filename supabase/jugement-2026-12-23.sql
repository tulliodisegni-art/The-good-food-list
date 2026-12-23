-- ⚠ Une partie de ce fichier a été remplacée par donnees-2026-12-23.sql (suivi en retour, notifications, nom affiché) : relancer ce fichier, puis donnees-2026-12-23.sql en dernier.
-- Corrections du jugement de Cozy Spots (23/12/2026), à lancer sur les DEUX bases (Jobello pour le site, Good Food pour l'appli).
-- Peut se relancer sans risque. Les mêmes blocs sont aussi dans amis-offres.sql et influenceurs.sql.

-- 1. Photos (dossier gf-photos) : chacun peut lister ses propres fichiers. Sans ça, Supabase refusait en silence
--    « Retirer l'image » et l'effacement des photos à la suppression du compte.
drop policy if exists "gf photos mes fichiers" on storage.objects;
create policy "gf photos mes fichiers" on storage.objects for select to authenticated
  using (bucket_id = 'gf-photos' and ((storage.foldername(name))[1] = auth.uid()::text or public.gf_is_owner()));

-- 2. Le compte propriétaire n'est plus accepté tout seul quand il suit un membre (chaque membre le suit d'office).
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
