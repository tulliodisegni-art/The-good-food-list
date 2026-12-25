-- Cozy Spots : prévenir le propriétaire d'une nouvelle demande « Espace resto » (25/12/2026).
-- APPLIQUÉ le 25/12/2026 vers 11 h (oui de Tullio) dans les deux projets qui ont gf_venue_claims (Good Food et Jobello),
-- essayé dans une transaction annulée : 1 notification créée. Même principe que gf_on_report (moderation.sql).
create or replace function public.gf_on_venue_claim() returns trigger
language plpgsql security definer set search_path = public as $$
declare t uuid;
begin
  -- Limite : au-delà de 3 demandes du même compte en 24 h, plus de notification (anti-spam).
  if (select count(*) from gf_venue_claims c where c.user_id = new.user_id and c.created_at > now() - interval '1 day') > 3 then
    return new;
  end if;
  select user_id into t from gf_profiles where is_owner limit 1;
  if t is not null then
    insert into push_queue (user_id, app, key, kind, send_at, title, body, url)
    values (t, 'goodfood', 'resto:' || new.user_id || ':' || new.place_id || ':' || extract(epoch from new.created_at)::bigint, 'social', now(),
            'Nouvelle demande resto', 'À vérifier : ' || left(coalesce(nullif(new.place_name, ''), new.place_id), 80) || '.', '#accueil')
    on conflict do nothing;
  end if;
  return new;
end $$;
revoke all on function public.gf_on_venue_claim() from public, anon, authenticated;
drop trigger if exists gf_venue_claim_created on public.gf_venue_claims;
create trigger gf_venue_claim_created after insert on public.gf_venue_claims for each row execute function public.gf_on_venue_claim();
