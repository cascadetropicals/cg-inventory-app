// Network-first with a 4 s race; cache name must equal VERSION in config.js.
const CACHE = 'cginv-v2';
const FILES = ['./', 'index.html', 'app.css', 'app.js', 'api.js', 'demo.js', 'i18n.js', 'config.js', 'manifest.webmanifest', 'icon.svg', 'figtree-latin-wght-normal.woff2', 'bricolage-grotesque-latin-wght-normal.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(new Promise(res => {
    const t = setTimeout(() => caches.match(e.request).then(m => m && res(m)), 4000);
    fetch(e.request).then(r => { clearTimeout(t); const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); res(r); }).catch(() => caches.match(e.request).then(m => res(m || Response.error())));
  }));
});
