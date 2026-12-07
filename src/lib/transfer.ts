import { backupSchema, calendarDate, csvRowSchema, type CsvImportRow, type HouseholdBackup } from '../contracts/backup';
import type { HouseholdSnapshot } from '../contracts/api';
import type { LanguageCode } from '../contracts/domain';
import { householdToday, normalizeItemName, parsePriceMinor, subtractDays } from './purchaseFields';

export const maxImportBytes = 2_000_000;

function normalized(value: string): string {
  return normalizeItemName(value).toLocaleLowerCase('en-US');
}

export function createBackup(snapshot: HouseholdSnapshot, language: LanguageCode, now = new Date()): HouseholdBackup {
  const today = householdToday(snapshot.household.timezone, now);
  const oldest = subtractDays(today, 364);
  const itemIds = new Map(snapshot.items.map((item) => [item.id, item.sourceId ?? item.id]));
  return backupSchema.parse({
    formatVersion: 1,
    exportedAt: now.toISOString(),
    household: {
      name: snapshot.household.name, currency: snapshot.household.currency,
      timezone: snapshot.household.timezone,
    },
    items: snapshot.items.map((item) => ({ id: item.sourceId ?? item.id, name: item.name, alertsEnabled: item.alertsEnabled })),
    purchases: snapshot.purchases.filter((purchase) => purchase.purchasedOn >= oldest && purchase.purchasedOn <= today)
      .map((purchase) => ({ id: purchase.sourceId ?? purchase.id, itemId: itemIds.get(purchase.itemId), purchasedOn: purchase.purchasedOn, priceMinor: purchase.priceMinor })),
    exportingDevice: { language },
  });
}

export interface TransferPreview {
  newItems: number;
  newPurchases: number;
  exactDuplicates: number;
  idConflicts: number;
  likelyDuplicates: number;
  expired: number;
}

export function previewBackup(snapshot: HouseholdSnapshot, backup: HouseholdBackup, now = new Date()): TransferPreview {
  if (backup.household.currency !== snapshot.household.currency || backup.household.timezone !== snapshot.household.timezone) {
    throw new Error('household_settings_mismatch');
  }
  const today = householdToday(snapshot.household.timezone, now);
  const oldest = subtractDays(today, 364);
  const currentByName = new Map(snapshot.items.map((item) => [normalized(item.name), item]));
  const names = new Map(backup.items.map((item) => [item.id, normalized(item.name)]));
  const currentIds = new Map(snapshot.items.map((item) => [item.id, normalized(item.name)]));
  const existingIds = new Map(snapshot.purchases.flatMap((purchase) => [purchase.id, purchase.sourceId].filter((value): value is string => Boolean(value)).map((id) => [id, purchase] as const)));
  const signatures = new Set(snapshot.purchases.map((purchase) => `${currentIds.get(purchase.itemId)}\u0000${purchase.purchasedOn}\u0000${purchase.priceMinor}`));
  const preview: TransferPreview = { newItems: 0, newPurchases: 0, exactDuplicates: 0, idConflicts: 0, likelyDuplicates: 0, expired: 0 };
  for (const item of backup.items) if (!currentByName.has(normalized(item.name))) preview.newItems++;
  for (const purchase of backup.purchases) {
    if (purchase.purchasedOn > today) throw new Error('future_purchase');
    if (purchase.purchasedOn < oldest) { preview.expired++; continue; }
    const existing = existingIds.get(purchase.id);
    if (existing) {
      if (currentIds.get(existing.itemId) === names.get(purchase.itemId) && existing.purchasedOn === purchase.purchasedOn && existing.priceMinor === purchase.priceMinor) preview.exactDuplicates++;
      else preview.idConflicts++;
      continue;
    }
    const signature = `${names.get(purchase.itemId)}\u0000${purchase.purchasedOn}\u0000${purchase.priceMinor}`;
    if (signatures.has(signature)) preview.likelyDuplicates++;
    else preview.newPurchases++;
    signatures.add(signature);
  }
  return preview;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let closedQuote = false;
  const source = text.replace(/^\uFEFF/, '');
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') { field += '"'; index++; }
      else if (char === '"') { quoted = false; closedQuote = true; }
      else field += char;
      continue;
    }
    if (char === '"') {
      if (field || closedQuote) throw new Error('invalid_csv');
      quoted = true;
    } else if (char === ',') {
      row.push(field); field = ''; closedQuote = false;
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index++;
      row.push(field); field = ''; closedQuote = false;
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      if (rows.length > 5_001) throw new Error('too_many_rows');
    } else {
      if (closedQuote) throw new Error('invalid_csv');
      field += char;
    }
  }
  if (quoted) throw new Error('invalid_csv');
  row.push(field);
  if (row.some((value) => value.trim())) rows.push(row);
  if (rows.length > 5_001) throw new Error('too_many_rows');
  if (rows.length < 2) throw new Error('empty_csv');
  const width = rows[0].length;
  if (width > 50 || rows.some((entry) => entry.length !== width)) throw new Error('invalid_csv');
  return rows;
}

