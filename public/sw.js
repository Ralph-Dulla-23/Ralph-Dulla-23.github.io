const STATIC_CACHE = 'diary-static-v2';
const COVER_CACHE = 'diary-covers-v2';
const MAX_COVER_ENTRIES = 150;

const COVER_HOSTS = new Set([
  'covers.openlibrary.org',
  'shared.akamai.steamstatic.com',
  'shared.fastly.steamstatic.com',
  'avatars.fastly.steamstatic.com',
  'upload.wikimedia.org',
  'is1-ssl.mzstatic.com',
]);

function shouldBypass(url) {
  const host = url.hostname.toLowerCase();
  const path = url.pathname.toLowerCase();

  if (
    host === 'firestore.googleapis.com' ||
    host.includes('firebase') ||
    host === 'identitytoolkit.googleapis.com' ||
    host === 'securetoken.googleapis.com' ||
    host === 'api.rawg.io'
  ) {
    return true;
  }

  if (host.endsWith('googleapis.com') && path.includes('/books')) {
    return true;
  }

  if (
    (host === 'openlibrary.org' || host.endsWith('.openlibrary.org')) &&
    (path.startsWith('/search') || path.startsWith('/works'))
  ) {
    return true;
  }

  return false;
}

function isExternalCoverUrl(url) {
  const host = url.hostname.toLowerCase();
  if (COVER_HOSTS.has(host)) return true;
  if (host === 'books.google.com' && url.pathname.toLowerCase().includes('/books/content')) {
    return true;
  }
  return false;
}

async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    const excess = keys.length - maxEntries;
    await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
  } catch {
    // Best-effort cache trimming
  }
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== STATIC_CACHE && key !== COVER_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (shouldBypass(url)) return;

  const isSameOrigin = url.origin === self.location.origin;

  if (isSameOrigin) {
    // Same-origin navigation: network-first with fallback to cached ./index.html or /
    if (request.mode === 'navigate') {
      let bgTask = null;
      const navPromise = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const clone = response.clone();
            bgTask = caches
              .open(STATIC_CACHE)
              .then((cache) => cache.put('./index.html', clone))
              .catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(STATIC_CACHE);
          const fallback =
            (await cache.match('./index.html')) ||
            (await cache.match('/')) ||
            (await cache.match(request));
          if (fallback) return fallback;
          throw new Error('Offline and no cached shell available');
        });

      event.respondWith(navPromise);
      event.waitUntil(navPromise.then(() => bgTask).catch(() => {}));
      return;
    }

    // Same-origin hashed /assets/: cache-first (immutable)
    if (url.pathname.startsWith('/assets/')) {
      let bgTask = null;
      const assetPromise = caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response && response.ok) {
          const clone = response.clone();
          bgTask = cache.put(request, clone).catch(() => {});
        }
        return response;
      });

      event.respondWith(assetPromise);
      event.waitUntil(assetPromise.then(() => bgTask).catch(() => {}));
      return;
    }

    // Same-origin /data/steam-stats.json: stale-while-revalidate
    if (url.pathname === '/data/steam-stats.json') {
      let bgTask = null;
      const swrPromise = caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              return cache.put(request, response.clone()).then(() => response);
            }
            return response;
          })
          .catch(() => null);

        if (cached) {
          bgTask = networkFetch;
          return cached;
        }

        const fresh = await networkFetch;
        if (fresh) return fresh;
        return fetch(request);
      });

      event.respondWith(swrPromise);
      event.waitUntil(swrPromise.then(() => bgTask).catch(() => {}));
      return;
    }

    return;
  }

  // External cover image origins: cache-first with bounded LRU/FIFO cap
  if (isExternalCoverUrl(url)) {
    let bgTask = null;
    const coverPromise = caches.open(COVER_CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;

      const response = await fetch(request);
      if (response && (response.ok || response.type === 'opaque')) {
        const clone = response.clone();
        bgTask = cache
          .put(request, clone)
          .then(() => trimCache(COVER_CACHE, MAX_COVER_ENTRIES))
          .catch(() => {});
      }
      return response;
    });

    event.respondWith(coverPromise);
    event.waitUntil(coverPromise.then(() => bgTask).catch(() => {}));
  }
});
