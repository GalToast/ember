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
import { readFileSync } from 'node:fs';

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

const cacheName = (sw.match(/const CACHE = '([^']+)'/) || [])[1];
ok('service worker declares a CACHE name', Boolean(cacheName), String(cacheName));

ok(
  `CACHE tracks the app version (expected ember-${pkg.version})`,
  cacheName === `ember-${pkg.version}`,
  `sw.js says '${cacheName}', package.json says '${pkg.version}' — bump both together`,
);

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

console.log(failed === 0 ? '\nSW CACHE CONTRACT PASS' : `\n${failed} SW cache check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
