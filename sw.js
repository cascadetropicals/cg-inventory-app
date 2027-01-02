// Network-first with a 4 s race; cache name must equal VERSION in config.js. Always bypasses the browser HTTP cache (GitHub Pages sends max-age=600), otherwise a new release mixes old and new files.
const CACHE = 'cginv-v14';
const FILES = ['./', 'index.html', 'app.css', 'app.js', 'api.js', 'demo.js', 'i18n.js', 'config.js', 'scan.js', 'feedback.js', 'point.js', 'whatsnew.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'figtree-latin-wght-normal.woff2', 'bricolage-grotesque-latin-wght-normal.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  if (/zxing|html2canvas/.test(e.request.url)) {                                       // the barcode reader (1 MB) and the screenshot library never change within a release: phone copy first
    return e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; })));
  }
  e.respondWith(new Promise(res => {
    const t = setTimeout(() => caches.match(e.request, { ignoreSearch: true }).then(m => m && res(m)), 4000);
    fetch(e.request, { cache: 'no-store' }).then(r => { clearTimeout(t); const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); res(r); }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(m => res(m || Response.error())));
  }));
});
