// Reçoit les notifications, même quand l'application est fermée
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let m = {}; try { m = e.data.json(); } catch { }
  e.waitUntil(self.registration.showNotification(m.titre || "Ema's Tolo", { body: m.corps || '', tag: m.sujet, renotify: !!m.sujet, ...(['table', 'faim', 'paniers'].includes(m.sujet) ? { vibrate: [300, 150, 300, 150, 600] } : {}), icon: 'icone-192.png', data: { page: m.page || '#/' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data.page, self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async l => {
    const c = l[0]; if (!c) return self.clients.openWindow(url);
    await c.focus(); c.postMessage({ page: e.notification.data.page });
  }));
});
