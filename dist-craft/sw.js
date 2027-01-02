// Ember service worker — offline after first load. No network calls needed to play.
// v2: network-first for navigations (so app updates land immediately — APK assets are
// local and instant), cache-first only for content-hashed assets that never change.
// The cache name carries A HASH OF THIS BUILD'S ASSET NAMES, stamped into dist/sw.js by
// scripts/stamp-sw.mjs at build time (enforced by tests/sw-cache.test.mjs). History: it began
// as a hand-bumped 'ember-v2' that nobody bumped, so `activate` never fired its purge and every
// deploy's content-hashed assets accumulated forever (cache-first asset branch). Tying it to
// package.json version (2026-11-25) made the purge automatic per RELEASE, but content-only
// deploys without a version bump still shared one cache (B6, 2026-12-13). Hashing the actual
// built filenames makes every deploy its own cache, so activate purges on every deploy.
// The placeholder below is what the SOURCE carries; only dist/sw.js is stamped.
const CACHE = 'ember-build';
// Stamped by scripts/stamp-sw.mjs with every emitted dist file name (excluding sw.js).
const BUILD_ASSETS = [];
// Hashed assets are immutable per build, so a stale entry is harmless — but an UNBOUNDED set is
// not. Keep the most recent assets and drop the rest; shell entries are exempt.
const MAX_ASSETS = 60;
const SHELL_PATHS = /\/(index\.html)?$|manifest\.webmanifest$|icon\.svg$|sw\.js$/;

async function pruneAssets(cacheName) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  // cache.keys() returns requests in insertion order, so the head is the oldest.
  // PWA keeper art (279 committed non-explicit frames in /art/, ~3.65MB) is bounded by the
  // allow-list itself; exempt it from the 60-hashed-asset prune so offline nights keep their
  // card art instead of reverting to posters after a few card advances.
  const boot = new Set(BUILD_ASSETS.map((f) => `/${f}`));
  const assets = keys.filter((req) => {
    const path = new URL(req.url).pathname;
    // Entry JS/CSS are precached FIRST (oldest insertion order), so plain
    // oldest-first eviction deleted the boot bundle before anything lazy —
    // offline reload went blank after 60 assets. Boot assets, shell and
    // /art/ (incl. manifest.json) are exempt; only lazy chunks prune.
    return !SHELL_PATHS.test(path) && !/\/art\//.test(path) && ![...boot].some((b) => path.endsWith(b));
  });
  const excess = assets.length - MAX_ASSETS;
  for (let i = 0; i < excess; i++) await cache.delete(assets[i]);
}
/**
 * Pre-cache the shell AND the boot-critical build assets (the entry JS/CSS referenced
 * by dist/index.html) so a cold offline reload boots. Lazy deck/screen chunks are NOT
 * precached on install — saveData contexts must not receive deck chunks before intent;
 * they cache on demand via the fetch handler. stamp-sw.mjs rewrites BUILD_ASSETS below
 * from dist/index.html. Best-effort per file: a missing icon must not block the shell.
 */
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png', './icon-1024.png'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // Per-file, ok-only: addAll is all-or-nothing (one 404 icon vetoed the
    // whole shell) and error responses must never become the cached shell.
    await Promise.all(SHELL.map(async (f) => {
      try {
        const res = await fetch(f, { cache: 'reload' });
        if (res.ok) await c.put(f, res.clone());
      } catch { /* best-effort per file */ }
    }));
    // Art manifest: without it cached offline, art.pwa loadManifest needs
    // the network and NO card art resolves offline, even for cached frames.
    try {
      const m = await fetch('./art/manifest.json', { cache: 'reload' });
      if (m.ok) await c.put('./art/manifest.json', m.clone());
    } catch { /* best-effort */ }
    const scope = self.registration.scope;
    await Promise.all(
      BUILD_ASSETS.map(async (f) => {
        try {
          const abs = new URL(f, scope).href;
          const res = await fetch(abs, { cache: 'reload' });
          if (res.ok) await c.put(new Request(abs), res.clone());
        } catch {
          /* best-effort: one missing file must not block install */
        }
      }),
    );
  })());
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      // Only OUR caches: this origin is shared (galtoast.github.io hosts
      // other apps); deleting every non-matching cache wiped theirs.
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('ember-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => pruneAssets(CACHE))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // #71: only OUR OWN GET navigations may touch the shell cache. A cross-origin
  // or non-GET request whose path ends /index.html used to be intercepted here
  // (before the origin guard below) and cached as the offline shell.
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const isNavigation = e.request.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('/index.html');
  if (isNavigation) {
    // network-first: always prefer the bundled page (fresh build), cache as fallback
    e.respondWith(
      fetch(e.request)
        .then(async (res) => {
          // #83: a 500/404 navigation was cached as the shell, so every
          // later offline load booted the error page. Only ok responses
          // are cached; an error falls back to the cached shell if we
          // have one (the app beats the host's error page).
          if (!res.ok) {
            const cached = await caches.match('./index.html', { ignoreVary: true });
            return cached || res;
          }
          const copy = res.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put('./index.html', copy)).catch(() => {}));
          return res;
        })
        .catch(() => caches.match('./index.html', { ignoreVary: true })),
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
      /\/art\/manifest\.json$/.test(url.pathname) ||
      /^\/(assets|icons|fonts)\//.test(url.pathname) ||
      /\.(js|css|woff2?|png|jpe?g|svg|webp|ico)$/i.test(url.pathname));
  if (!cacheable) return; // let the browser talk to the network, untouched

  // hashed assets: cache-first (a new build brings new filenames)
  e.respondWith(
    caches.match(e.request, { ignoreVary: true }).then(
      (hit) =>
        hit ||
        fetch(e.request).then((res) => {
          // #83: cache-first + caching error responses = a transient 500
          // for a hashed asset was served forever. Only ok responses enter
          // the cache; errors pass through and retry next load.
          if (res.ok) {
            const copy = res.clone();
            // waitUntil: without it the worker can be killed before put lands.
            e.waitUntil(
              caches
                .open(CACHE)
                .then((c) => c.put(e.request, copy))
                .then(() => pruneAssets(CACHE))
                .catch(() => {}),
            );
          }
          return res;
        }),
    ),
  );
});

