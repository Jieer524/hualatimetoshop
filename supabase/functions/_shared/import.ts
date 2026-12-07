import { z } from 'zod';

export const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, 'Invalid calendar date');

const item = z.strictObject({
  id: z.string().uuid(), name: z.string().trim().min(1).max(120), alertsEnabled: z.boolean(),
});
const purchase = z.strictObject({
  id: z.string().uuid(), itemId: z.string().uuid(), purchasedOn: calendarDate,
  priceMinor: z.number().int().min(0).max(1_000_000_000).nullable(),
});

export const backupSchema = z.strictObject({
  formatVersion: z.literal(1),
  exportedAt: z.iso.datetime({ offset: true }),
  household: z.strictObject({
    name: z.string().trim().min(1).max(60),
    currency: z.string().regex(/^[A-Z]{3}$/),
    timezone: z.string().min(1).max(64).refine((value) => {
      try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
    }),
  }),
  items: z.array(item).max(1_000),
  purchases: z.array(purchase).max(5_000),
  exportingDevice: z.strictObject({ language: z.enum(['en', 'zh-CN']) }).optional(),
}).superRefine((backup, context) => {
  const ids = new Set<string>();
  const names = new Set<string>();
  backup.items.forEach((entry, index) => {
    if (ids.has(entry.id)) context.addIssue({ code: 'custom', path: ['items', index, 'id'], message: 'Duplicate item ID' });
    ids.add(entry.id);
    const normalized = entry.name.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('en-US');
    if (names.has(normalized)) context.addIssue({ code: 'custom', path: ['items', index, 'name'], message: 'Duplicate item name' });
    names.add(normalized);
  });
  const purchaseIds = new Set<string>();
  backup.purchases.forEach((entry, index) => {
    if (purchaseIds.has(entry.id)) context.addIssue({ code: 'custom', path: ['purchases', index, 'id'], message: 'Duplicate purchase ID' });
    if (!ids.has(entry.itemId)) context.addIssue({ code: 'custom', path: ['purchases', index, 'itemId'], message: 'Unknown item ID' });
    purchaseIds.add(entry.id);
  });
});

export const csvRowSchema = z.strictObject({
  itemName: z.string().trim().min(1).max(120), purchasedOn: calendarDate,
  priceMinor: z.number().int().min(0).max(1_000_000_000).nullable(),
});

export type HouseholdBackup = z.infer<typeof backupSchema>;
export type CsvImportRow = z.infer<typeof csvRowSchema>;
