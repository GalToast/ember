/**
 * Service-worker cache contract.
 *
 * Two failures this guards, both measured on 2026-11-25:
 *  1. The cache name was a hand-maintained 'ember-v2' that survived many releases while the app
 *     reached 2.8.0. Because `activate` purges only non-matching names, the purge never ran and
 *     every deploy's content-hashed assets accumulated on user devices without bound (the asset
 *     branch is cache-first).
 *  2. The version bump lived on a release checklist. A checklist item that no gate checks gets
 *     skipped; this makes it a red test instead.
 */
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

const cacheName = (sw.match(/const CACHE = '([^']+)'/) || [])[1];
ok('service worker declares a CACHE name', Boolean(cacheName), String(cacheName));

// B6 (2026-12-13): the name used to track package.json version, which only bumped on
// releases — content-only deploys accumulated assets under one cache forever. The source
// now carries a PLACEHOLDER that the build stamps with a hash of every built asset name.
const PLACEHOLDER = 'ember-build';
ok('CACHE is the build placeholder, not a hand-kept version', cacheName === PLACEHOLDER, `sw.js says '${cacheName}'`);

const distDir = new URL('../dist', import.meta.url);
if (existsSync(distDir)) {
  const files = [];
  (function walk(d) {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else files.push(relative(distDir.pathname.replace(/^\/([A-Za-z]):/, '$1:'), p).replaceAll('\\', '/'));
    }
  })(distDir.pathname.replace(/^\/([A-Za-z]):/, '$1:'));
  const hash = createHash('sha1');
  for (const f of files.filter((f) => f !== 'sw.js' && f !== '.build-info.json').sort()) {
    hash.update(f); hash.update('\0');
    hash.update(readFileSync(new URL('../dist/' + f, import.meta.url))); hash.update('\0');
  }
  const h = hash.digest('hex').slice(0, 10);
  const distSw = readFileSync(new URL('../dist/sw.js', import.meta.url), 'utf8');
  const distCache = (distSw.match(/const CACHE = '([^']+)'/) || [])[1];
  ok(`built sw.js is stamped with this build's asset hash (ember-${h})`, distCache === `ember-${h}`, `dist sw.js says '${distCache}'`);
} else {
  console.log('ok   dist absent — stamp consistency skipped (run npm run build for the stamped check)');
}

ok(
  'activate purges caches whose name does not match CACHE',
  /caches\s*\.\s*keys\(\)/.test(sw) && /caches\.delete\(k\)/.test(sw),
);

ok(
  'cached hashed assets are bounded (MAX_ASSETS + prune)',
  /MAX_ASSETS\s*=\s*\d+/.test(sw) && /function pruneAssets\(/.test(sw),
  'unbounded cache growth returns if the prune is removed',
);

ok(
  'navigations stay network-first (a stale shell must not survive an update)',
  /isNavigation/.test(sw) && /fetch\(e\.request\)\s*\n?\s*\.then\(\(res\) => \{/.test(sw),
);

ok(
  'the shell list still includes index.html',
  /SHELL = \[[^\]]*index\.html/.test(sw),
);

ok(
  'PWA /art/ frames are exempt from the 60-asset prune (offline art survives card advances)',
  /function pruneAssets\([\s\S]*?\/\\\/art\\\//.test(sw),
  'bounded by the 279-frame allow-list, not by MAX_ASSETS',
);


ok('prune exempts BUILD_ASSETS entry JS/CSS (oldest-first eviction must not blank offline reload)',
  /BUILD_ASSETS\.map/.test(sw) && /path\.endsWith\(b\)/.test(sw));
ok('activate deletes only ember-* caches (shared origin)',
  /k\.startsWith\('ember-'\)/.test(sw));
ok('art manifest is precached and cacheable (offline art)',
  sw.includes("fetch('./art/manifest.json'") && sw.includes('manifest\\.json'));

ok('cache.put is wrapped in waitUntil (nav + asset branches)', /e\.waitUntil\(caches\.open\(CACHE\)/.test(sw) && /e\.waitUntil\(\s*caches/.test(sw));

// #83 behavioral: error responses must never enter the cache (a cached 500
// navigation became the offline shell; a cached 500 asset was served
// cache-first forever). Drive the real fetch handler in a vm sandbox.
{
  const { default: vm } = await import('node:vm');
  const handlers = {};
  const store = new Map(); // url -> response-ish
  const cache = {
    put: async (req, res) => { store.set(typeof req === 'string' ? req : req.url, res); },
    match: async (req) => store.get(typeof req === 'string' ? req : req.url),
    keys: async () => [...store.keys()].map((url) => ({ url })),
    delete: async (req) => store.delete(typeof req === 'string' ? req : req.url),
    addAll: async () => { throw new Error('addAll must not be used (all-or-nothing)'); },
  };
  let nextResponse = null;
  const sandbox = {
    console, URL, Request, Promise, Set, Map,
    fetch: async () => nextResponse,
    caches: {
      open: async () => cache,
      match: async (req) => cache.match(req),
      keys: async () => ['ember-build'],
      delete: async () => true,
    },
    self: null,
  };
  sandbox.self = {
    addEventListener: (type, fn) => { handlers[type] = fn; },
    location: { origin: 'https://ember.test' },
    registration: { scope: 'https://ember.test/' },
    skipWaiting: () => {},
    clients: { claim: async () => {}, matchAll: async () => [] },
  };
  vm.createContext(sandbox);
  vm.runInContext(sw, sandbox);
  const mkRes = (status, body) => ({
    ok: status >= 200 && status < 300, status,
    clone() { return mkRes(status, body); },
    text: async () => body,
  });
  const dispatch = async (url, mode) => {
    let responded; const waits = [];
    handlers.fetch({
      request: { url, mode, method: 'GET' },
      respondWith: (p) => { responded = p; },
      waitUntil: (p) => { waits.push(p); },
    });
    const res = responded ? await responded : null;
    await Promise.allSettled(waits);
    return res;
  };

  // Navigation 500 with a cached shell: serve shell, do not overwrite it.
  store.set('./index.html', mkRes(200, 'SHELL'));
  nextResponse = mkRes(500, 'ERROR PAGE');
  const nav500 = await dispatch('https://ember.test/', 'navigate');
  ok('nav 500 falls back to cached shell', nav500 && (await nav500.text()) === 'SHELL');
  ok('nav 500 does not overwrite cached shell', (await store.get('./index.html').text()) === 'SHELL');

  // Navigation 200 caches.
  nextResponse = mkRes(200, 'NEW SHELL');
  await dispatch('https://ember.test/', 'navigate');
  ok('nav 200 updates cached shell', (await store.get('./index.html').text()) === 'NEW SHELL');

  // Asset 500 not cached; asset 200 cached.
  nextResponse = mkRes(500, 'boom');
  await dispatch('https://ember.test/assets/index-abc.js', 'cors');
  ok('asset 500 is not cached', !store.has('https://ember.test/assets/index-abc.js'));
  nextResponse = mkRes(200, 'js');
  await dispatch('https://ember.test/assets/index-abc.js', 'cors');
  ok('asset 200 is cached', store.has('https://ember.test/assets/index-abc.js'));
}

console.log(failed === 0 ? '\nSW CACHE CONTRACT PASS' : `\n${failed} SW cache check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
