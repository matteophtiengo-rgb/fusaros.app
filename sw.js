// Cache delle app Fusaro: apertura veloce e funzionamento anche con rete scarsa.
// Le pagine si aggiornano sempre dalla rete quando è disponibile (rete prima, cache se manca).
const CACHE = 'fusaro-v1';
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const statico = u.origin === location.origin || u.hostname === 'cdn.jsdelivr.net';
  if (!statico || u.hostname.endsWith('supabase.co')) return;   // i dati non si mettono in cache
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
