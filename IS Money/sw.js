const CACHE_NAME = 'money-pwa-v3';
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
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then((res) => res || fetch(e.request)));
});
