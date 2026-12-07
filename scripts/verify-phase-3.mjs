import { randomUUID } from 'node:crypto';

const base = (process.env.TIMETOSHOP_SUPABASE_URL ?? 'http://127.0.0.1:54321').replace(/\/$/, '');
const endpoint = `${base}/functions/v1/household-api`;
const householdName = `phase3-${randomUUID().slice(0, 8)}`;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function call(operation) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ householdName, ...operation }),
  });
  const result = await response.json();
  assert(response.ok && result.ok, `${operation.operation} failed: ${JSON.stringify(result)}`);
  return result.data;
}

const parts = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
}).formatToParts(new Date());
const part = (type) => parts.find((entry) => entry.type === type).value;
const today = `${part('year')}-${part('month')}-${part('day')}`;
const yesterdayDate = new Date(`${today}T00:00:00Z`);
yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
const yesterday = yesterdayDate.toISOString().slice(0, 10);

try {
  await call({ operation: 'open' });
  const firstRequestId = randomUUID();
  const first = await call({ operation: 'createPurchase', itemName: 'Milk', purchasedOn: today, priceMinor: null, requestId: firstRequestId });
  const firstId = first.purchases[0].id;
  assert(first.items.length === 1 && first.purchases[0].priceMinor === null, 'First purchase should have no price');
  const retry = await call({ operation: 'createPurchase', itemName: 'Milk', purchasedOn: today, priceMinor: null, requestId: firstRequestId });
  assert(retry.purchases.length === 1 && retry.purchases[0].id === firstId, 'Retry must not duplicate a purchase');

  const second = await call({ operation: 'createPurchase', itemName: '  MILK  ', purchasedOn: yesterday, priceMinor: 0, requestId: randomUUID() });
  const secondId = second.purchases.find((purchase) => purchase.id !== firstId)?.id;
  assert(second.items.length === 1 && second.purchases.length === 2, 'Normalized item names should share one item');
  assert(second.purchases.some((purchase) => purchase.priceMinor === 0), 'Zero price should remain distinct from missing price');

  const otherClient = await call({ operation: 'snapshot' });
  assert(otherClient.purchases.length === 2 && otherClient.items.length === 1, 'Second client should see both additions');

  const edited = await call({ operation: 'updatePurchase', purchaseId: secondId, itemName: 'Bread', purchasedOn: yesterday, priceMinor: 999 });
  assert(edited.items.length === 2 && edited.purchases.some((purchase) => purchase.id === secondId && purchase.priceMinor === 999), 'Edit should change the item and price');
  const afterEdit = await call({ operation: 'snapshot' });
  assert(afterEdit.purchases.length === 2 && afterEdit.purchases.some((purchase) => purchase.id === secondId && purchase.priceMinor === 999), 'Second client should see the edit');

  await call({ operation: 'deletePurchase', purchaseId: firstId });
  const afterDelete = await call({ operation: 'snapshot' });
  assert(afterDelete.purchases.length === 1 && afterDelete.purchases[0].id === secondId, 'Second client should see the deletion');
  console.log('Phase 3 purchase workflow smoke check passed.');
} catch (error) {
  console.error('Phase 3 purchase workflow smoke check failed:', error);
  process.exitCode = 1;
}
