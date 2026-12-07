import { z } from 'zod';
import type { CreatePurchaseInput, HouseholdSnapshot, PurchaseInput } from '../contracts/api';
import type { CsvImportRow, HouseholdBackup } from '../contracts/backup';

const itemSchema = z.object({
  id: z.string().uuid(), householdId: z.string().uuid(), name: z.string(),
  sourceId: z.string().uuid().nullable(),
  alertsEnabled: z.boolean(), nextPurchaseDate: z.string().nullable(),
  predictionConfidence: z.enum(['low', 'standard']).nullable(),
});
const snapshotSchema = z.object({
  household: z.object({ id: z.string().uuid(), name: z.string(), currency: z.string(), timezone: z.string() }),
  items: z.array(itemSchema),
  purchases: z.array(z.object({
    id: z.string().uuid(), sourceId: z.string().uuid().nullable(), householdId: z.string().uuid(), itemId: z.string().uuid(),
    purchasedOn: z.string(), priceMinor: z.number().int().nullable(),
  })),
  dueItems: z.array(z.object({
    item: itemSchema, predictedFor: z.string(), lastRecordedPriceMinor: z.number().int().nullable(),
  })),
});
const responseSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), data: snapshotSchema }),
  z.object({ ok: z.literal(false), error: z.object({ code: z.string(), message: z.string() }) }),
]);

export class HouseholdApiError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

export const apiConfigured = Boolean(import.meta.env.VITE_SUPABASE_URL?.trim());

type HouseholdOperation =
  | { operation: 'open' | 'snapshot'; householdName: string }
  | ({ operation: 'createPurchase'; householdName: string } & CreatePurchaseInput)
  | ({ operation: 'updatePurchase'; householdName: string; purchaseId: string } & PurchaseInput)
  | { operation: 'deletePurchase'; householdName: string; purchaseId: string }
  | { operation: 'setItemAlert'; householdName: string; itemId: string; alertsEnabled: boolean }
  | { operation: 'registerPush'; householdName: string; endpoint: string; p256dh: string; auth: string; locale: 'en' | 'zh-CN' }
  | { operation: 'unregisterPush'; householdName: string; endpoint: string }
  | { operation: 'importBackup'; householdName: string; backup: HouseholdBackup; includeLikely: boolean }
  | { operation: 'importCsv'; householdName: string; rows: CsvImportRow[]; includeLikely: boolean };

async function requestHousehold(operation: HouseholdOperation, signal?: AbortSignal): Promise<HouseholdSnapshot> {
  if (!apiConfigured) throw new HouseholdApiError('not_configured', 'Shared service is not configured');
  const base = import.meta.env.VITE_SUPABASE_URL.trim().replace(/\/$/, '');
  const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  let response: Response;
  try {
    response = await fetch(`${base}/functions/v1/household-api`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(publishableKey ? { apikey: publishableKey } : {}) },
      body: JSON.stringify(operation),
      cache: 'no-store',
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new HouseholdApiError('network_error', 'Could not reach the household service');
  }
  let raw: unknown;
  try { raw = await response.json(); } catch {
    throw new HouseholdApiError('invalid_response', 'Household service returned an invalid response');
  }
  const parsed = responseSchema.safeParse(raw);
  if (!parsed.success) throw new HouseholdApiError('invalid_response', 'Household service returned an invalid response');
  if (!parsed.data.ok) throw new HouseholdApiError(parsed.data.error.code, parsed.data.error.message);
  return parsed.data.data;
}

export function loadHousehold(name: string, create: boolean, signal?: AbortSignal): Promise<HouseholdSnapshot> {
  return requestHousehold({ operation: create ? 'open' : 'snapshot', householdName: name }, signal);
}

export function createPurchase(householdName: string, input: CreatePurchaseInput): Promise<HouseholdSnapshot> {
  return requestHousehold({ operation: 'createPurchase', householdName, ...input });
}

export function updatePurchase(householdName: string, purchaseId: string, input: PurchaseInput): Promise<HouseholdSnapshot> {
  return requestHousehold({ operation: 'updatePurchase', householdName, purchaseId, ...input });
}

export function deletePurchase(householdName: string, purchaseId: string): Promise<HouseholdSnapshot> {
  return requestHousehold({ operation: 'deletePurchase', householdName, purchaseId });
}

export function setItemAlert(householdName: string, itemId: string, alertsEnabled: boolean): Promise<HouseholdSnapshot> {
  return requestHousehold({ operation: 'setItemAlert', householdName, itemId, alertsEnabled });
}

export function registerPush(householdName: string, subscription: PushSubscription, locale: 'en' | 'zh-CN'): Promise<HouseholdSnapshot> {
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new HouseholdApiError('invalid_subscription', 'Push subscription is incomplete');
  return requestHousehold({ operation: 'registerPush', householdName, endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth, locale });
}

export function unregisterPush(householdName: string, endpoint: string): Promise<HouseholdSnapshot> {
  return requestHousehold({ operation: 'unregisterPush', householdName, endpoint });
}

export function importBackup(householdName: string, backup: HouseholdBackup, includeLikely: boolean): Promise<HouseholdSnapshot> {
  return requestHousehold({ operation: 'importBackup', householdName, backup, includeLikely });
}

export function importCsv(householdName: string, rows: CsvImportRow[], includeLikely: boolean): Promise<HouseholdSnapshot> {
  return requestHousehold({ operation: 'importCsv', householdName, rows, includeLikely });
}
