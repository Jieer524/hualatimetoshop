-- Run once on the hosted project after applying the retention migration.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('timetoshop-purge-expired', '15 1 * * *',
  $$select public.purge_expired_all();$$);
