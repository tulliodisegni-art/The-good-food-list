-- Passe de sécurité du 30/12/2026. Projet Supabase « Good Food » (lgccirvrgrghlczdabch) seulement.

-- 1) gf_appareil_debut : appelable sans compte et sans limite, un script pouvait remplir la table. 40 appels par adresse IP et
--    par jour (compteur gf_gphoto_ip, déjà vidé tout seul) ; au-delà : null, l'appli garde alors sa date locale.
--    Le ménage ne parcourt plus la table à chaque appel.
create or replace function public.gf_appareil_debut(p_empreinte text)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare d timestamptz; j date := (now() at time zone 'Europe/Paris')::date; h json; ip text; c int;
begin
  if p_empreinte is null or p_empreinte !~ '^[0-9a-f]{64}$' then return null; end if;
  h := coalesce(current_setting('request.headers', true), '{}')::json;
  ip := coalesce(nullif(h ->> 'cf-connecting-ip', ''), nullif(trim(reverse(split_part(reverse(coalesce(h ->> 'x-forwarded-for', '')), ',', 1))), ''));
  if ip is not null then
    insert into gf_gphoto_ip as v (jour, cle, n) values (j, md5(j::text || '|appareil|' || ip), 1)
    on conflict (jour, cle) do update set n = v.n + 1 returning n into c;
    if c > 40 then return null; end if;
  end if;
  insert into public.gf_appareils (empreinte) values (p_empreinte)
    on conflict (empreinte) do update set vu_le = now()
    returning premier_le into d;
  if random() < 0.01 then delete from public.gf_appareils where vu_le < now() - interval '3 years'; end if;
  return d;
end $$;
revoke execute on function public.gf_appareil_debut(text) from public;
grant execute on function public.gf_appareil_debut(text) to anon, authenticated;

-- 2) Lectures IA : l'appli passe par gf_lecture(id) depuis le 24/12 ; la lecture directe de toute la table n'est plus utile.
drop policy if exists "lecture par numero" on public.lectures;
