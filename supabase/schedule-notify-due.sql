-- Run once in the hosted Supabase SQL editor after deploying notify-due and
-- creating Vault secrets named project_url and secret_key. Do not commit values.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'timetoshop-notify-due',
  '*/15 * * * *',
  $$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/notify-due',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'secret_key')
      ),
      body := '{}'::jsonb
    );
  $$
);

-- Re-enable an existing job that was paused while sender secrets were missing.
select cron.alter_job(job_id := jobid, active := true)
from cron.job
where jobname = 'timetoshop-notify-due' and not active;
