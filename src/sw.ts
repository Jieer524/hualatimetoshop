/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare let self: ServiceWorkerGlobalScope;

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')));

interface ReminderPayload { title: string; body: string; tag: string }

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let message: ReminderPayload;
  try {
    message = event.data.json() as ReminderPayload;
    if (typeof message.title !== 'string' || typeof message.body !== 'string' || typeof message.tag !== 'string') return;
  } catch { return; }
  event.waitUntil(self.registration.showNotification(message.title.slice(0, 120), {
    body: message.body.slice(0, 300),
    tag: message.tag.slice(0, 120),
    icon: '/icons/icon.svg',
    data: { url: '/items' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const destination = new URL('/items', self.location.origin).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin) {
        await client.navigate(destination);
        await client.focus();
        return;
      }
    }
    await self.clients.openWindow(destination);
  })());
});
