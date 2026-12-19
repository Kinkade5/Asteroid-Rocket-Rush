// Rocket Rush service worker
// Bump CACHE_NAME whenever you change the game code to force an update.
// Keep this in sync with GAME_VERSION in index.html.
const CACHE_NAME = 'rocket-rush-v0.48.0';
const ASSETS = [
  './',
  './index.html',
  './privacy.html', // v0.27.0 — policy readable offline too
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  // v0.24.0 — never intercept the leaderboard API: it must always hit the
  // network (fresh data, and POSTs must reach the function). Let the browser
  // handle it directly rather than routing through the cache-first logic.
  if (e.request.url.includes('/.netlify/functions/')) return;

  // v0.46.0 — page loads go NETWORK-first. Cache-first for the page itself
  // meant every deploy needed two launches to show up: the first launch
  // was served the old cached index.html while the new worker installed in
  // the background (testers were routinely one release behind without
  // knowing it). Now an online launch gets the live page and refreshes the
  // cached copy; offline, or on a network that stalls past
  // NAV_TIMEOUT_MS, the cached copy is served exactly as before.
  // ignoreSearch on the fallback so a URL with a query (?playtest=1) still
  // finds the cached page offline. Icons, manifest etc. stay cache-first.
  // (This takes effect from the launch AFTER this worker installs — the
  // worker that serves that first launch is the previous one.)
  if (e.request.mode === 'navigate') {
    e.respondWith(networkFirstPage(e.request));
    return;
  }

  // Cache-first strategy — perfect for a static game's assets
  e.respondWith(
    caches.match(e.request).then((cached) => cached || fetch(e.request))
  );
});

const NAV_TIMEOUT_MS = 3000;
async function networkFirstPage(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), NAV_TIMEOUT_MS)),
    ]);
    // Never cache a redirected response: replaying one for a navigation is a
    // network error in Chrome (navigations use redirect mode 'manual').
    if (response && response.ok && response.type === 'basic' && !response.redirected) {
      // Store under the query-less URL so the offline fallback finds it.
      const url = new URL(request.url);
      url.search = '';
      cache.put(url.href, response.clone()).catch(() => {});
    }
    // A server error (Netlify hiccup) is no better than being offline: if
    // there's a cached copy, play that instead of showing an error page.
    if (response && response.status >= 500) {
      const cached = await cachedPage(cache, request);
      if (cached) return cached;
    }
    return response;
  } catch (_) {
    return (await cachedPage(cache, request)) || Response.error();
  }
}
async function cachedPage(cache, request) {
  return (await cache.match(request, { ignoreSearch: true }))
    || (await cache.match('./index.html'));
}