-- Cozy Spots : suppression de compte et plafonds par adresse IP (24/12/2026).
-- À appliquer seulement avec l'accord de Tullio. Relançable sans risque.
-- Attention : chaque section vise une base précise. Les sections 1 et 2 vont sur « Jobello » (vvxkkqcmjrwytagbxdfg).

-- 1. (Jobello) Chacun peut LISTER son propre dossier du stockage « mj-public ». Sans ce droit, la liste revient vide et
--    la suppression de compte n'efface jamais ces fichiers. Le stockage est déjà public : on ne dévoile rien de plus.
drop policy if exists "mj_public_sel" on storage.objects;
create policy "mj_public_sel" on storage.objects for select to authenticated
  using (bucket_id = 'mj-public' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 2. (Jobello, là où sont les partenaires) Comptages des partenaires : l'adresse IP ne vient plus d'une valeur que le
--    visiteur peut écrire lui-même. Seule la lecture de l'adresse IP change (version de donnees-2026-12-23.sql).
create or replace function public.gf_compte(p_place text, p_type text) returns void
language plpgsql security definer set search_path = public as $$
declare j date := (now() at time zone 'Europe/Paris')::date; ip text; c int; h json;
begin
  if p_type not in ('fiche', 'offre', 'appel', 'resa', 'insta', 'trajet', 'offre_utilisee', 'offre_reservee') then return; end if;
  if not exists (select 1 from gf_partenaires where place_id = p_place and statut <> 'arrete') then return; end if;
  h := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  -- En-têtes posés par le serveur d'abord ; sinon la DERNIÈRE valeur de x-forwarded-for (la 1re est écrite par le visiteur).
  ip := coalesce(nullif(h ->> 'cf-connecting-ip', ''), nullif(h ->> 'x-real-ip', ''), nullif(trim(reverse(split_part(reverse(coalesce(h ->> 'x-forwarded-for', '')), ',', 1))), ''), '');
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

-- 3. (Good Food, lgccirvrgrghlczdabch) Aucun SQL : la fonction « publier » (à redéployer) efface les publications
--    avec la clé serveur.
