import { randomUUID } from 'node:crypto';
import { execSync, execFileSync } from 'node:child_process';

const base = (process.env.TIMETOSHOP_SUPABASE_URL ?? 'http://127.0.0.1:54321').replace(/\/$/, '');
const householdName = `phase5-sender-${randomUUID().slice(0, 8)}`;
const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const sql = (statement) => execFileSync('docker', ['exec', 'supabase_db_time-to-shop', 'psql', '-U', 'postgres', '-At', '-c', statement], { encoding: 'utf8' }).trim();
async function call(operation) {
  const response = await fetch(`${base}/functions/v1/household-api`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ householdName, ...operation }) });
  const result = await response.json();
  assert(response.ok && result.ok, JSON.stringify(result));
}

const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
const part = (name) => parts.find((entry) => entry.type === name)?.value;
const today = `${part('year')}-${part('month')}-${part('day')}`;
const hour = Number(part('hour'));
if (hour < 9) {
  console.log('Sender check skipped before 09:00 household time.');
} else {
  try {
    await call({ operation: 'open' });
    for (const days of [14, 7]) {
      const date = new Date(`${today}T00:00:00Z`); date.setUTCDate(date.getUTCDate() - days);
      await call({ operation: 'createPurchase', itemName: 'Invalid push test', purchasedOn: date.toISOString().slice(0, 10), priceMinor: null, requestId: randomUUID() });
    }
    await call({ operation: 'registerPush', endpoint, p256dh: 'A'.repeat(87), auth: 'B'.repeat(22), locale: 'en' });
    const status = JSON.parse(execSync('npx supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
    const response = await fetch(`${base}/functions/v1/notify-due`, { method: 'POST', headers: { apikey: status.SECRET_KEY } });
    const result = await response.json();
    assert(response.ok && result.ok, `Sender failed: ${JSON.stringify(result)}`);
    assert(sql(`select count(*) from public.push_subscriptions where endpoint='${endpoint}'`) === '0', 'Malformed subscription should be removed');
    console.log('Phase 5 sender check passed: due item processed and malformed subscription removed.');
  } catch (error) { console.error(error); process.exitCode = 1; }
}
