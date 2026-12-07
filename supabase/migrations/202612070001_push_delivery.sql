-- Atomic subscription reassignment and delivery leases. Only service_role may execute.
alter table public.notification_deliveries add column attempts integer not null default 0 check (attempts between 0 and 3);

create function public.register_push_subscription(
  p_household_id uuid, p_endpoint text, p_endpoint_hash text,
  p_p256dh text, p_auth_secret text, p_locale text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_locale not in ('en', 'zh-CN') or char_length(p_endpoint) > 2048 then
    raise exception 'invalid subscription' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_household_id::text, 0));
  -- Reassigning a device removes old deliveries and avoids cross-household sends.
  delete from public.push_subscriptions where endpoint_hash = p_endpoint_hash
    and household_id <> p_household_id;
  select id into v_id from public.push_subscriptions where endpoint_hash = p_endpoint_hash;
  if v_id is null then
    if (select count(*) from public.push_subscriptions where household_id = p_household_id) >= 20 then
      raise exception 'subscription limit' using errcode = '54000';
    end if;
    insert into public.push_subscriptions(household_id, endpoint, endpoint_hash, p256dh, auth_secret, locale)
    values(p_household_id, p_endpoint, p_endpoint_hash, p_p256dh, p_auth_secret, p_locale)
    returning id into v_id;
  else
    update public.push_subscriptions set endpoint = p_endpoint, p256dh = p_p256dh,
      auth_secret = p_auth_secret, locale = p_locale, last_seen_at = now() where id = v_id;
  end if;
  return v_id;
end;
$$;

create function public.claim_notification_delivery(
  p_household_id uuid, p_item_id uuid, p_subscription_id uuid, p_predicted_for date
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.notification_deliveries(household_id, item_id, subscription_id, predicted_for, status, attempts)
  values(p_household_id, p_item_id, p_subscription_id, p_predicted_for, 'pending', 1)
  on conflict(item_id, subscription_id, predicted_for) do update
    set status = 'pending', attempted_at = now(), attempts = public.notification_deliveries.attempts + 1
    where public.notification_deliveries.status <> 'sent'
      and public.notification_deliveries.attempts < 3
      and public.notification_deliveries.attempted_at < now() - interval '30 minutes'
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.register_push_subscription(uuid, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.claim_notification_delivery(uuid, uuid, uuid, date) from public, anon, authenticated;
grant execute on function public.register_push_subscription(uuid, text, text, text, text, text) to service_role;
grant execute on function public.claim_notification_delivery(uuid, uuid, uuid, date) to service_role;
