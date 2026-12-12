-- Run once in the Supabase SQL editor AFTER deploying the function.
-- Replace <PROJECT_REF> and <CRON_SECRET> (same value as the function secret CRON_SECRET).
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('chanili-push-every-2-min', '*/2 * * * *', $$
  select net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/chanili-push?action=cron',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron-secret', '<CRON_SECRET>'),
    body := '{}'::jsonb);
$$);