export interface CsvMapping { item: number; date: number; price: number | null }

export function mapCsvRows(table: string[][], mapping: CsvMapping, currency: string, timezone: string, now = new Date()): { rows: CsvImportRow[]; expired: number } {
  const width = table[0]?.length ?? 0;
  if (mapping.item < 0 || mapping.date < 0 || mapping.item >= width || mapping.date >= width || mapping.item === mapping.date ||
    (mapping.price !== null && (mapping.price < 0 || mapping.price >= width || mapping.price === mapping.item || mapping.price === mapping.date))) throw new Error('invalid_mapping');
  const today = householdToday(timezone, now);
  const oldest = subtractDays(today, 364);
  const rows: CsvImportRow[] = [];
  let expired = 0;
  for (const [index, cells] of table.slice(1).entries()) {
    const itemName = normalizeItemName(cells[mapping.item]);
    const purchasedOn = cells[mapping.date].trim();
    if (!calendarDate.safeParse(purchasedOn).success || purchasedOn > today) throw new Error(`invalid_date:${index + 2}`);
    let priceMinor: number | null;
    try { priceMinor = mapping.price === null ? null : parsePriceMinor(cells[mapping.price], currency); }
    catch { throw new Error(`invalid_price:${index + 2}`); }
    const parsed = csvRowSchema.safeParse({ itemName, purchasedOn, priceMinor });
    if (!parsed.success) throw new Error(`invalid_row:${index + 2}`);
    if (purchasedOn < oldest) expired++;
    rows.push(parsed.data);
  }
  return { rows, expired };
}

export function previewCsv(snapshot: HouseholdSnapshot, rows: CsvImportRow[], now = new Date()): TransferPreview {
  const today = householdToday(snapshot.household.timezone, now);
  const oldest = subtractDays(today, 364);
  const names = new Set(snapshot.items.map((item) => normalized(item.name)));
  const items = new Map(snapshot.items.map((item) => [item.id, normalized(item.name)]));
  const signatures = new Set(snapshot.purchases.map((purchase) => `${items.get(purchase.itemId)}\u0000${purchase.purchasedOn}\u0000${purchase.priceMinor}`));
  const preview: TransferPreview = { newItems: 0, newPurchases: 0, exactDuplicates: 0, idConflicts: 0, likelyDuplicates: 0, expired: 0 };
  for (const row of rows) {
    if (row.purchasedOn < oldest) { preview.expired++; continue; }
    const name = normalized(row.itemName);
    if (!names.has(name)) { names.add(name); preview.newItems++; }
    const signature = `${name}\u0000${row.purchasedOn}\u0000${row.priceMinor}`;
    if (signatures.has(signature)) preview.likelyDuplicates++;
    else preview.newPurchases++;
    signatures.add(signature);
  }
  return preview;
}
