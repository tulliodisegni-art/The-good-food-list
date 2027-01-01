-- Passe du 01/01/2027. Projet Supabase « Good Food » (lgccirvrgrghlczdabch) seulement : appli des stores.
-- Enregistrer un téléphone pour les notifications : seulement un vrai jeton Apple ou Google, de taille normale, et 10 téléphones
-- au plus par compte (le plus ancien laisse sa place). Avant, un compte pouvait enregistrer des centaines d'adresses quelconques,
-- et les notifications des autres partaient en retard ou pas du tout.
create or replace function public.push_register(p_app text, p_endpoint text, p_sub jsonb, p_prefs jsonb, p_appareil text default null) returns void
language plpgsql security definer set search_path = public as $$
declare t text := p_sub->>'type'; jeton text := p_sub->>'token';
begin
  if auth.uid() is null then raise exception 'connexion nécessaire'; end if;
  if p_app is distinct from 'goodfood' or t is null or t not in ('apns', 'fcm') or jeton is null
     or length(jeton) not between 20 and 1000 or jeton !~ '^[A-Za-z0-9:_-]+$'
     or p_endpoint is distinct from (case t when 'apns' then 'ios:' else 'android:' end) || jeton then
    raise exception 'téléphone non reconnu';
  end if;
  insert into push_subs (endpoint, user_id, app, sub, prefs, appareil)
  values (p_endpoint, auth.uid(), p_app, jsonb_build_object('type', t, 'token', jeton),
    case when jsonb_typeof(p_prefs) = 'object' and octet_length(p_prefs::text) <= 2000 then p_prefs else '{}'::jsonb end, left(p_appareil, 40))
  on conflict (endpoint) do update set user_id = auth.uid(), app = excluded.app, sub = excluded.sub, prefs = excluded.prefs,
    appareil = coalesce(excluded.appareil, push_subs.appareil), updated_at = now();
  delete from push_subs where user_id = auth.uid() and app = p_app and endpoint <> p_endpoint
    and endpoint not in (select endpoint from push_subs where user_id = auth.uid() and app = p_app and endpoint <> p_endpoint order by updated_at desc limit 9);
end $$;
revoke all on function public.push_register(text, text, jsonb, jsonb, text) from public, anon;
grant execute on function public.push_register(text, text, jsonb, jsonb, text) to authenticated;
