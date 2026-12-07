import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const base = (process.env.TIMETOSHOP_SUPABASE_URL ?? 'http://127.0.0.1:54321').replace(/\/$/, '');
const endpoint = `${base}/functions/v1/household-api`;
const source = `phase6-source-${randomUUID().slice(0, 8)}`;
const target = `phase6-target-${randomUUID().slice(0, 8)}`;
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const sql = (query) => execFileSync('docker', ['exec', 'supabase_db_time-to-shop', 'psql', '-U', 'postgres', '-At', '-c', query], { encoding: 'utf8' }).trim();

async function call(householdName, operation, expected = 200) {
  const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ householdName, ...operation }) });
  const body = await response.json();
  assert(response.status === expected, `${operation.operation} expected ${expected}, got ${response.status}: ${JSON.stringify(body)}`);
  return body;
}

const dateParts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
const part = (type) => dateParts.find((entry) => entry.type === type).value;
const today = `${part('year')}-${part('month')}-${part('day')}`;
function shift(days) { const date = new Date(`${today}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); }

try {
  await call(source, { operation: 'open' });
  await call(target, { operation: 'open' });
  for (const days of [-14, -7]) {
    await call(source, { operation: 'createPurchase', itemName: 'Rice', purchasedOn: shift(days), priceMinor: days === -14 ? null : 1250, requestId: randomUUID() });
  }
  const sourceSnapshot = (await call(source, { operation: 'snapshot' })).data;
  await call(source, { operation: 'setItemAlert', itemId: sourceSnapshot.items[0].id, alertsEnabled: false });
  const freshSource = (await call(source, { operation: 'snapshot' })).data;
  const backup = {
    formatVersion: 1, exportedAt: new Date().toISOString(),
    household: { name: source, currency: 'MYR', timezone: 'Asia/Kuala_Lumpur' },
    items: freshSource.items.map((item) => ({ id: item.sourceId ?? item.id, name: item.name, alertsEnabled: item.alertsEnabled })),
    purchases: freshSource.purchases.map((purchase) => ({ id: purchase.sourceId ?? purchase.id, itemId: freshSource.items.find((item) => item.id === purchase.itemId).id, purchasedOn: purchase.purchasedOn, priceMinor: purchase.priceMinor })),
  };
  const first = (await call(target, { operation: 'importBackup', backup, includeLikely: false })).data;
  assert(first.items.length === 1 && first.purchases.length === 2 && first.items[0].alertsEnabled === false, 'Empty destination must receive portable data');
  assert(first.purchases.every((purchase) => backup.purchases.some((entry) => entry.id === purchase.sourceId)), 'Imported source IDs must be retained');
  const second = (await call(target, { operation: 'importBackup', backup, includeLikely: false })).data;
  assert(second.purchases.length === 2, 'Repeated JSON import must not duplicate purchases');
  const conflictingId = { ...backup, purchases: [{ ...backup.purchases[0], priceMinor: 999 }] };
  await call(target, { operation: 'importBackup', backup: conflictingId, includeLikely: false }, 400);
  assert((await call(target, { operation: 'snapshot' })).data.purchases.length === 2, 'Conflicting stable ID must reject without changes');

  const duplicate = { ...backup, purchases: [{ ...backup.purchases[0], id: randomUUID() }] };
  const skipped = (await call(target, { operation: 'importBackup', backup: duplicate, includeLikely: false })).data;
  assert(skipped.purchases.length === 2, 'Likely duplicate should be skipped by default');
  const included = (await call(target, { operation: 'importBackup', backup: duplicate, includeLikely: true })).data;
  assert(included.purchases.length === 3, 'User choice should include likely duplicate');

  const csv = (await call(target, { operation: 'importCsv', rows: [
    { itemName: 'Rice', purchasedOn: shift(-7), priceMinor: 1250 },
    { itemName: 'Milk', purchasedOn: today, priceMinor: 0 },
    { itemName: 'Expired only', purchasedOn: shift(-365), priceMinor: null },
  ], includeLikely: false })).data;
  assert(csv.purchases.length === 4 && csv.items.length === 2, 'CSV should skip likely and expired rows without creating an empty item');

  const invalid = { ...backup, items: [{ id: randomUUID(), name: 'Rollback item', alertsEnabled: true }], purchases: [
    { id: randomUUID(), itemId: backup.items[0].id, purchasedOn: today, priceMinor: null },
  ] };
  const rejected = await call(target, { operation: 'importBackup', backup: invalid, includeLikely: false }, 400);
  assert(rejected.error.code === 'invalid_input', 'Unknown item reference should be rejected');
  const unchanged = (await call(target, { operation: 'snapshot' })).data;
  assert(unchanged.items.length === 2 && unchanged.purchases.length === 4, 'Rejected import must save nothing');

  const futureBackup = { ...backup, items: [{ id: randomUUID(), name: 'Atomic item', alertsEnabled: true }] };
  futureBackup.purchases = [
    { id: randomUUID(), itemId: futureBackup.items[0].id, purchasedOn: today, priceMinor: 100 },
    { id: randomUUID(), itemId: futureBackup.items[0].id, purchasedOn: shift(1), priceMinor: 100 },
  ];
  await call(target, { operation: 'importBackup', backup: futureBackup, includeLikely: false }, 400);
  const afterRollback = (await call(target, { operation: 'snapshot' })).data;
  assert(afterRollback.items.length === 2 && afterRollback.purchases.length === 4, 'Failed transaction must roll back inserted item and purchase');

  const expiredId = randomUUID();
  sql(`insert into public.purchases(id,household_id,item_id,purchased_on) values('${expiredId}','${afterRollback.household.id}','${afterRollback.items[0].id}','${shift(-365)}')`);
  await call(target, { operation: 'snapshot' });
  assert(sql(`select count(*) from public.purchases where id='${expiredId}'`) === '0', 'Expired purchase must be physically removed on access');
  const bucket = `phase6-old-${randomUUID()}`;
  sql(`insert into public.api_rate_buckets(bucket_key,window_start,kind,hits) values('${bucket}',now()-interval '2 days','read',1)`);
  sql('select public.purge_expired_all()');
  assert(sql(`select count(*) from public.api_rate_buckets where bucket_key='${bucket}'`) === '0', 'Daily retention job must clean old rate buckets');
  console.log('Phase 6 local checks passed: JSON round trip, repeat import, likely duplicate choice, CSV, atomic rollback, physical retention.');
} catch (error) { console.error(error); process.exitCode = 1; }
