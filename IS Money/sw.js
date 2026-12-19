const CACHE_NAME = 'money-pwa-v4';
const ASSETS = [
  './',
  './auth.html',
  './index.html',
  './funds.html',
  './loans.html',
  './reports.html',
  './settings.html',
  './css/style.css',
  './js/config.js',
  './js/auth.js',
  './js/db.js',
  './js/app.js',
  './manifest.json',
  './assets/IS Logo.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  e.respondWith(caches.match(e.request).then((res) => res || fetch(e.request)));
});
