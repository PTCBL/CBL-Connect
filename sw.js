const CACHE_NAME = 'pakan-cbl-v131';
const urlsToCache = [
  './',
  './index.html',
  './manifest.json',
  './bapera_logic.js',
  './pakan_analytic_logic.js',
  './lap_kapling_logic.js',
  './jurnal_logic.js',
  './po_logic.js',
  './trip_logic.js',
  './doc_scanner_logic.js',
  './dompet_rembes_logic.js',
  './piutang_chart_logic.js',
  './analytics_growth_logic.js'
];

// Install cache versi baru (tunggu konfirmasi tombol "Perbarui & Restart" jika sudah ada SW aktif)
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(urlsToCache))
  );
});

// Bersihkan memori versi lama (v1, v2) otomatis & claim clients
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.filter(name => name !== CACHE_NAME).map(name => caches.delete(name))
      );
    }).then(() => self.clients.claim())
  );
});

// Tangkap pesan dari aplikasi jika tombol "Perbarui" ditekan
self.addEventListener('message', event => {
  if (event.data && event.data.action === 'skipWaiting') {
    self.skipWaiting();
  }
});

// Strategi: Jaringan Utama, Offline sebagai Cadangan (Network First + ignoreSearch agar ?v= tetap cocok di cache)
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then(networkRes => {
        if (networkRes && networkRes.ok && event.request.url.startsWith(self.location.origin)) {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone)).catch(() => {});
        }
        return networkRes;
      })
      .catch(async () => {
        const cached = await caches.match(event.request, { ignoreSearch: true });
        if (cached) return cached;
        return new Response('', { status: 503, statusText: 'Offline' });
      })
  );
});
