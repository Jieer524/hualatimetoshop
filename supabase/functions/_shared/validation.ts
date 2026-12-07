import { z } from 'zod';
import { backupSchema, csvRowSchema } from './import.ts';

const householdName = z.string().transform((value) => normalizeDisplayName(value))
  .pipe(z.string().min(1).max(60));
const itemName = z.string().transform((value) => normalizeDisplayName(value))
  .pipe(z.string().min(1).max(120));

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, 'Invalid calendar date');

const base = { householdName };
const purchaseFields = {
  itemName,
  purchasedOn: date,
  priceMinor: z.number().int().min(0).max(1_000_000_000).nullable(),
};

export const householdOperationSchema = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('open'), ...base }),
  z.strictObject({ operation: z.literal('snapshot'), ...base }),
  z.strictObject({ operation: z.literal('createPurchase'), ...base, requestId: z.string().uuid(), ...purchaseFields }),
  z.strictObject({ operation: z.literal('updatePurchase'), ...base, purchaseId: z.string().uuid(), ...purchaseFields }),
  z.strictObject({ operation: z.literal('deletePurchase'), ...base, purchaseId: z.string().uuid() }),
  z.strictObject({ operation: z.literal('setItemAlert'), ...base, itemId: z.string().uuid(), alertsEnabled: z.boolean() }),
  z.strictObject({ operation: z.literal('registerPush'), ...base,
    endpoint: z.string().url().max(2048),
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{80,100}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{20,30}$/),
    locale: z.enum(['en', 'zh-CN']),
  }),
  z.strictObject({ operation: z.literal('unregisterPush'), ...base, endpoint: z.string().url().max(2048) }),
  z.strictObject({ operation: z.literal('importBackup'), ...base, backup: backupSchema, includeLikely: z.boolean() }),
  z.strictObject({ operation: z.literal('importCsv'), ...base, rows: z.array(csvRowSchema).min(1).max(5_000), includeLikely: z.boolean() }),
]);

export type HouseholdOperation = z.infer<typeof householdOperationSchema>;

export function normalizeDisplayName(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ');
}

export function normalizeLookupName(value: string): string {
  return normalizeDisplayName(value).toLocaleLowerCase('en-US');
}

export function householdToday(timezone: string, at = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(at);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function subtractCalendarDays(dateValue: string, days: number): string {
  const date = new Date(`${dateValue}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}
