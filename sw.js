/* Shahs' Collection — offline support */
const VER = 'shahs-customer-v3';
const CORE = ['./', 'index.html', 'services.html', 'contact.html', 'css/style.css', 'js/config.js', 'js/products.js', 'js/firebase-config.js', 'js/db.js', 'js/app.js',
  'img/brand/logo-wordmark.webp', 'img/brand/emblem-512.webp', 'img/brand/emblem-900.webp'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VER).then(c => Promise.all(CORE.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== VER).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const url = new URL(r.url);
  if (!/^https?:$/.test(url.protocol)) return;
  // only our own files and the Google Fonts are cached; database and map calls always go to the network
  if (url.origin !== location.origin && !/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) return;
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).then(res => { const cp = res.clone(); caches.open(VER).then(c => c.put(r, cp)); return res; }).catch(() => caches.match(r).then(m => m || caches.match('index.html'))));
    return;
  }
  e.respondWith(caches.match(r).then(hit => {
    const net = fetch(r).then(res => { if (res && (res.ok || res.type === 'opaque')) { const cp = res.clone(); caches.open(VER).then(c => c.put(r, cp)); } return res; }).catch(() => hit);
    return hit || net;
  }));
});
