import { afterEach, expect, it, vi } from 'vitest';
import { subscriptionUsesCurrentKey, vapidPublicKeyBytes } from '../../src/lib/push';

afterEach(() => vi.unstubAllEnvs());

it('recognizes the current VAPID key and detects a rotated key', () => {
  vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'AQID');
  expect([...vapidPublicKeyBytes()]).toEqual([1, 2, 3]);
  const subscription = { options: { applicationServerKey: Uint8Array.from([1, 2, 3]).buffer } } as PushSubscription;
  expect(subscriptionUsesCurrentKey(subscription)).toBe(true);
  vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'AQIE');
  expect(subscriptionUsesCurrentKey(subscription)).toBe(false);
});
