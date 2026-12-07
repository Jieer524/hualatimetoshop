import { createClient } from '@supabase/supabase-js';
import {
  householdOperationSchema,
  householdToday,
  normalizeLookupName,
  subtractCalendarDays,
  type HouseholdOperation,
} from '../_shared/validation.ts';
import { predictItemPurchase, type ItemPrediction, type PredictionPurchase } from '../_shared/prediction.ts';
import { allowedPushEndpoint, endpointHash } from '../_shared/push.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, apikey',
  'Cache-Control': 'no-store',
};
const maxBodyBytes = 2_500_000;
const pageSize = 1_000;

class ApiFailure extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

function secretKey(): string {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keys) {
    const key = (JSON.parse(keys) as Record<string, string>).default;
    if (key) return key;
  }
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  throw new Error('Supabase server secret is unavailable');
}

const url = Deno.env.get('SUPABASE_URL');
if (!url) throw new Error('Supabase URL is unavailable');
const db = createClient(url, secretKey(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function readBoundedBody(request: Request): Promise<unknown> {
  const declaredSize = Number(request.headers.get('content-length'));
  if (declaredSize > maxBodyBytes) {
    throw new ApiFailure(413, 'payload_too_large', 'Request body is too large');
  }
  if (!request.body) {
    throw new ApiFailure(400, 'invalid_json', 'A JSON body is required');
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBodyBytes) {
        await reader.cancel();
        throw new ApiFailure(413, 'payload_too_large', 'Request body is too large');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new ApiFailure(400, 'invalid_json', 'Request body must be valid JSON');
  }
}

function databaseFailure(error: { code?: string; message: string }): never {
  if (error.code === 'P0002') throw new ApiFailure(404, 'not_found', 'Record was not found');
  if (error.code === '22008') throw new ApiFailure(400, 'date_out_of_range', 'Purchase date is outside the retention window');
  if (error.code === '22023' || error.code === '23514' || error.code === '22P02' || error.code === '23505') {
    throw new ApiFailure(400, 'invalid_input', 'Input does not meet the data rules');
  }
  if (error.code === '54000') throw new ApiFailure(429, 'household_limit', 'Household record limit reached');
  console.error('TimeToShop database operation failed', error.code, error.message);
  throw new ApiFailure(503, 'database_unavailable', 'The household service is unavailable');
}

async function takeRateSlot(key: string, kind: 'read' | 'write', limit: number) {
  const { data, error } = await db.rpc('take_api_slot', {
    p_bucket_key: key,
    p_kind: kind,
    p_limit: limit,
  });
  if (error) databaseFailure(error);
  if (!data) throw new ApiFailure(429, 'rate_limited', 'Too many requests; try again shortly');
}

async function limitRequest(operation: HouseholdOperation, normalizedName: string) {
  const kind = operation.operation === 'snapshot' ? 'read' : 'write';
  await takeRateSlot('global', kind, kind === 'read' ? 3_000 : 300);
  await takeRateSlot(`household:${normalizedName}`, kind, kind === 'read' ? 120 : 30);
}

interface HouseholdRow {
  id: string;
  display_name: string;
  normalized_name: string;
  currency: string;
  timezone: string;
}

async function findHousehold(normalizedName: string): Promise<HouseholdRow> {
  const { data, error } = await db.from('households')
    .select('id,display_name,normalized_name,currency,timezone')
    .eq('normalized_name', normalizedName)
    .maybeSingle();
  if (error) databaseFailure(error);
  if (!data) throw new ApiFailure(404, 'household_not_found', 'Household was not found');
  return data;
}

async function openHousehold(displayName: string, normalizedName: string): Promise<HouseholdRow> {
  const { data, error } = await db.rpc('open_household', {
    p_display_name: displayName,
    p_normalized_name: normalizedName,
  }).single();
  if (error) databaseFailure(error);
  if (!data) throw new ApiFailure(503, 'database_unavailable', 'The household service is unavailable');
  return data;
}

async function snapshot(household: HouseholdRow) {
  const today = householdToday(household.timezone);
  const oldest = subtractCalendarDays(today, 364);
  const { data: itemRows, error: itemError } = await db.from('items')
    .select('id,household_id,display_name,alerts_enabled,import_source_id')
    .eq('household_id', household.id)
    .order('display_name')
    .limit(1_000);
  if (itemError) databaseFailure(itemError);

  const purchaseRows: Array<{
    id: string;
    household_id: string;
    item_id: string;
    purchased_on: string;
    price_minor: number | null;
    created_at: string;
    import_source_id: string | null;
  }> = [];
  for (let start = 0; start < 5_000; start += pageSize) {
    const { data, error } = await db.from('purchases')
      .select('id,household_id,item_id,purchased_on,price_minor,created_at,import_source_id')
      .eq('household_id', household.id)
      .gte('purchased_on', oldest)
      .lte('purchased_on', today)
      .order('purchased_on', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(start, start + pageSize - 1);
    if (error) databaseFailure(error);
    purchaseRows.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }

  const byItem = new Map<string, PredictionPurchase[]>();
  for (const purchase of purchaseRows) {
    const list = byItem.get(purchase.item_id) ?? [];
    list.push({ purchasedOn: purchase.purchased_on, priceMinor: purchase.price_minor, recordedAt: purchase.created_at });
    byItem.set(purchase.item_id, list);
  }
  const predictions = new Map<string, ItemPrediction>();
  const items = (itemRows ?? []).map((item) => {
    const prediction = predictItemPurchase(byItem.get(item.id) ?? [], today);
    predictions.set(item.id, prediction);
    return {
      id: item.id,
      sourceId: item.import_source_id,
      householdId: item.household_id,
      name: item.display_name,
      alertsEnabled: item.alerts_enabled,
      nextPurchaseDate: prediction.nextPurchaseDate,
      predictionConfidence: prediction.predictionConfidence,
    };
  });
  const dueItems = items.flatMap((item) => {
    const predictedFor = item.nextPurchaseDate;
    if (!predictedFor || predictedFor > today) return [];
    return [{ item, predictedFor, lastRecordedPriceMinor: predictions.get(item.id)?.lastRecordedPriceMinor ?? null }];
  }).sort((a, b) => a.predictedFor.localeCompare(b.predictedFor) || a.item.name.localeCompare(b.item.name));

  return {
    household: {
      id: household.id,
      name: household.display_name,
      currency: household.currency,
      timezone: household.timezone,
    },
    items,
    purchases: purchaseRows.map((purchase) => ({
      id: purchase.id,
      sourceId: purchase.import_source_id,
      householdId: purchase.household_id,
      itemId: purchase.item_id,
      purchasedOn: purchase.purchased_on,
      priceMinor: purchase.price_minor,
    })),
    dueItems,
  };
}

async function runOperation(operation: HouseholdOperation) {
  const normalizedName = normalizeLookupName(operation.householdName);
  if (normalizedName.length > 60) {
    throw new ApiFailure(400, 'invalid_input', 'Household name is too long after normalization');
  }
  await limitRequest(operation, normalizedName);

  const household = operation.operation === 'open'
    ? await openHousehold(operation.householdName, normalizedName)
    : await findHousehold(normalizedName);

  const { error: purgeError } = await db.rpc('purge_household_expired', { p_household_id: household.id });
  if (purgeError) databaseFailure(purgeError);

  switch (operation.operation) {
    case 'importBackup':
    case 'importCsv': {
      const isJson = operation.operation === 'importBackup';
      if (isJson && (operation.backup.household.currency !== household.currency ||
        operation.backup.household.timezone !== household.timezone)) {
        throw new ApiFailure(400, 'household_settings_mismatch', 'Backup currency or timezone differs from destination');
      }
      const itemMap = new Map<string, { id: string; name: string; normalizedName: string; alertsEnabled: boolean }>();
      const oldest = subtractCalendarDays(householdToday(household.timezone), 364);
      const purchases = isJson ? operation.backup.purchases : operation.rows.filter((row) => row.purchasedOn >= oldest).map((row) => {
        const normalizedName = normalizeLookupName(row.itemName);
        let item = itemMap.get(normalizedName);
        if (!item) {
          item = { id: crypto.randomUUID(), name: row.itemName, normalizedName, alertsEnabled: true };
          itemMap.set(normalizedName, item);
        }
        return { id: crypto.randomUUID(), itemId: item.id, purchasedOn: row.purchasedOn, priceMinor: row.priceMinor };
      });
      const items = isJson
        ? operation.backup.items.map((item) => ({ ...item, normalizedName: normalizeLookupName(item.name) }))
        : [...itemMap.values()];
      const { error } = await db.rpc('import_household_rows', {
        p_household_id: household.id, p_items: items, p_purchases: purchases,
        p_include_likely: operation.includeLikely, p_source_is_json: isJson,
      });
      if (error) databaseFailure(error);
      break;
    }
    case 'registerPush': {
      if (!allowedPushEndpoint(operation.endpoint)) throw new ApiFailure(400, 'invalid_endpoint', 'Unsupported push endpoint');
      const { error } = await db.rpc('register_push_subscription', {
        p_household_id: household.id, p_endpoint: operation.endpoint,
        p_endpoint_hash: await endpointHash(operation.endpoint), p_p256dh: operation.p256dh,
        p_auth_secret: operation.auth, p_locale: operation.locale,
      });
      if (error) databaseFailure(error);
      break;
    }
    case 'unregisterPush': {
      const { error } = await db.from('push_subscriptions').delete()
        .eq('endpoint_hash', await endpointHash(operation.endpoint));
      if (error) databaseFailure(error);
      break;
    }
    case 'createPurchase': {
      const { error } = await db.rpc('create_purchase', {
        p_household_id: household.id,
        p_item_name: operation.itemName,
        p_item_normalized_name: normalizeLookupName(operation.itemName),
        p_purchased_on: operation.purchasedOn,
        p_price_minor: operation.priceMinor,
        p_request_id: operation.requestId,
      });
      if (error) databaseFailure(error);
      break;
    }
    case 'updatePurchase': {
      const { error } = await db.rpc('update_purchase', {
        p_household_id: household.id,
        p_purchase_id: operation.purchaseId,
        p_item_name: operation.itemName,
        p_item_normalized_name: normalizeLookupName(operation.itemName),
        p_purchased_on: operation.purchasedOn,
        p_price_minor: operation.priceMinor,
      });
      if (error) databaseFailure(error);
      break;
    }
    case 'deletePurchase': {
      const { data, error } = await db.from('purchases').delete()
        .eq('household_id', household.id)
        .eq('id', operation.purchaseId)
        .select('id')
        .maybeSingle();
      if (error) databaseFailure(error);
      if (!data) throw new ApiFailure(404, 'not_found', 'Purchase was not found');
      break;
    }
    case 'setItemAlert': {
      const { data, error } = await db.from('items').update({ alerts_enabled: operation.alertsEnabled })
        .eq('household_id', household.id)
        .eq('id', operation.itemId)
        .select('id')
        .maybeSingle();
      if (error) databaseFailure(error);
      if (!data) throw new ApiFailure(404, 'not_found', 'Item was not found');
      break;
    }
    case 'open':
    case 'snapshot':
      break;
  }
  return snapshot(household);
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== 'POST') {
    return jsonResponse({ ok: false, error: { code: 'method_not_allowed', message: 'Use POST' } }, 405);
  }

  try {
    const raw = await readBoundedBody(request);
    const parsed = householdOperationSchema.safeParse(raw);
    if (!parsed.success) {
      return jsonResponse({
        ok: false,
        error: { code: 'invalid_input', message: 'Request fields are invalid' },
      }, 400);
    }
    const data = await runOperation(parsed.data);
    return jsonResponse({ ok: true, data });
  } catch (error) {
    if (error instanceof ApiFailure) {
      return jsonResponse({ ok: false, error: { code: error.code, message: error.message } }, error.status);
    }
    console.error('TimeToShop household API failed unexpectedly', error);
    return jsonResponse({ ok: false, error: { code: 'server_error', message: 'The household service is unavailable' } }, 503);
  }
});
