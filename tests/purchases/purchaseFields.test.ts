import { describe, expect, it } from 'vitest';
import {
  formatPrice, householdToday, normalizeItemName, parsePriceMinor, priceInputValue, subtractDays, validPurchaseDate,
} from '../../src/lib/purchaseFields';

describe('purchase entry fields', () => {
  it('keeps missing and zero prices distinct, without floating point rounding', () => {
    expect(parsePriceMinor('', 'MYR')).toBeNull();
    expect(parsePriceMinor('0', 'MYR')).toBe(0);
    expect(parsePriceMinor('0.01', 'MYR')).toBe(1);
    expect(parsePriceMinor('12.50', 'MYR')).toBe(1250);
    expect(priceInputValue(0, 'MYR')).toBe('0.00');
    expect(priceInputValue(null, 'MYR')).toBe('');
    expect(formatPrice(0, 'MYR', 'en-MY')).toContain('0.00');
  });

  it('rejects negative, overprecise, malformed, and oversized prices', () => {
    expect(() => parsePriceMinor('-1', 'MYR')).toThrow('invalid_price');
    expect(() => parsePriceMinor('1.234', 'MYR')).toThrow('invalid_price');
    expect(() => parsePriceMinor('1,000', 'MYR')).toThrow('invalid_price');
    expect(() => parsePriceMinor('10000000.01', 'MYR')).toThrow('price_too_large');
    expect(parsePriceMinor('10000000.00', 'MYR')).toBe(1_000_000_000);
  });

  it('uses the household day and an inclusive 365-day window', () => {
    const at = new Date('2026-12-05T17:00:00Z');
    expect(householdToday('Asia/Kuala_Lumpur', at)).toBe('2026-12-06');
    const oldest = subtractDays('2026-12-06', 364);
    expect(validPurchaseDate(oldest, 'Asia/Kuala_Lumpur', at)).toBe(true);
    expect(validPurchaseDate(subtractDays(oldest, 1), 'Asia/Kuala_Lumpur', at)).toBe(false);
    expect(validPurchaseDate('2026-02-30', 'Asia/Kuala_Lumpur', at)).toBe(false);
    expect(validPurchaseDate('2026-12-07', 'Asia/Kuala_Lumpur', at)).toBe(false);
  });

  it('normalizes only case-compatible item whitespace for matching', () => {
    expect(normalizeItemName('  Whole\u3000 Milk  ')).toBe('Whole Milk');
  });
});
