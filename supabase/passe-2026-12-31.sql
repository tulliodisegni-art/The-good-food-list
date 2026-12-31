-- Passe du 31/12/2026. Projet Supabase « Good Food » (lgccirvrgrghlczdabch) seulement.
-- Une adresse retirée ou masquée dans les 10 minutes qui suivent l'ajout : la notification aux amis n'est plus envoyée.
-- (Un message groupé « a ajouté plusieurs adresses » reste, sauf si la personne ne partage plus rien du tout.)
create or replace function public.gf_push_shared_retrait() returns trigger
language plpgsql security definer set search_path = public as $$
declare fin text := ' a ajouté ' || left(coalesce(old.data->'place'->>'name', old.data->>'name', 'une adresse'), 80) || '.';
begin
  delete from push_queue q
  where q.app = 'goodfood' and q.sent_at is null and starts_with(q.key, 'ajout:' || old.owner || ':')
    and (right(q.body, length(fin)) = fin or not exists (select 1 from gf_shared s where s.owner = old.owner));
  return old;
end $$;
revoke all on function public.gf_push_shared_retrait() from public, anon, authenticated;
drop trigger if exists gf_push_shared_retrait on public.gf_shared;
create trigger gf_push_shared_retrait after delete on public.gf_shared for each row execute function public.gf_push_shared_retrait();
