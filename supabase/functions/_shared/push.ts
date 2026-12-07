// Restrict the public API to browser push providers so it cannot be used as an SSRF proxy.
export function allowedPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return false;
    const host = url.hostname.toLowerCase();
    return host === 'fcm.googleapis.com' || host === 'updates.push.services.mozilla.com' ||
      host === 'updates-push.services.mozilla.com' ||
      (host.endsWith('.push.apple.com') && host !== '.push.apple.com');
  } catch { return false; }
}

export async function endpointHash(endpoint: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function localHour(timezone: string, at = new Date()): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', hourCycle: 'h23' }).format(at));
}

export function reminderPayload(itemName: string, predictedFor: string, today: string, priceMinor: number | null, locale: 'en' | 'zh-CN', currency = 'MYR') {
  const overdue = predictedFor < today;
  const price = priceMinor === null ? '' : new Intl.NumberFormat(locale, { style: 'currency', currency }).format(priceMinor / 100);
  const title = locale === 'zh-CN' ? `可能需要购买：${itemName}` : `May need to buy: ${itemName}`;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${predictedFor}T12:00:00Z`));
  const body = locale === 'zh-CN'
    ? `${overdue ? '预计日期已过' : '预计今天购买'}（${date}）。${price ? `上次记录价格：${price}。` : ''}`
    : `${overdue ? 'Estimated date has passed' : 'Estimated for today'} (${date}).${price ? ` Last recorded price: ${price}.` : ''}`;
  return { title, body, tag: `due-${predictedFor}-${itemName}` };
}
