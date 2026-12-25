// Abre sem internet. Com internet, usa sempre a versão mais nova.
const CACHE = 'consultor-v1';
const ARQUIVOS = ['./', 'style.css', 'app.js', 'core.js', 'dados.js', 'leitor.js', 'config.js', 'manifest.webmanifest', 'icone-180.png', 'icone-192.png', 'icone-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('consultor-v') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const guardado = () => caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true }));
  e.respondWith((async () => {
    try {
      const r = await fetch(e.request, { cache: 'no-cache', signal: AbortSignal.timeout(4000) });
      if (r.ok) { const copia = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copia))); return r; }
      return (await guardado()) ?? r;
    } catch { return (await guardado()) ?? Response.error(); }
  })());
});
