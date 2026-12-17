-- Projet Supabase « Good Food » (appli Cozy Spots des stores) : réveil de la fonction « notifications ».
-- Installé le 17/12/2026 (la fonction supabase/functions/notifications y est déployée, sans « Verify JWT »).
-- Chaque minute, s'il y a quelque chose à envoyer, pg_cron appelle la fonction, qui envoie aux téléphones inscrits.
-- iPhone : il faut les secrets APNS_KEY, APNS_KEY_ID, APNS_TEAM_ID, APNS_TOPIC (fr.officinadisegni.goodfood) dans
-- Supabase › Edge Functions › Secrets. Android : FCM_SERVICE_ACCOUNT (plus tard). Sans eux, les envois sont sautés.
create extension if not exists pg_net with schema extensions;
do $$ begin perform cron.unschedule('notifications'); exception when others then null; end $$;
select cron.schedule('notifications', '* * * * *', $cron$
  select net.http_post(
    url := 'https://lgccirvrgrghlczdabch.supabase.co/functions/v1/notifications',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron', (select cron_secret from public.push_config where id = 1)),
    body := '{}'::jsonb)
  where exists (select 1 from public.push_queue where sent_at is null and send_at <= now())
     or (select vapid_public from public.push_config where id = 1) is null; -- crée les clés d'envoi au premier passage
$cron$);
