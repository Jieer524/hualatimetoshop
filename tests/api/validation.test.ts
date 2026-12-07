import { describe, expect, it } from 'vitest';
import {
  householdOperationSchema, householdToday, normalizeLookupName, subtractCalendarDays,
} from '../../supabase/functions/_shared/validation';

describe('household API input', () => {
  it('normalizes one shared household lookup key', () => {
    expect(normalizeLookupName('  TAN\u3000Family  ')).toBe('tan family');
    const parsed = householdOperationSchema.parse({ operation: 'open', householdName: '  TAN\u3000Family  ' });
    expect(parsed.householdName).toBe('TAN Family');
  });

  it('rejects malformed dates, prices, names and unexpected fields', () => {
    const valid = {
      operation: 'createPurchase', householdName: 'tan', itemName: 'milk',
      purchasedOn: '2026-12-06', priceMinor: null,
      requestId: '191d533f-6a83-472d-af0c-bf53dfc28a4c',
    };
    expect(householdOperationSchema.safeParse(valid).success).toBe(true);
    expect(householdOperationSchema.safeParse({ ...valid, requestId: undefined }).success).toBe(false);
    expect(householdOperationSchema.safeParse({ ...valid, purchasedOn: '2026-02-30' }).success).toBe(false);
    expect(householdOperationSchema.safeParse({ ...valid, priceMinor: -1 }).success).toBe(false);
    expect(householdOperationSchema.safeParse({ ...valid, priceMinor: 1.5 }).success).toBe(false);
    expect(householdOperationSchema.safeParse({ ...valid, itemName: ' ' }).success).toBe(false);
    expect(householdOperationSchema.safeParse({ ...valid, admin: true }).success).toBe(false);
  });

  it('uses the household calendar day for retention', () => {
    const instant = new Date('2026-12-05T17:00:00Z');
    expect(householdToday('Asia/Kuala_Lumpur', instant)).toBe('2026-12-06');
    expect(subtractCalendarDays('2026-01-01', 1)).toBe('2025-12-31');
  });
});
