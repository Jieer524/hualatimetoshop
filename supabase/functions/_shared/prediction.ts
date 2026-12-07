export interface PredictionPurchase {
  purchasedOn: string;
  priceMinor: number | null;
  recordedAt?: string;
}

export interface ItemPrediction {
  nextPurchaseDate: string | null;
  predictionConfidence: 'low' | 'standard' | null;
  lastRecordedPriceMinor: number | null;
}

function utcDay(value: string): number {
  return Date.parse(`${value}T00:00:00.000Z`) / 86_400_000;
}

function shiftDay(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function predictItemPurchase(purchases: PredictionPurchase[], today: string): ItemPrediction {
  const oldest = shiftDay(today, -364);
  const retained = purchases.filter(({ purchasedOn }) => purchasedOn >= oldest && purchasedOn <= today);
  const latestPriced = retained
    .filter((purchase) => purchase.priceMinor !== null)
    .sort((a, b) => b.purchasedOn.localeCompare(a.purchasedOn) || (b.recordedAt ?? '').localeCompare(a.recordedAt ?? ''))[0];
  const lastRecordedPriceMinor = latestPriced?.priceMinor ?? null;
  const dates = [...new Set(retained.map(({ purchasedOn }) => purchasedOn))].sort();
  if (dates.length < 2) {
    return { nextPurchaseDate: null, predictionConfidence: null, lastRecordedPriceMinor };
  }

  const gaps = dates.slice(1).map((date, index) => utcDay(date) - utcDay(dates[index]));
  const recentGaps = gaps.slice(-5).sort((a, b) => a - b);
  const middle = Math.floor(recentGaps.length / 2);
  const median = recentGaps.length % 2 === 1
    ? recentGaps[middle]
    : (recentGaps[middle - 1] + recentGaps[middle]) / 2;
  const interval = Math.max(1, Math.round(median));

  return {
    nextPurchaseDate: shiftDay(dates[dates.length - 1], interval),
    predictionConfidence: dates.length === 2 ? 'low' : 'standard',
    lastRecordedPriceMinor,
  };
}
