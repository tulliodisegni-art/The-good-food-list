-- Page « Bons plans » (17/12/2026) : les offres des restos se lisent aussi SANS compte.
-- Seules les offres encore valables, sans l'identifiant de l'auteur. À lancer dans les 2 projets
-- (« Jobello » pour le site, « Good Food » pour l'appli des stores).
create or replace function public.gf_public_offers()
returns table (id bigint, place_id text, place_name text, text text, until date, photo text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select o.id, o.place_id, o.place_name, o.text, o.until, o.photo, o.created_at
  from public.gf_offers o
  where o.until is null or o.until >= current_date
  order by o.created_at desc
  limit 300;
$$;
revoke all on function public.gf_public_offers() from public;
grant execute on function public.gf_public_offers() to anon, authenticated;
