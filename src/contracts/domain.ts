export type LanguageCode = 'en' | 'zh-CN';

export interface Household {
  id: string;
  name: string;
  currency: string;
  timezone: string;
}

export interface Item {
  id: string;
  sourceId: string | null;
  householdId: string;
  name: string;
  alertsEnabled: boolean;
  nextPurchaseDate: string | null;
  predictionConfidence: 'low' | 'standard' | null;
}

export interface Purchase {
  id: string;
  sourceId: string | null;
  householdId: string;
  itemId: string;
  purchasedOn: string;
  priceMinor: number | null;
}

export interface DueItem {
  item: Item;
  predictedFor: string;
  lastRecordedPriceMinor: number | null;
}
