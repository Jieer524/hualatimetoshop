import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const base = (process.env.TIMETOSHOP_SUPABASE_URL ?? 'http://127.0.0.1:54321').replace(/\/$/, '');
const endpoint = `${base}/functions/v1/household-api`;
const first = `phase5-a-${randomUUID().slice(0, 8)}`;
const second = `phase5-b-${randomUUID().slice(0, 8)}`;
const pushEndpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
const assert = (value, message) => { if (!value) throw new Error(message); };

async function call(householdName, operation) {
  const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ householdName, ...operation }) });
  const body = await response.json();
  assert(response.ok && body.ok, `${operation.operation}: ${JSON.stringify(body)}`);
  return body.data;
}

function sql(statement) {
  return execFileSync('docker', ['exec', 'supabase_db_time-to-shop', 'psql', '-U', 'postgres', '-At', '-c', statement], { encoding: 'utf8' }).trim();
}

const subscription = { operation: 'registerPush', endpoint: pushEndpoint, p256dh: 'A'.repeat(87), auth: 'B'.repeat(22), locale: 'en' };
try {
  await call(first, { operation: 'open' });
  await call(second, { operation: 'open' });
  const blocked = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ householdName: first, ...subscription, endpoint: 'https://127.0.0.1/internal' }) });
  assert(blocked.status === 400, 'Private or unknown push endpoint must be rejected');
  await call(first, subscription);
  assert(sql(`select count(*) from public.push_subscriptions s join public.households h on h.id=s.household_id where h.normalized_name='${first}'`) === '1', 'First household should own subscription');
  await call(second, { ...subscription, locale: 'zh-CN' });
  assert(sql(`select h.normalized_name||':'||s.locale from public.push_subscriptions s join public.households h on h.id=s.household_id where s.endpoint='${pushEndpoint}'`) === `${second}:zh-CN`, 'Switch must reassign device and locale');

  const now = new Date();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const previous = new Date(`${today}T00:00:00Z`); previous.setUTCDate(previous.getUTCDate() - 7);
  const itemName = 'Test rice';
  const data = await call(second, { operation: 'createPurchase', itemName, purchasedOn: previous.toISOString().slice(0, 10), priceMinor: 1200, requestId: randomUUID() });
  const itemId = data.items[0].id;
  const householdId = data.household.id;
  const subscriptionId = sql(`select id from public.push_subscriptions where endpoint='${pushEndpoint}'`);
  const claim = `public.claim_notification_delivery('${householdId}','${itemId}','${subscriptionId}','${today}')`;
  const firstClaim = sql(`select ${claim}`);
  assert(firstClaim.length === 36, 'First delivery should be claimed');
  assert(sql(`select ${claim}`) === '', 'Immediate repeat must not claim');
  sql(`update public.notification_deliveries set status='sent' where id='${firstClaim}'`);
  assert(sql(`select ${claim}`) === '', 'Sent delivery must never claim again');
  await call(second, { operation: 'unregisterPush', endpoint: pushEndpoint });
  assert(sql(`select count(*) from public.push_subscriptions where id='${subscriptionId}'`) === '0', 'Device should be removed');
  assert(sql(`select count(*) from public.notification_deliveries where id='${firstClaim}'`) === '0', 'Removing device should cascade delivery metadata');

  const denied = await fetch(`${base}/functions/v1/notify-due`, { method: 'POST' });
  assert(denied.status === 401, 'Scheduler endpoint must reject calls without secret');
  console.log('Phase 5 local checks passed: subscription transfer, locale, idempotent claim, removal, scheduler auth.');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
