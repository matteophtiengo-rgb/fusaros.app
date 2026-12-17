// Cache delle app Fusaro: apertura veloce e funzionamento anche con rete scarsa.
// Le pagine si aggiornano sempre dalla rete quando è disponibile (rete prima, cache se manca).
// La rete va interrogata ogni volta (cache: 'no-cache' = si controlla che il file non sia cambiato, 304 se uguale):
// senza, il browser teneva per 10 minuti la copia vecchia dopo ogni aggiornamento (GitHub Pages: max-age=600).
const CACHE = 'fusaro-v3';
let token = null;   // permesso di lettura dei file, passato dalle pagine (shared/ponte.js)
self.addEventListener('message', e => { if (e.data && e.data.tipo === 'token') token = e.data; });
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // File caricati dalle app: …/_blob/<app>/<id> → archivio file di Supabase con il permesso dell'utente
  const blob = u.origin === location.origin && u.pathname.match(/\/_blob\/(.+)$/);
  if (blob) {
    e.respondWith(token
      ? fetch(`${token.url}/storage/v1/object/authenticated/allegati/${blob[1]}`, { headers: { Authorization: 'Bearer ' + token.token, apikey: token.chiave } })
      : new Response('', { status: 401 }));
    return;
  }
  const statico = u.origin === location.origin || u.hostname === 'cdn.jsdelivr.net';
  if (!statico || u.hostname.endsWith('supabase.co')) return;   // i dati non si mettono in cache
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
