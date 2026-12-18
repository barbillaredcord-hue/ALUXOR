// Vite embeds the build-specific public file list and revision before deployment.
const shell = /* BUILD_SHELL */ null;
const prefix = 'brtunegocio-shell-';
const cacheName = prefix + shell.revision;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(shell.files.map(path => new Request(path, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if ((key.startsWith(prefix) || /^brtunegocio-v\d+$/.test(key)) && key !== cacheName) {
        await caches.delete(key);
      }
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const path = url.pathname === '/index.html' ? '/' : url.pathname;
  if (!shell.files.includes(path)) return;
  if (url.search && (path !== '/' || [...url.searchParams.keys()].some(key => key !== 'v'))) return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(path);
    if (!cached) return fetch(request);
    if (path !== '/') return cached;
    try {
      const response = await fetch(request);
      return response.status >= 500 ? cached : response;
    } catch {
      return cached;
    }
  })());
});
