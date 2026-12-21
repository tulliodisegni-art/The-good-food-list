-- Compteur des plafonds par jour de la fonction « ia » de la base « Good Food » (lgccirvrgrghlczdabch).
-- Passé le 21/12/2026 (contrôle de sécurité) : la table n'existait pas dans cette base, donc la fonction n'avait aucun plafond.
-- Même code que dans la base Jobello. Personne ne lit la table : seule la fonction (clé service) appelle fn_quota_hit.
create table if not exists public.fn_quota (ip text not null, fn text not null, jour date not null default (now() at time zone 'utc')::date, n int not null default 0, primary key (ip, fn, jour));
alter table public.fn_quota enable row level security;
revoke all on public.fn_quota from anon, authenticated;
create or replace function public.fn_quota_hit(p_ip text, p_fn text, p_max integer) returns boolean language plpgsql security definer set search_path to 'public' as $$
declare v int;
begin
  delete from fn_quota where jour < (now() at time zone 'utc')::date - 2;
  insert into fn_quota (ip, fn) values (left(coalesce(p_ip,'?'),64), left(p_fn,20))
  on conflict (ip, fn, jour) do update set n = fn_quota.n + 1
  returning n into v;
  return v < p_max;
end $$;
revoke all on function public.fn_quota_hit(text, text, integer) from public, anon, authenticated;
grant execute on function public.fn_quota_hit(text, text, integer) to service_role;
