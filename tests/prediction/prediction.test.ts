import { describe, expect, it } from 'vitest';
import { predictItemPurchase, type PredictionPurchase } from '../../supabase/functions/_shared/prediction';

function records(...dates: string[]): PredictionPurchase[] {
  return dates.map((purchasedOn) => ({ purchasedOn, priceMinor: null }));
}

function plusDays(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

describe('next purchase estimate', () => {
  it('needs two distinct retained dates, not two same-day rows', () => {
    const oneDate = predictItemPurchase(records('2026-12-01', '2026-12-01'), '2026-12-07');
    expect(oneDate.nextPurchaseDate).toBeNull();
    expect(oneDate.predictionConfidence).toBeNull();
  });

  it('crosses month and year boundaries and marks two dates low confidence', () => {
    const result = predictItemPurchase(records('2025-12-30', '2026-01-02'), '2026-01-02');
    expect(result.nextPurchaseDate).toBe('2026-01-05');
    expect(result.predictionConfidence).toBe('low');
  });

  it('uses the median of recent gaps and rounds half a day upward', () => {
    const result = predictItemPurchase(records('2026-01-01', '2026-01-03', '2026-01-06'), '2026-01-06');
    expect(result.nextPurchaseDate).toBe('2026-01-09');
    expect(result.predictionConfidence).toBe('standard');
  });

  it('uses only the five most recent gaps', () => {
    const start = '2026-01-01';
    const dates = [0, 100, 101, 102, 103, 104, 105].map((days) => plusDays(start, days));
    const result = predictItemPurchase(records(...dates), plusDays(start, 105));
    expect(result.nextPurchaseDate).toBe(plusDays(start, 106));
  });

  it('drops expired dates and keeps zero as the most recent known price', () => {
    const today = '2026-12-07';
    const oldest = plusDays(today, -364);
    const expired = plusDays(oldest, -1);
    expect(predictItemPurchase(records(expired, today), today).nextPurchaseDate).toBeNull();
    const result = predictItemPurchase([
      { purchasedOn: oldest, priceMinor: 1299 },
      { purchasedOn: today, priceMinor: null },
      { purchasedOn: today, priceMinor: 0, recordedAt: '2026-12-07T09:00:00Z' },
    ], today);
    expect(result.lastRecordedPriceMinor).toBe(0);
    expect(result.nextPurchaseDate).not.toBeNull();
  });
});
