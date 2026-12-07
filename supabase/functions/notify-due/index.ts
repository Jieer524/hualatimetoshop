import { createClient } from '@supabase/supabase-js';
import * as WebPush from '@portable/web-push';
import { householdToday, subtractCalendarDays } from '../_shared/validation.ts';
import { predictItemPurchase, type PredictionPurchase } from '../_shared/prediction.ts';
import { allowedPushEndpoint, localHour, reminderPayload } from '../_shared/push.ts';

function secretKey(): string {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keys) return (JSON.parse(keys) as Record<string, string>).default;
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}

const secret = secretKey();
const url = Deno.env.get('SUPABASE_URL');
if (!url || !secret) throw new Error('Supabase service configuration missing');
const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

function authorized(request: Request): boolean {
  const supplied = request.headers.get('apikey') ?? '';
  if (!supplied || supplied.length !== secret.length) return false;
  let difference = 0;
  for (let i = 0; i < secret.length; i++) difference |= supplied.charCodeAt(i) ^ secret.charCodeAt(i);
  return difference === 0;
}

interface SubscriptionRow {
  id: string; household_id: string; endpoint: string; p256dh: string; auth_secret: string; locale: 'en' | 'zh-CN';
  households: { id: string; timezone: string; currency: string };
}

async function processHousehold(subscriptions: SubscriptionRow[], at: Date, vapid: { subject: string; publicKey: string; privateKey: string }, remaining: number): Promise<{ sent: number; attempted: number }> {
  const household = subscriptions[0].households;
  const today = householdToday(household.timezone, at);
  if (localHour(household.timezone, at) < 9) return { sent: 0, attempted: 0 };
  const oldest = subtractCalendarDays(today, 364);
  const { data: items, error: itemError } = await db.from('items').select('id,display_name,alerts_enabled')
    .eq('household_id', household.id).eq('alerts_enabled', true).limit(1000);
  if (itemError) throw itemError;
  if (!items?.length) return { sent: 0, attempted: 0 };
  const purchases: Array<{ item_id: string; purchased_on: string; price_minor: number | null; created_at: string }> = [];
  for (let start = 0; start < 5000; start += 1000) {
    const { data, error } = await db.from('purchases').select('item_id,purchased_on,price_minor,created_at')
      .eq('household_id', household.id).gte('purchased_on', oldest).lte('purchased_on', today)
      .order('purchased_on', { ascending: false }).order('created_at', { ascending: false })
      .range(start, start + 999);
    if (error) throw error;
    purchases.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const byItem = new Map<string, PredictionPurchase[]>();
  for (const purchase of purchases) {
    const list = byItem.get(purchase.item_id) ?? [];
    list.push({ purchasedOn: purchase.purchased_on, priceMinor: purchase.price_minor, recordedAt: purchase.created_at });
    byItem.set(purchase.item_id, list);
  }
  let sent = 0;
  let attempted = 0;
  for (const item of items) {
    const prediction = predictItemPurchase(byItem.get(item.id) ?? [], today);
    if (!prediction.nextPurchaseDate || prediction.nextPurchaseDate > today) continue;
    for (const subscription of subscriptions) {
      if (!allowedPushEndpoint(subscription.endpoint)) continue;
      const { data: claim, error: claimError } = await db.rpc('claim_notification_delivery', {
        p_household_id: household.id, p_item_id: item.id, p_subscription_id: subscription.id,
        p_predicted_for: prediction.nextPurchaseDate,
      });
      if (claimError) throw claimError;
      if (!claim) continue;
      attempted++;
      try {
        const result = await WebPush.send({
          subscription: { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth_secret } },
          payload: JSON.stringify(reminderPayload(item.display_name, prediction.nextPurchaseDate, today, prediction.lastRecordedPriceMinor, subscription.locale, household.currency)),
          vapid, ttl: 86_400, urgency: 'normal', signal: AbortSignal.timeout(5_000),
        });
        if (result.kind === 'gone') {
          const { error } = await db.from('push_subscriptions').delete().eq('id', subscription.id);
          if (error) throw error;
          continue;
        }
        const { error } = await db.from('notification_deliveries').update({ status: 'sent' }).eq('id', claim);
        if (error) throw error;
        sent++;
      } catch (error) {
        console.error('Push delivery failed', error);
        if (error instanceof WebPush.InvalidInputError) {
          const { error: deleteError } = await db.from('push_subscriptions').delete().eq('id', subscription.id);
          if (deleteError) throw deleteError;
        } else {
          const { error: updateError } = await db.from('notification_deliveries').update({ status: 'failed' }).eq('id', claim);
          if (updateError) throw updateError;
        }
      }
      if (attempted >= remaining) return { sent, attempted };
    }
  }
  return { sent, attempted };
}

Deno.serve(async (request) => {
  if (request.method !== 'POST' || !authorized(request)) return new Response(null, { status: 401 });
  const vapid = {
    publicKey: Deno.env.get('VAPID_PUBLIC_KEY') ?? '',
    privateKey: Deno.env.get('VAPID_PRIVATE_KEY') ?? '',
    subject: Deno.env.get('VAPID_SUBJECT') ?? '',
  };
  if (!vapid.publicKey || !vapid.privateKey || !vapid.subject) return new Response('VAPID configuration missing', { status: 503 });
  try {
    const { data, error } = await db.from('push_subscriptions')
      .select('id,household_id,endpoint,p256dh,auth_secret,locale,households!inner(id,timezone,currency)')
      .order('household_id').order('id').limit(1000);
    if (error) throw error;
    const byHousehold = new Map<string, SubscriptionRow[]>();
    for (const row of (data ?? []) as unknown as SubscriptionRow[]) {
      const list = byHousehold.get(row.household_id) ?? [];
      list.push(row);
      byHousehold.set(row.household_id, list);
    }
    let sent = 0;
    let attempted = 0;
    const now = new Date();
    for (const subscriptions of byHousehold.values()) {
      const result = await processHousehold(subscriptions, now, vapid, 20 - attempted);
      sent += result.sent;
      attempted += result.attempted;
      if (attempted >= 20) break;
    }
    return Response.json({ ok: true, sent });
  } catch (error) {
    console.error('Notify due failed', error);
    return Response.json({ ok: false }, { status: 503 });
  }
});