// Web Push (top50-v2 #49): async your-move pings from the room store.
// Payload is JSON {title, body, tag}; anything else falls back to a plain line.
self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(
    self.registration.showNotification(data.title || 'Ember — your move', {
      body: data.body || 'Your partner played. Open Ember to take your turn.',
      tag: data.tag || 'ember-move',
      icon: './icon-512.png',
      data: { url: typeof data.url === 'string' ? data.url : './' },
    }),
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && typeof e.notification.data.url === 'string' && e.notification.data.url) || './';
  e.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (list) => {
      for (const c of list) {
        if ('focus' in c) {
          await c.focus();
          if ('navigate' in c) {
            try { await c.navigate(target); } catch { /* cross-origin or stale client: focus only */ }
          }
          return;
        }
      }
      return clients.openWindow(target);
    }),
  );
});

// fix300 #46: the push service can rotate/expire a subscription. Without
// this handler the browser dropped the old endpoint, the room store kept
// pinging a dead address, and alerts stopped while the toggle claimed on.
// Re-subscribe with the old options, then tell any open client to
// re-register the new endpoint for its rooms (the SW holds no seat tokens,
// so registration itself is the client's job; Rooms also reconciles on
// mount, covering rotations that happen with no client open).
self.addEventListener('pushsubscriptionchange', (e) => {
  e.waitUntil((async () => {
    const options = e.oldSubscription && e.oldSubscription.options;
    if (options) {
      try { await self.registration.pushManager.subscribe(options); } catch { /* permission gone: client reconcile will say so */ }
    }
    const list = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) c.postMessage({ type: 'ember:pushsubscriptionchange' });
  })());
});
