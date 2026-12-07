import { randomUUID } from 'node:crypto';

const base = (process.env.TIMETOSHOP_SUPABASE_URL ?? 'http://127.0.0.1:54321').replace(/\/$/, '');
const endpoint = `${base}/functions/v1/household-api`;
const suffix = randomUUID().slice(0, 8);
const householdName = `phase2-${suffix}`;
const otherName = `other-${suffix}`;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function call(body, expectedStatus = 200) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  assert(response.status === expectedStatus, `${body.operation}: expected HTTP ${expectedStatus}, received ${response.status}: ${JSON.stringify(result)}`);
  return result;
}

const dateParts = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
}).formatToParts(new Date());
const datePart = (type) => dateParts.find((part) => part.type === type).value;
const today = `${datePart('year')}-${datePart('month')}-${datePart('day')}`;

try {
  const first = await call({ operation: 'open', householdName });
  assert(first.ok && first.data.purchases.length === 0, 'New household should start empty');
  const secondDevice = await call({ operation: 'snapshot', householdName: householdName.toUpperCase() });
  assert(secondDevice.ok && secondDevice.data.household.id === first.data.household.id, 'Name normalization should reach one household');

  const created = await call({ operation: 'createPurchase', householdName, itemName: 'Milk', purchasedOn: today, priceMinor: 1234, requestId: randomUUID() });
  assert(created.ok && created.data.purchases.length === 1, 'Purchase should be created');
  const itemId = created.data.items[0].id;
  const purchaseId = created.data.purchases[0].id;
  const shared = await call({ operation: 'snapshot', householdName: householdName.toUpperCase() });
  assert(shared.ok && shared.data.purchases[0].id === purchaseId, 'Second client should see the write');

  const other = await call({ operation: 'open', householdName: otherName });
  assert(other.ok && other.data.purchases.length === 0 && other.data.household.id !== first.data.household.id, 'Other household should be isolated');
  const crossHouseholdEdit = await call({ operation: 'deletePurchase', householdName: otherName, purchaseId }, 404);
  assert(!crossHouseholdEdit.ok && crossHouseholdEdit.error.code === 'not_found', 'Other household must not delete this purchase');
  const stillShared = await call({ operation: 'snapshot', householdName });
  assert(stillShared.ok && stillShared.data.purchases[0].id === purchaseId, 'Blocked cross-household edit must leave history intact');

  const alertOff = await call({ operation: 'setItemAlert', householdName, itemId, alertsEnabled: false });
  assert(alertOff.ok && alertOff.data.items[0].alertsEnabled === false, 'Alert switch should turn off');
  const updated = await call({ operation: 'updatePurchase', householdName, purchaseId, itemName: 'Milk', purchasedOn: today, priceMinor: null });
  assert(updated.ok && updated.data.items[0].alertsEnabled === false && updated.data.purchases[0].priceMinor === null, 'History edit should preserve alert setting and nullable price');

  const invalid = await call({ operation: 'createPurchase', householdName, itemName: 'Milk', purchasedOn: '2026-02-30', priceMinor: null, requestId: randomUUID() }, 400);
  assert(!invalid.ok && invalid.error.code === 'invalid_input', 'Malformed date should be rejected');

  const deleted = await call({ operation: 'deletePurchase', householdName, purchaseId });
  assert(deleted.ok && deleted.data.purchases.length === 0 && deleted.data.items[0].alertsEnabled === false, 'Delete should preserve item alert setting');
  console.log('Phase 2 API smoke check passed.');
} catch (error) {
  console.error('Phase 2 API smoke check failed:', error);
  process.exitCode = 1;
}
