/* Yer Up: shows the "you're next" alert when the singer's phone is locked or in another app. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch (err) { /* no body */ }
  e.waitUntil(self.registration.showNotification(d.title || 'Yer Up', {
    body: d.body || '', tag: d.tag || 'yerup', renotify: true, vibrate: [250, 120, 250, 120, 500], data: { url: d.url || '/' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url.indexOf(url) !== -1 && 'focus' in c) return c.focus();
    return self.clients.openWindow(url);
  }));
});
