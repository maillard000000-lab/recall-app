// Offline app shell for the standalone build (not used inside a claude.ai Artifact).
// Bump VERSION when this file changes; the app's own files are re-fetched on every visit anyway.
const VERSION = 'v5';
const CACHE = 'recall-shell-' + VERSION;
const CORE = ['./', './index.html', './manifest.webmanifest', './favicon.png', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png', './badge.png'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(CORE);
    // also cache the hashed JS/CSS the page needs, so the very first install already works offline
    const html = await (await fetch('./index.html', { cache: 'no-store' })).text();
    const assets = [...html.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+)"/g)].map((m) => './' + m[1]);
    await c.addAll(assets);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.includes('/api/')) return; // never cache AI / image / TTS calls
  if (url.pathname.endsWith('.apk')) return; // app download: straight from the network
  if (url.origin === location.origin) {
    if (url.pathname.includes('/assets/')) {
      // hashed file names never change: cache first
      e.respondWith(caches.match(req, { ignoreVary: true }).then((r) => r || fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; })));
      return;
    }
    // pages and icons: network first so updates arrive, cache when offline
    e.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; })
      .catch(() => caches.match(req, { ignoreVary: true }).then((r) => r || caches.match('./index.html', { ignoreVary: true }))));
  } else if (/fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net/.test(url.host)) {
    e.respondWith(caches.match(req, { ignoreVary: true }).then((r) => r || fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; })));
  }
});

// Study reminders sent by the push server (arrive even when the app is closed).
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'RECALL', {
    body: d.body || '오늘의 단어 학습을 시작해 볼까요?',
    icon: './icon-192.png',
    badge: './badge.png',
    tag: 'recall-daily',
    data: { url: d.url || './' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
    const w = ws.find((c) => c.url.startsWith(self.registration.scope));
    if (w) { w.navigate(url).catch(() => undefined); return w.focus(); }
    return self.clients.openWindow(url);
  }));
});
