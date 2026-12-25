// Offline-Betrieb. Bei jeder Änderung an den Dateien VERSION erhöhen, sonst bleibt die alte Fassung auf dem Handy.
const VERSION = 'trainingsplanung-3';
const DATEIEN = ['./', 'style.css', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  ...['app', 'jahr', 'einstellungen', 'diagramm', 'helfer', 'datum', 'modell', 'rechnen', 'periodisierung', 'speicher', 'sync', 'konfig', 'kartei', 'vorlagen', 'phasen', 'sportler', 'phasenseite'].map((n) => `js/${n}.js`)];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(DATEIEN.map((d) => new Request(d, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((k) => Promise.all(k.filter((n) => n.startsWith('trainingsplanung-') && n !== VERSION).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request)));
});
