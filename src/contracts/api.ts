import type { DueItem, Household, Item, Purchase } from './domain';

export interface OpenHouseholdRequest {
  name: string;
}

export interface HouseholdSnapshot {
  household: Household;
  items: Item[];
  purchases: Purchase[];
  dueItems: DueItem[];
}

export interface SavePurchaseRequest {
  householdName: string;
  itemName: string;
  purchasedOn: string;
  priceMinor: number | null;
}

export type PurchaseInput = Omit<SavePurchaseRequest, 'householdName'>;
export type CreatePurchaseInput = PurchaseInput & { requestId: string };

export interface UpdatePurchaseRequest extends SavePurchaseRequest {
  purchaseId: string;
}

export interface SetItemAlertRequest {
  householdName: string;
  itemId: string;
  alertsEnabled: boolean;
}

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } };
