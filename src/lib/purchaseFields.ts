export const maxPriceMinor = 1_000_000_000;

export function normalizeItemName(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ');
}

export function currencyDigits(currency: string): number {
  return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
}

export function parsePriceMinor(value: string, currency: string): number | null {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const digits = currencyDigits(currency);
  const pattern = digits === 0 ? /^\d+$/ : new RegExp(`^\\d+(?:\\.\\d{1,${digits}})?$`);
  if (!pattern.test(trimmed)) throw new Error('invalid_price');
  const [whole, fraction = ''] = trimmed.split('.');
  const minor = BigInt(whole) * (10n ** BigInt(digits)) + BigInt(fraction.padEnd(digits, '0') || '0');
  if (minor > BigInt(maxPriceMinor)) throw new Error('price_too_large');
  return Number(minor);
}

export function priceInputValue(priceMinor: number | null, currency: string): string {
  if (priceMinor === null) return '';
  const digits = currencyDigits(currency);
  const factor = 10 ** digits;
  const whole = Math.floor(priceMinor / factor).toString();
  return digits === 0 ? whole : `${whole}.${(priceMinor % factor).toString().padStart(digits, '0')}`;
}

export function formatPrice(priceMinor: number | null, currency: string, locale: string): string | null {
  if (priceMinor === null) return null;
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(priceMinor / (10 ** currencyDigits(currency)));
}

export function formatPurchaseDate(value: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
}

export function householdToday(timezone: string, at = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(at);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function subtractDays(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

export function validPurchaseDate(value: string, timezone: string, at = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return false;
  const today = householdToday(timezone, at);
  return value >= subtractDays(today, 364) && value <= today;
}
