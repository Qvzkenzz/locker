// Locker service worker: shows message notifications. It doesn't cache anything, so the site always loads fresh.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil((async () => {
    const apple = /iPhone|iPad|Macintosh/.test(self.navigator.userAgent) && !/Chrome|Android/.test(self.navigator.userAgent);
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // If Locker is open and on screen, the page shows its own banner instead. Apple needs a notification for every push.
    if (!apple && open.some((c) => c.focused && c.visibilityState === 'visible')) return;
    await self.registration.showNotification(d.title || 'Locker', {
      body: d.body || 'New message',
      tag: d.tag || 'locker',
      renotify: true,
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      data: { room: d.room || null },
    });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const room = e.notification.data && e.notification.data.room;
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of open) {
      if ('focus' in c) { await c.focus(); c.postMessage({ type: 'open', room }); return; }
    }
    const url = new URL('./' + (room ? '?room=' + encodeURIComponent(room) : '') + '#chat', self.registration.scope);
    await self.clients.openWindow(url.href);
  })());
});
