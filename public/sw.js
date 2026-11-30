// Ember service worker — offline after first load. No network calls needed to play.
// v2: network-first for navigations (so app updates land immediately — APK assets are
// local and instant), cache-first only for content-hashed assets that never change.
// The cache name TRACKS THE APP VERSION (enforced by tests/sw-cache.test.mjs). It used to be a
// hand-bumped 'ember-v2' that nobody bumped: v2 survived many releases, so `activate` never fired
// its purge and every deploy's content-hashed filenames accumulated in the cache forever, because
// the asset branch below is cache-first. Tying the name to package.json version makes the purge
// automatic on every release, and the test makes forgetting it a red gate instead of a checklist
// line. (2026-11-25)
const CACHE = 'ember-2.8.0';
// Hashed assets are immutable per build, so a stale entry is harmless — but an UNBOUNDED set is
// not. Keep the most recent assets and drop the rest; shell entries are exempt.
const MAX_ASSETS = 60;
const SHELL_PATHS = /\/(index\.html)?$|manifest\.webmanifest$|icon\.svg$|sw\.js$/;

async function pruneAssets(cacheName) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  // cache.keys() returns requests in insertion order, so the head is the oldest.
  const assets = keys.filter((req) => !SHELL_PATHS.test(new URL(req.url).pathname));
  const excess = assets.length - MAX_ASSETS;
  for (let i = 0; i < excess; i++) await cache.delete(assets[i]);
}
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => pruneAssets(CACHE))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  const isNavigation = e.request.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('/index.html');
  if (isNavigation) {
    // network-first: always prefer the bundled page (fresh build), cache as fallback
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html')),
    );
    return;
  }
  /**
   * NEVER CACHE ANYTHING THAT IS NOT ONE OF OUR OWN IMMUTABLE ASSETS.
   *
   * The first version cached every non-navigation GET cache-first, which silently swallowed the ROOM STORE: the
   * first pull of a room was cached and every later pull returned that same stale body, so a partner's move never
   * arrived and the phone sat on "waiting" forever while the store was perfectly correct. Found by the two-browser
   * journey, not by any unit test — the bug lived in the gap between the app and the wire.
   *
   * Two rules now: cross-origin is none of our business (the store is another origin), and same-origin only gets
   * cached when it is a content-hashed asset or the shell. A query string means data, not a file.
   */
  const sameOrigin = url.origin === self.location.origin;
  const cacheable =
    sameOrigin &&
    !url.search &&
    (SHELL_PATHS.test(url.pathname) ||
      /^\/(assets|icons|fonts)\//.test(url.pathname) ||
      /\.(js|css|woff2?|png|jpe?g|svg|webp|ico)$/i.test(url.pathname));
  if (!cacheable) return; // let the browser talk to the network, untouched

  // hashed assets: cache-first (a new build brings new filenames)
  e.respondWith(
    caches.match(e.request).then(
      (hit) =>
        hit ||
        fetch(e.request).then((res) => {
          const copy = res.clone();
          caches
            .open(CACHE)
            .then((c) => c.put(e.request, copy))
            .then(() => pruneAssets(CACHE))
            .catch(() => {});
          return res;
        }),
    ),
  );
});
