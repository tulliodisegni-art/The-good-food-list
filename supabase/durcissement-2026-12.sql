-- Audit du 04/12/2026 : deux petits verrous à poser (sans effet sur l'usage normal de l'appli).

-- A. Projet des comptes (celui de Jobello) : SQL Editor, puis « Run ».
--    La personne suivie peut seulement accepter une demande (changer le statut), pas réécrire qui la suit.
revoke update on public.gf_follows from authenticated;
grant update (status) on public.gf_follows to authenticated;
revoke execute on function public.gf_on_profile() from public, anon, authenticated;

-- B. Projet « Good Food » : SQL Editor, puis « Run ».
--    Les lectures par l'IA ne sont plus listables par n'importe qui : seulement pendant 15 minutes (l'appli attend 3 minutes au plus).
-- drop policy if exists "lecture par numero" on public.lectures;
-- create policy "lecture par numero" on public.lectures for select to anon, authenticated using (created_at > now() - interval '15 minutes');
-- revoke insert, update, delete, truncate on public.lectures from anon, authenticated;

-- C. Projet « Good Food » (relecture « comme un pirate », 13/12/2026) : SQL Editor, puis « Run ».
--    Les avis et les adresses partagées ne s'écrivent plus que par la fonction « publier » (compte obligatoire,
--    40 par jour). Avant, n'importe qui pouvait écrire directement dans ces tables avec la clé publique,
--    sans compte, et signer au nom de quelqu'un d'autre.
drop policy if exists "ajout avis" on public.avis;
drop policy if exists "ajout ajouts" on public.ajouts;
revoke insert, update, delete, truncate on public.avis from anon, authenticated;
revoke insert, update, delete, truncate on public.ajouts from anon, authenticated;
