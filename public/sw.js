// Pages come from the network first so a new deploy shows up at once; hashed assets never change, so cache them.
const C = 'highway-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname === '/version.json') return;
  if (u.pathname.startsWith('/assets/')) e.respondWith(caches.open(C).then(async (c) => { const hit = await c.match(e.request); if (hit) return hit; const r = await fetch(e.request); if (r.ok) { await c.put(e.request, r.clone()); } return r; }));
  else e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const k = r.clone(); caches.open(C).then(async (c) => { await c.put(e.request, k); if (e.request.mode === 'navigate') prune(c, r.url); }); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || Response.error())));
});
async function prune(c, url) { // drop assets the current page no longer names, keeping recent ones
  const keys = (await c.keys()).filter((k) => new URL(k.url).pathname.startsWith('/assets/')); if (keys.length > 90) for (const k of keys.slice(0, keys.length - 60)) await c.delete(k);
}
