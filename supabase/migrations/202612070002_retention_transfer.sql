-- Portable source IDs stay scoped to the destination household. Database IDs
-- remain unique even when a backup is copied into a second household.
alter table public.items add column import_source_id uuid;
alter table public.purchases add column import_source_id uuid;
create unique index items_household_import_source_idx on public.items(household_id, import_source_id) where import_source_id is not null;
create unique index purchases_household_import_source_idx on public.purchases(household_id, import_source_id) where import_source_id is not null;

create function public.purge_household_expired(p_household_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_deleted integer;
begin
  delete from public.purchases p using public.households h
  where p.household_id = h.id and h.id = p_household_id
    and p.purchased_on < (now() at time zone h.timezone)::date - 364;
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

create function public.purge_expired_all()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_deleted integer;
begin
  delete from public.purchases p using public.households h
  where p.household_id = h.id
    and p.purchased_on < (now() at time zone h.timezone)::date - 364;
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

create function public.import_household_rows(
  p_household_id uuid, p_items jsonb, p_purchases jsonb,
  p_include_likely boolean, p_source_is_json boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_household public.households;
  v_item jsonb;
  v_purchase jsonb;
  v_source_id uuid;
  v_item_id uuid;
  v_item_map jsonb := '{}'::jsonb;
  v_oldest date;
  v_today date;
  v_date date;
  v_price integer;
  v_name text;
  v_normalized text;
  v_existing public.purchases;
  v_added_items integer := 0;
  v_added_purchases integer := 0;
  v_exact integer := 0;
  v_likely integer := 0;
  v_expired integer := 0;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_typeof(p_purchases) <> 'array'
     or jsonb_array_length(p_items) > 1000 or jsonb_array_length(p_purchases) > 5000 then
    raise exception 'INVALID_IMPORT_SIZE' using errcode = '22023';
  end if;
  select * into v_household from public.households where id = p_household_id for update;
  if not found then raise exception 'HOUSEHOLD_NOT_FOUND' using errcode = 'P0002'; end if;
  v_today := (now() at time zone v_household.timezone)::date;
  v_oldest := v_today - 364;
  perform public.purge_household_expired(p_household_id);

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_source_id := (v_item->>'id')::uuid;
    v_name := v_item->>'name';
    v_normalized := v_item->>'normalizedName';
    if char_length(v_name) not between 1 and 120 or char_length(v_normalized) not between 1 and 120
       or jsonb_typeof(v_item->'alertsEnabled') <> 'boolean' then
      raise exception 'INVALID_ITEM' using errcode = '22023';
    end if;
    select id into v_item_id from public.items where household_id = p_household_id and normalized_name = v_normalized;
    if v_item_id is null then
      if (select count(*) from public.items where household_id = p_household_id) >= 1000 then
        raise exception 'ITEM_LIMIT_REACHED' using errcode = '54000';
      end if;
      insert into public.items(household_id, display_name, normalized_name, alerts_enabled, import_source_id)
      values(p_household_id, v_name, v_normalized, (v_item->>'alertsEnabled')::boolean,
        case when p_source_is_json then v_source_id else null end)
      returning id into v_item_id;
      v_added_items := v_added_items + 1;
    end if;
    v_item_map := v_item_map || jsonb_build_object(v_source_id::text, v_item_id::text);
  end loop;

  for v_purchase in select value from jsonb_array_elements(p_purchases) loop
    v_source_id := (v_purchase->>'id')::uuid;
    v_item_id := (v_item_map->>(v_purchase->>'itemId'))::uuid;
    v_date := (v_purchase->>'purchasedOn')::date;
    v_price := (v_purchase->>'priceMinor')::integer;
    if v_item_id is null or v_date is null or v_date > v_today
       or (v_price is not null and v_price not between 0 and 1000000000) then
      raise exception 'INVALID_PURCHASE' using errcode = '22023';
    end if;
    if v_date < v_oldest then v_expired := v_expired + 1; continue; end if;

    if p_source_is_json then
      select p.* into v_existing from public.purchases p
      where p.household_id = p_household_id and (p.id = v_source_id or p.import_source_id = v_source_id);
      if found then
        if v_existing.item_id <> v_item_id or v_existing.purchased_on <> v_date
           or v_existing.price_minor is distinct from v_price then
          raise exception 'IMPORT_ID_CONFLICT' using errcode = '22023';
        end if;
        v_exact := v_exact + 1;
        continue;
      end if;
    end if;

    if exists(select 1 from public.purchases p where p.household_id = p_household_id
      and p.item_id = v_item_id and p.purchased_on = v_date and p.price_minor is not distinct from v_price) then
      v_likely := v_likely + 1;
      if not p_include_likely then continue; end if;
    end if;
    if (select count(*) from public.purchases where household_id = p_household_id) >= 5000 then
      raise exception 'PURCHASE_LIMIT_REACHED' using errcode = '54000';
    end if;
    insert into public.purchases(household_id, item_id, purchased_on, price_minor, import_source_id)
    values(p_household_id, v_item_id, v_date, v_price,
      case when p_source_is_json then v_source_id else null end);
    v_added_purchases := v_added_purchases + 1;
  end loop;

  return jsonb_build_object('addedItems', v_added_items, 'addedPurchases', v_added_purchases,
    'exactDuplicates', v_exact, 'likelyDuplicates', v_likely, 'expired', v_expired);
end;
$$;

revoke all on function public.purge_household_expired(uuid) from public, anon, authenticated;
revoke all on function public.purge_expired_all() from public, anon, authenticated;
revoke all on function public.import_household_rows(uuid, jsonb, jsonb, boolean, boolean) from public, anon, authenticated;
grant execute on function public.purge_household_expired(uuid) to service_role;
grant execute on function public.import_household_rows(uuid, jsonb, jsonb, boolean, boolean) to service_role;
