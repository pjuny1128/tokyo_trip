// Offline shell for the route map. Positions and wait times never pass through the cache.
const V = 'tt-v3', SHELL = V + '-shell', TILES = V + '-tiles', TILE_MAX = 700;
const CDN = ['https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css', 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/4.7.1/maplibre-gl.min.js'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => Promise.all([c.add('./'), ...CDN.map(u => c.add(u).catch(() => {}))])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => !k.startsWith(V)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
async function trim(cache) {
  const ks = await cache.keys();
  for (let i = 0; i < ks.length - TILE_MAX; i++) await cache.delete(ks[i]);
}
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.pathname.endsWith('/ver.txt')) return; // version check: always from the network, never saved
  if (u.origin === location.origin) {
    // page and its own files: newest copy when online, saved copy when offline
    e.respondWith((r.mode === 'navigate' ? fetch(r.url, {cache: 'no-cache', credentials: 'same-origin'}) : fetch(r)).then(res => {
      if (res.ok) { const cp = res.clone(); caches.open(SHELL).then(c => c.put(r.mode === 'navigate' ? './' : r, cp)); }
      return res;
    }).catch(() => caches.match(r.mode === 'navigate' ? './' : r, {ignoreSearch: true}).then(m => m || Response.error())));
    return;
  }
  if (u.hostname === 'cdnjs.cloudflare.com') {
    e.respondWith(caches.match(r.url).then(m => m || fetch(r.url, {mode: 'cors', credentials: 'omit'}).then(res => {
      if (res.ok) { const cp = res.clone(); caches.open(SHELL).then(c => c.put(r.url, cp)); }
      return res;
    })));
    return;
  }
  if (u.hostname === 'tile.openstreetmap.org' || u.hostname.endsWith('.tile.openstreetmap.fr') || u.hostname === 'server.arcgisonline.com' || u.hostname === 'tiles.openfreemap.org') {
    // map tiles: saved copy first; otherwise fetch, keep a copy, and fall back to a plain request if that is refused
    e.respondWith(caches.open(TILES).then(c => c.match(r.url).then(m => m || fetch(r.url, {mode: 'cors', credentials: 'omit'}).then(res => {
      if (res.ok) { c.put(r.url, res.clone()).then(() => trim(c)); }
      return res;
    }).catch(() => fetch(r)))));
    return;
  }
  // wait-time sources and everything else: straight to the network
});
