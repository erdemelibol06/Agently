/*
 * Agently servis çalışanı: yalnızca bildirimler. Sayfaları önbelleğe almaz (uygulama her zaman güncel sürümle açılır).
 * Bildirim içeriği sunucuda şifrelenir, burada tarayıcı tarafından çözülmüş olarak gelir.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = { title: 'Agently', body: '', url: '/' };
  try {
    if (e.data) d = Object.assign(d, e.data.json());
  } catch (_) {
    // Bozuk içerik: varsayılan bildirim gösterilir (iOS her bildirimin gösterilmesini ister).
  }
  const url = typeof d.url === 'string' && d.url.startsWith('/') && !d.url.startsWith('//') ? d.url : '/';
  e.waitUntil(
    self.registration.showNotification(d.title || 'Agently', {
      body: d.body || '',
      tag: d.tag || undefined,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url },
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const c of all) {
        if (new URL(c.url).origin === self.location.origin) {
          await c.focus();
          c.postMessage({ type: 'agently-open', url });
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
