-- The daily retention job also bounds growth of the minute quota table.
create or replace function public.purge_expired_all()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_deleted integer;
begin
  delete from public.purchases p using public.households h
  where p.household_id = h.id
    and p.purchased_on < (now() at time zone h.timezone)::date - 364;
  get diagnostics v_deleted = row_count;
  delete from public.api_rate_buckets
  where window_start < now() - interval '1 day';
  return v_deleted;
end;
$$;
