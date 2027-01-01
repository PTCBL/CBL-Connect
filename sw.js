const CACHE_NAME = 'pakan-cbl-v248';
const urlsToCache = [
  './',
  './index.html',
  './styles.css',
  './app_core.js',
  './app_piutang_grosir.js',
  './app_transaksi_pdf.js',
  './app_operasional_admin.js',
  './manifest.json',
  './bapera_logic.js',
  './pakan_analytic_logic.js',
  './lap_kapling_logic.js',
  './jurnal_logic.js',
  './po_logic.js',
  './trip_logic.js',
  './trip_dompet_logic.js',
  './ttd_digital_logic.js',
  './trip_admin_logic.js',
  './trip_report_logic.js',
  './push_logic.js',
  './tips_logic.js',
  './doc_scanner_logic.js',
  './ai_bukti_logic.js',
  './dompet_rembes_logic.js',
  './piutang_chart_logic.js',
  './analytics_growth_logic.js',
  './desa_cbl.geojson'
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

// Web Push Notification: tampilkan banner di Notification Center HP meski aplikasi ditutup
self.addEventListener('push', event => {
  let data = { title: 'CBL Connect', body: 'Ada pembaruan operasional baru.', url: './', tag: 'cbl-notif' };
  try {
    if (event.data) {
      let parsed = event.data.json();
      data = Object.assign(data, parsed || {});
    }
  } catch (e) {
    try { data.body = event.data.text(); } catch (e2) { }
  }

  const isOrderKruNotif = String(data.tag || '').startsWith('order-') || String(data.url || '').includes('go=driver');
  const options = {
    body: data.body,
    icon: data.icon || './icon-192.png',
    badge: data.badge || './icon-192.png',
    tag: data.tag || 'cbl-notif',
    renotify: true,
    vibrate: [200, 100, 200],
    data: { url: data.url || './', tag: data.tag || 'cbl-notif' }
  };
  if (isOrderKruNotif) {
    options.actions = [
      { action: 'berangkat', title: '🚚 Langsung Berangkat' },
      { action: 'cek', title: '📋 Cek Orderan' }
    ];
  }

  event.waitUntil(self.registration.showNotification(data.title || 'CBL Connect', options));
});

// Buka atau fokuskan aplikasi saat notifikasi di-tap (beserta aksi tombol di Android)
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const baseUrl = (event.notification.data && event.notification.data.url) ? event.notification.data.url : './';
  const clickedAction = event.action || 'open';
  const targetUrl = (clickedAction === 'berangkat' && !baseUrl.includes('action='))
    ? (baseUrl + (baseUrl.includes('?') ? '&' : '?') + 'action=berangkat')
    : baseUrl;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({ type: 'CBL_NOTIF_OPEN', url: targetUrl, action: clickedAction });
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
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
