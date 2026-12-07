import { randomUUID } from 'node:crypto';

const base = (process.env.TIMETOSHOP_SUPABASE_URL ?? 'http://127.0.0.1:54321').replace(/\/$/, '');
const endpoint = `${base}/functions/v1/household-api`;
const householdName = `phase4-${randomUUID().slice(0, 8)}`;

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
function daysBefore(days) {
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

try {
  await call({ operation: 'open' });
  const first = await call({ operation: 'createPurchase', itemName: 'Rice', purchasedOn: daysBefore(14), priceMinor: 1200, requestId: randomUUID() });
  const itemId = first.items[0].id;
  assert(first.items[0].nextPurchaseDate === null && first.items[0].alertsEnabled === true, 'New item should start with alerts on and no estimate');
  const noEstimateOff = await call({ operation: 'setItemAlert', itemId, alertsEnabled: false });
  assert(noEstimateOff.items[0].nextPurchaseDate === null && noEstimateOff.purchases.length === 1, 'Item without an estimate can still change its alert setting');
  await call({ operation: 'setItemAlert', itemId, alertsEnabled: true });

  const sameDay = await call({ operation: 'createPurchase', itemName: 'RICE', purchasedOn: daysBefore(14), priceMinor: null, requestId: randomUUID() });
  assert(sameDay.items.length === 1 && sameDay.items[0].nextPurchaseDate === null, 'Same-day rows must count as one date');

  const second = await call({ operation: 'createPurchase', itemName: 'Rice', purchasedOn: daysBefore(7), priceMinor: 0, requestId: randomUUID() });
  assert(second.items[0].nextPurchaseDate === today && second.items[0].predictionConfidence === 'low', 'Two dates should predict today with low confidence');
  assert(second.dueItems.length === 1 && second.dueItems[0].lastRecordedPriceMinor === 0, 'Due item should show the last known zero price');
  const historyIds = second.purchases.map((purchase) => purchase.id).sort().join(',');

  const disabled = await call({ operation: 'setItemAlert', itemId, alertsEnabled: false });
  assert(disabled.items[0].alertsEnabled === false, 'Item alert should turn off');
  assert(disabled.purchases.map((purchase) => purchase.id).sort().join(',') === historyIds, 'Alert switch must not alter history');
  assert(disabled.dueItems.length === 1, 'Due estimate should remain visible in-app when push is disabled');
  const otherClient = await call({ operation: 'snapshot' });
  assert(otherClient.items[0].alertsEnabled === false, 'Other client should see the shared alert setting');

  const renewed = await call({ operation: 'createPurchase', itemName: 'Rice', purchasedOn: today, priceMinor: null, requestId: randomUUID() });
  assert(renewed.items[0].alertsEnabled === false, 'New purchase must preserve disabled alert setting');
  assert(renewed.items[0].predictionConfidence === 'standard' && renewed.items[0].nextPurchaseDate !== null, 'Three dates should produce a standard estimate');
  assert(renewed.dueItems.length === 0, 'New purchase should clear a due estimate');
  const newestId = renewed.purchases.find((purchase) => purchase.purchasedOn === today)?.id;
  assert(newestId, 'Newest purchase should be present');
  const edited = await call({ operation: 'updatePurchase', purchaseId: newestId, itemName: 'Rice', purchasedOn: daysBefore(1), priceMinor: null });
  assert(edited.items[0].nextPurchaseDate === daysBefore(-6), 'Editing a date should recalculate the median gap');
  const deleted = await call({ operation: 'deletePurchase', purchaseId: newestId });
  assert(deleted.items[0].nextPurchaseDate === today && deleted.dueItems.length === 1, 'Deleting a date should restore the earlier due estimate');
  console.log('Phase 4 prediction and item alert smoke check passed.');
} catch (error) {
  console.error('Phase 4 prediction and item alert smoke check failed:', error);
  process.exitCode = 1;
}
