-- A client keeps one request ID while retrying an uncertain create response.
-- Existing rows have a null request ID; new API writes require one.
alter table public.purchases add column request_id uuid;
create unique index purchases_household_request_id_idx
  on public.purchases (household_id, request_id) where request_id is not null;

drop function public.create_purchase(uuid, text, text, date, integer);

create function public.create_purchase(
  p_household_id uuid,
  p_item_name text,
  p_item_normalized_name text,
  p_purchased_on date,
  p_price_minor integer,
  p_request_id uuid
) returns public.purchases language plpgsql security definer set search_path = '' as $$
declare
  v_household public.households;
  v_item_id uuid;
  v_purchase public.purchases;
  v_today date;
begin
  if p_request_id is null then
    raise exception 'REQUEST_ID_REQUIRED' using errcode = '22023';
  end if;
  select * into v_household from public.households
  where id = p_household_id for update;
  if not found then
    raise exception 'HOUSEHOLD_NOT_FOUND' using errcode = 'P0002';
  end if;

  select * into v_purchase from public.purchases
  where household_id = p_household_id and request_id = p_request_id;
  if found then
    if v_purchase.purchased_on = p_purchased_on
       and v_purchase.price_minor is not distinct from p_price_minor
       and exists (select 1 from public.items where id = v_purchase.item_id
         and household_id = p_household_id and normalized_name = p_item_normalized_name) then
      return v_purchase;
    end if;
    raise exception 'REQUEST_ID_REUSED' using errcode = '22023';
  end if;

  v_today := (now() at time zone v_household.timezone)::date;
  if p_purchased_on < v_today - 364 or p_purchased_on > v_today then
    raise exception 'PURCHASE_DATE_OUT_OF_RANGE' using errcode = '22008';
  end if;
  if char_length(p_item_name) not between 1 and 120
     or char_length(p_item_normalized_name) not between 1 and 120 then
    raise exception 'INVALID_ITEM_NAME' using errcode = '22023';
  end if;
  if (select count(*) from public.purchases where household_id = p_household_id) >= 5000 then
    raise exception 'PURCHASE_LIMIT_REACHED' using errcode = '54000';
  end if;

  select id into v_item_id from public.items
  where household_id = p_household_id and normalized_name = p_item_normalized_name;
  if v_item_id is null then
    if (select count(*) from public.items where household_id = p_household_id) >= 1000 then
      raise exception 'ITEM_LIMIT_REACHED' using errcode = '54000';
    end if;
    insert into public.items (household_id, display_name, normalized_name)
    values (p_household_id, p_item_name, p_item_normalized_name)
    on conflict (household_id, normalized_name) do nothing;
    select id into v_item_id from public.items
    where household_id = p_household_id and normalized_name = p_item_normalized_name;
  end if;

  insert into public.purchases (household_id, item_id, purchased_on, price_minor, request_id)
  values (p_household_id, v_item_id, p_purchased_on, p_price_minor, p_request_id)
  returning * into v_purchase;
  return v_purchase;
end;
$$;

revoke all on function public.create_purchase(uuid, text, text, date, integer, uuid)
  from public, anon, authenticated;
grant execute on function public.create_purchase(uuid, text, text, date, integer, uuid)
  to service_role;
