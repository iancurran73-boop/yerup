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

/* The host's desk without a connection: keep the portal page and the app's files, so a refresh while the wifi is down still opens the desk.
   The page is always fetched fresh when there is a connection; the kept copy is only used when the fetch fails. */
const KEEP = 'yu-desk-v1';
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate' && url.pathname === '/portal' && !url.search) {
    e.respondWith(fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(KEEP).then((c) => c.put('/portal', copy)); } return res; }).catch(() => caches.match('/portal').then((hit) => hit || Response.error())));
  } else if (url.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(KEEP).then((c) => c.put(req, copy)); } return res; })));
  }
});
