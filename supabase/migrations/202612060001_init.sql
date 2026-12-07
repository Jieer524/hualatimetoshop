-- TimeToShop Phase 2: shared household storage. A household name is deliberately
-- not an authentication secret. Browser roles receive no direct table access.

create table public.households (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(display_name) between 1 and 60),
  normalized_name text not null unique check (char_length(normalized_name) between 1 and 60),
  currency text not null default 'MYR' check (currency ~ '^[A-Z]{3}$'),
  timezone text not null default 'Asia/Kuala_Lumpur' check (char_length(timezone) between 1 and 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 120),
  normalized_name text not null check (char_length(normalized_name) between 1 and 120),
  alerts_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, normalized_name),
  unique (id, household_id)
);

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  item_id uuid not null,
  purchased_on date not null,
  price_minor integer check (price_minor between 0 and 1000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint purchases_item_household_fkey foreign key (item_id, household_id)
    references public.items(id, household_id) on delete restrict
);

create index purchases_household_date_idx on public.purchases (household_id, purchased_on desc);
create index purchases_item_date_idx on public.purchases (item_id, purchased_on desc);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  endpoint text not null,
  endpoint_hash text not null unique,
  p256dh text not null,
  auth_secret text not null,
  locale text not null default 'en' check (locale in ('en', 'zh-CN')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (id, household_id)
);

create index push_subscriptions_household_idx on public.push_subscriptions (household_id);

create table public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  item_id uuid not null,
  subscription_id uuid not null,
  predicted_for date not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempted_at timestamptz not null default now(),
  constraint notification_item_household_fkey foreign key (item_id, household_id)
    references public.items(id, household_id) on delete cascade,
  constraint notification_subscription_household_fkey foreign key (subscription_id, household_id)
    references public.push_subscriptions(id, household_id) on delete cascade,
  unique (item_id, subscription_id, predicted_for)
);

create index notification_deliveries_household_idx on public.notification_deliveries (household_id, predicted_for);

-- A modest fixed-window quota limits accidental loops and repeated writes.
-- It is not authentication: callers can choose a different household name.
create table public.api_rate_buckets (
  bucket_key text not null,
  window_start timestamptz not null,
  kind text not null check (kind in ('read', 'write')),
  hits integer not null check (hits > 0),
  primary key (bucket_key, window_start, kind)
);

create index api_rate_buckets_window_idx on public.api_rate_buckets (window_start);

create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger households_updated_at before update on public.households
  for each row execute function public.set_updated_at();
create trigger items_updated_at before update on public.items
  for each row execute function public.set_updated_at();
create trigger purchases_updated_at before update on public.purchases
  for each row execute function public.set_updated_at();

-- The API calls this with a controlled global key and a household-name key.
create function public.take_api_slot(p_bucket_key text, p_kind text, p_limit integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_hits integer;
begin
  if p_kind not in ('read', 'write') or p_limit not between 1 and 10000
     or char_length(p_bucket_key) not between 1 and 160 then
    return false;
  end if;

  insert into public.api_rate_buckets (bucket_key, window_start, kind, hits)
  values (p_bucket_key, date_trunc('minute', now()), p_kind, 1)
  on conflict (bucket_key, window_start, kind)
  do update set hits = public.api_rate_buckets.hits + 1
    where public.api_rate_buckets.hits < p_limit
  returning hits into v_hits;

  return v_hits is not null;
end;
$$;

create function public.open_household(p_display_name text, p_normalized_name text)
returns public.households language plpgsql security definer set search_path = '' as $$
declare
  v_household public.households;
begin
  if char_length(p_display_name) not between 1 and 60
     or char_length(p_normalized_name) not between 1 and 60 then
    raise exception 'INVALID_HOUSEHOLD_NAME' using errcode = '22023';
  end if;

  insert into public.households (display_name, normalized_name)
  values (p_display_name, p_normalized_name)
  on conflict (normalized_name) do nothing;

  select * into v_household from public.households
  where normalized_name = p_normalized_name;
  return v_household;
end;
$$;

create function public.create_purchase(
  p_household_id uuid,
  p_item_name text,
  p_item_normalized_name text,
  p_purchased_on date,
  p_price_minor integer
) returns public.purchases language plpgsql security definer set search_path = '' as $$
declare
  v_household public.households;
  v_item_id uuid;
  v_purchase public.purchases;
  v_today date;
begin
  select * into v_household from public.households
  where id = p_household_id for update;
  if not found then
    raise exception 'HOUSEHOLD_NOT_FOUND' using errcode = 'P0002';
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

  insert into public.purchases (household_id, item_id, purchased_on, price_minor)
  values (p_household_id, v_item_id, p_purchased_on, p_price_minor)
  returning * into v_purchase;
  return v_purchase;
end;
$$;

create function public.update_purchase(
  p_household_id uuid,
  p_purchase_id uuid,
  p_item_name text,
  p_item_normalized_name text,
  p_purchased_on date,
  p_price_minor integer
) returns public.purchases language plpgsql security definer set search_path = '' as $$
declare
  v_household public.households;
  v_item_id uuid;
  v_purchase public.purchases;
  v_today date;
begin
  select * into v_household from public.households
  where id = p_household_id for update;
  if not found then
    raise exception 'HOUSEHOLD_NOT_FOUND' using errcode = 'P0002';
  end if;
  perform 1 from public.purchases
  where id = p_purchase_id and household_id = p_household_id for update;
  if not found then
    raise exception 'PURCHASE_NOT_FOUND' using errcode = 'P0002';
  end if;

  v_today := (now() at time zone v_household.timezone)::date;
  if p_purchased_on < v_today - 364 or p_purchased_on > v_today then
    raise exception 'PURCHASE_DATE_OUT_OF_RANGE' using errcode = '22008';
  end if;
  if char_length(p_item_name) not between 1 and 120
     or char_length(p_item_normalized_name) not between 1 and 120 then
    raise exception 'INVALID_ITEM_NAME' using errcode = '22023';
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

  update public.purchases set item_id = v_item_id,
    purchased_on = p_purchased_on, price_minor = p_price_minor
  where id = p_purchase_id and household_id = p_household_id
  returning * into v_purchase;
  return v_purchase;
end;
$$;

-- Explicit grants and RLS: only the server's secret key can use these tables.
alter table public.households enable row level security;
alter table public.items enable row level security;
alter table public.purchases enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.notification_deliveries enable row level security;
alter table public.api_rate_buckets enable row level security;

revoke all on table public.households, public.items, public.purchases,
  public.push_subscriptions, public.notification_deliveries, public.api_rate_buckets
  from public, anon, authenticated;
grant select, insert, update, delete on table public.households, public.items,
  public.purchases, public.push_subscriptions, public.notification_deliveries,
  public.api_rate_buckets to service_role;

revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.take_api_slot(text, text, integer) from public, anon, authenticated;
revoke all on function public.open_household(text, text) from public, anon, authenticated;
revoke all on function public.create_purchase(uuid, text, text, date, integer) from public, anon, authenticated;
revoke all on function public.update_purchase(uuid, uuid, text, text, date, integer) from public, anon, authenticated;

grant execute on function public.take_api_slot(text, text, integer) to service_role;
grant execute on function public.open_household(text, text) to service_role;
grant execute on function public.create_purchase(uuid, text, text, date, integer) to service_role;
grant execute on function public.update_purchase(uuid, uuid, text, text, date, integer) to service_role;
