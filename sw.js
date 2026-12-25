// Offline support: serve from cache, refresh the cache in the background for next time.
const CACHE = 'manga-shelf-v1';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'icons/180.png', 'icons/512.png',
  ...['app', 'guide', 'import', 'reader', 'source', 'store', 'zip'].map(n => `js/${n}.js`),
  ...['inflate.js', 'pdf.min.js', 'pdf.worker.min.js', 'unrar-worker.js', 'unrar.wasm'].map(n => `vendor/${n}`)];
addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('manga-shelf') && n !== CACHE).map(n => caches.delete(n)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net;
  }));
});
