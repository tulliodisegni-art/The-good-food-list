-- Seul un texte nouveau ou modifié est contrôlé : une ligne ancienne ne bloque pas les autres modifications.
-- Même liste de mots que moderation.js (sans le 2e passage chiffres / lettres répétées de l'appli).
-- Cozy Spots : filtre de mots côté base (24/12/2026), à part de securite-2026-12-24.sql, avec sa propre demande d'accord. NON APPLIQUÉ.

-- 4. (2 bases) Filtre de mots choquants côté base (règle Apple 1.2), en plus de celui de l'appli (moderation.js),
--    qu'on peut contourner. Même liste. Pseudo, nom, présentation, réponses et offres : refusés avec un message.
--    Avis partagés avec les amis (gf_shared) : le commentaire ou le bon plan choquant est retiré, le reste passe
--    (sinon un seul mot bloquerait toute la synchro de la personne).
-- Sans l'extension unaccent : on retire les accents les plus courants à la main.
create or replace function public.unaccent_simple(t text) returns text
language sql immutable set search_path = public as $$
  select translate(t, 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝ', 'aaaaaaceeeeiiiinooooouuuuyyAAAAAACEEEEIIIINOOOOOUUUUY')
$$;
create or replace function public.gf_texte_propre(t text) returns boolean
language sql immutable set search_path = public as $$
  select t is null or not (
    lower(unaccent_simple(t)) ~ ('(^|[^a-z])(' || array_to_string(array[
      'connards?','connasses?','conasse','salopes?','salopard','salauds?','putes?','putain[^a-z]+de[^a-z]+ta','fils[^a-z]+de[^a-z]+pute',
      'fdp','ntm','nique[^a-z]+(ta|ton|sa)','encule(s|e)?','enfoire','trou[^a-z]+du[^a-z]+cul','ta[^a-z]+gueule','pedes?','gouines?',
      'negres?','negresse','bougnoules?','youpins?','youtre','chinetoques?','sale[^a-z]+(arabe|juif|juive|noir|noire)',
      'fuck[^a-z]+you','fucker','motherfucker','assholes?','bitch(es)?','cunts?','whore','slut','niggers?','nigga','faggots?','kike','heil[^a-z]+hitler'
    ], '|') || ')([^a-z]|$)')
  )
$$;
create or replace function public.gf_garde_mots() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_table_name = 'gf_profiles' then
    if not ((tg_op = 'UPDATE' and new.handle is not distinct from old.handle or gf_texte_propre(new.handle))
        and (tg_op = 'UPDATE' and new.name is not distinct from old.name or gf_texte_propre(new.name))
        and (tg_op = 'UPDATE' and new.bio is not distinct from old.bio or gf_texte_propre(new.bio))) then
      raise exception 'Ce texte contient un mot qui n''est pas accepté' using errcode = 'check_violation'; end if;
  elsif tg_table_name = 'gf_reponses' then
    if (tg_op = 'INSERT' or new.texte is distinct from old.texte) and not gf_texte_propre(new.texte) then raise exception 'Ce texte contient un mot qui n''est pas accepté' using errcode = 'check_violation'; end if;
  elsif tg_table_name = 'gf_offers' then
    if (tg_op = 'INSERT' or new.text is distinct from old.text) and not gf_texte_propre(new.text) then raise exception 'Ce texte contient un mot qui n''est pas accepté' using errcode = 'check_violation'; end if;
  elsif tg_table_name = 'gf_shared' then
    if not gf_texte_propre(new.data ->> 'comment') then new.data := new.data - 'comment'; end if;
    if not gf_texte_propre(new.data #>> '{deal,t}') then new.data := new.data - 'deal'; end if;
  end if;
  return new;
end $$;
drop trigger if exists gf_garde_mots on public.gf_profiles;
create trigger gf_garde_mots before insert or update on public.gf_profiles for each row execute function gf_garde_mots();
drop trigger if exists gf_garde_mots on public.gf_reponses;
create trigger gf_garde_mots before insert or update on public.gf_reponses for each row execute function gf_garde_mots();
drop trigger if exists gf_garde_mots on public.gf_offers;
create trigger gf_garde_mots before insert or update on public.gf_offers for each row execute function gf_garde_mots();
drop trigger if exists gf_garde_mots on public.gf_shared;
create trigger gf_garde_mots before insert or update on public.gf_shared for each row execute function gf_garde_mots();
