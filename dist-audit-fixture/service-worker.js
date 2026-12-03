const CACHE_PREFIX = 'adamia-offline-';
const CACHE_NAME = CACHE_PREFIX + '1';
const OFFLINE = '/offline.html';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME)
    .then(cache => cache.add(new Request(OFFLINE, { cache: 'reload' })))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(names => Promise.all(names.filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME).map(name => caches.delete(name))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate' || new URL(request.url).origin !== self.location.origin) return;
  // Pages and API responses always come from the network. Only the public offline notice is stored.
  event.respondWith(fetch(request).catch(async () => {
    const page = await (await caches.open(CACHE_NAME)).match(OFFLINE);
    return page || new Response('Conéctate a internet para abrir AdamIA.', {
      status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }));
});
