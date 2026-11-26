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
