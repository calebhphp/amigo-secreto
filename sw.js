// Guarda os arquivos do app para abrir sem internet. Dados do grupo sempre vêm da rede.
const CACHE = 'amigo-v5';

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
      const pagina = req.mode === 'navigate';
      const guardado = await cache.match(req, { ignoreSearch: pagina });
      const daRede = fetch(req).then((res) => {
        if (res.ok || res.type === 'opaque') {
          cache.put(pagina ? url.origin + url.pathname : req, res.clone());
        }
        return res;
      });
      // A página vem da rede quando há internet; o resto abre do cache e atualiza por trás.
      if (pagina) return daRede.catch(() => guardado);
      if (guardado) { daRede.catch(() => {}); return guardado; }
      return daRede;
    })
  );
});
