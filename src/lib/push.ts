export function vapidPublicKeyBytes(): Uint8Array<ArrayBuffer> {
  const key = import.meta.env.VITE_VAPID_PUBLIC_KEY as string;
  const padding = '='.repeat((4 - key.length % 4) % 4);
  const decoded = atob((key + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(new ArrayBuffer(decoded.length));
  for (let index = 0; index < decoded.length; index++) bytes[index] = decoded.charCodeAt(index);
  return bytes;
}

export function subscriptionUsesCurrentKey(subscription: PushSubscription): boolean {
  const saved = subscription.options.applicationServerKey;
  if (!saved) return false;
  const current = vapidPublicKeyBytes();
  const bytes = new Uint8Array(saved);
  return bytes.length === current.length && bytes.every((value, index) => value === current[index]);
}
