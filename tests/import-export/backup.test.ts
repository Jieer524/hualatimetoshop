import { describe, expect, it } from 'vitest';
import { parseHouseholdBackup } from '../../src/contracts/backup';

const itemId = '11111111-1111-4111-8111-111111111111';
const purchaseId = '22222222-2222-4222-8222-222222222222';

const validBackup = {
  formatVersion: 1,
  exportedAt: '2026-12-05T01:00:00Z',
  household: {
    name: 'tan',
    currency: 'MYR',
    timezone: 'Asia/Kuala_Lumpur',
  },
  items: [{ id: itemId, name: 'Milk', alertsEnabled: true }],
  purchases: [{ id: purchaseId, itemId, purchasedOn: '2026-12-05', priceMinor: 650 }],
  exportingDevice: { language: 'en' },
};

describe('version 1 household backup contract', () => {
  it('accepts the documented portable household shape', () => {
    expect(parseHouseholdBackup(validBackup).success).toBe(true);
  });

  it('rejects an unsupported format version and invalid calendar date', () => {
    expect(parseHouseholdBackup({ ...validBackup, formatVersion: 2 }).success).toBe(false);
    expect(parseHouseholdBackup({
      ...validBackup,
      purchases: [{ ...validBackup.purchases[0], purchasedOn: '2026-02-30' }],
    }).success).toBe(false);
  });

  it('rejects purchases referring to a missing item', () => {
    expect(parseHouseholdBackup({ ...validBackup, items: [] }).success).toBe(false);
  });
});
