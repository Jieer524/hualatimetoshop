import { describe, expect, it } from 'vitest';
import type { HouseholdSnapshot } from '../../src/contracts/api';
import { parseHouseholdBackup } from '../../src/contracts/backup';
import { createBackup, mapCsvRows, parseCsv, previewBackup, previewCsv } from '../../src/lib/transfer';

const itemId = '11111111-1111-4111-8111-111111111111';
const purchaseId = '22222222-2222-4222-8222-222222222222';
const today = new Date('2026-12-07T02:00:00Z');
const snapshot: HouseholdSnapshot = {
  household: { id: '33333333-3333-4333-8333-333333333333', name: 'tan', currency: 'MYR', timezone: 'Asia/Kuala_Lumpur' },
  items: [{ id: itemId, sourceId: null, householdId: '33333333-3333-4333-8333-333333333333', name: 'Milk', alertsEnabled: false, nextPurchaseDate: null, predictionConfidence: null }],
  purchases: [{ id: purchaseId, sourceId: null, householdId: '33333333-3333-4333-8333-333333333333', itemId, purchasedOn: '2026-12-06', priceMinor: 0 }],
  dueItems: [],
};

describe('portable transfer', () => {
  it('exports a valid backup with alert settings and zero price', () => {
    const backup = createBackup(snapshot, 'en', today);
    expect(parseHouseholdBackup(backup).success).toBe(true);
    expect(backup.items[0].alertsEnabled).toBe(false);
    expect(backup.purchases[0].priceMinor).toBe(0);
    expect(previewBackup(snapshot, backup, today).exactDuplicates).toBe(1);
  });

  it('omits expired purchases from an exported backup', () => {
    const old = { ...snapshot.purchases[0], id: '66666666-6666-4666-8666-666666666666', purchasedOn: '2025-12-07' };
    const backup = createBackup({ ...snapshot, purchases: [...snapshot.purchases, old] }, 'en', today);
    expect(backup.purchases).toHaveLength(1);
  });

  it('preserves portable source IDs after importing into another household', () => {
    const copied: HouseholdSnapshot = {
      ...snapshot,
      household: { ...snapshot.household, name: 'other' },
      items: [{ ...snapshot.items[0], id: '44444444-4444-4444-8444-444444444444', sourceId: itemId }],
      purchases: [{ ...snapshot.purchases[0], id: '55555555-5555-4555-8555-555555555555', sourceId: purchaseId, itemId: '44444444-4444-4444-8444-444444444444' }],
    };
    const backup = createBackup(copied, 'zh-CN', today);
    expect(backup.items[0].id).toBe(itemId);
    expect(backup.purchases[0].id).toBe(purchaseId);
    expect(backup.purchases[0].itemId).toBe(itemId);
  });

  it('parses quoted CSV, maps columns, and flags likely duplicates', () => {
    const table = parseCsv('\uFEFFdate,item,price\r\n2026-12-06,"Milk",0\r\n2026-12-07,"Rice, long grain",\r\n');
    const mapped = mapCsvRows(table, { item: 1, date: 0, price: 2 }, 'MYR', 'Asia/Kuala_Lumpur', today);
    expect(mapped.rows[1]).toEqual({ itemName: 'Rice, long grain', purchasedOn: '2026-12-07', priceMinor: null });
    expect(previewCsv(snapshot, mapped.rows, today)).toMatchObject({ newPurchases: 1, likelyDuplicates: 1, newItems: 1 });
  });

  it('rejects ambiguous dates and malformed quoting', () => {
    expect(() => mapCsvRows([['item', 'date'], ['Milk', '12/07/2026']], { item: 0, date: 1, price: null }, 'MYR', 'Asia/Kuala_Lumpur', today)).toThrow('invalid_date');
    expect(() => parseCsv('item,date\n"Milk,2026-12-07')).toThrow('invalid_csv');
  });
});
