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
  const h = createHash('sha1').update(files.filter((f) => f !== 'sw.js' && f !== '.build-info.json').sort().join('\n')).digest('hex').slice(0, 10);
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

console.log(failed === 0 ? '\nSW CACHE CONTRACT PASS' : `\n${failed} SW cache check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
