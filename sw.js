// Guarda os arquivos do app para abrir sem internet. Dados do grupo sempre vêm da rede.
const CACHE = 'amigo-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  const fonte = url.hostname.endsWith('gstatic.com') || url.hostname.endsWith('googleapis.com');
  if (req.method !== 'GET' || (url.origin !== location.origin && !fonte)) return;

  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const guardado = await cache.match(req, { ignoreSearch: url.origin === location.origin });
      const daRede = fetch(req).then((res) => {
        if (res.ok || res.type === 'opaque') {
          const chave = url.origin === location.origin ? url.origin + url.pathname : req;
          cache.put(chave, res.clone());
        }
        return res;
      });
      if (guardado) { daRede.catch(() => {}); return guardado; }
      return daRede;
    })
  );
});
