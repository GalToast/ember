#!/usr/bin/env node
/**
 * stamp-sw.mjs — give this build's service worker its own cache name.
 *
 * public/sw.js ships a placeholder (`const CACHE = 'ember-build'`). This postbuild
 * step hashes every file name in dist/ (except sw.js itself and .build-info.json,
 * which changes per build even when assets don't) and rewrites dist/sw.js:
 *
 *   const CACHE = 'ember-<10-hex>'
 *
 * Why: the SW asset branch is cache-first and `activate` purges only caches whose
 * name differs from CACHE. Any deploy that reuses a name keeps serving old entries.
 * Hashing the built filenames means ANY change to ANY emitted asset changes the
 * name, so every deploy purges exactly once on activation. (next-50 B6)
 *
 * Contract with tests/sw-cache.test.mjs: the source must keep the placeholder,
 * and the built sw.js must equal the recomputed hash.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';

const DIST = 'dist';
const SW = join(DIST, 'sw.js');
const PLACEHOLDER = "const CACHE = 'ember-build'";
const ASSETS_PLACEHOLDER = 'const BUILD_ASSETS = [];';

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(relative(DIST, p).replaceAll('\\', '/'));
  }
})(DIST);

const hashable = files.filter((f) => f !== 'sw.js' && f !== '.build-info.json').sort();
// #76: hash name AND bytes. Filename-only hashing meant an in-place public/
// replacement (same name, new bytes) kept the old CACHE name and installed
// PWAs served the old bytes forever.
const hash = createHash('sha1');
for (const f of hashable) { hash.update(f); hash.update('\0'); hash.update(readFileSync(join(DIST, f))); hash.update('\0'); }
const h = hash.digest('hex').slice(0, 10);

const src = readFileSync(SW, 'utf8');
if (!src.includes(PLACEHOLDER)) {
  console.error(`stamp-sw: FAIL — placeholder (${PLACEHOLDER}) not found in ${SW}.`);
  console.error('           If the CACHE line was hand-edited, restore the placeholder: the');
  console.error('           stamp is the only place the real cache name is decided.');
  process.exit(1);
}
if (!src.includes(ASSETS_PLACEHOLDER)) {
  console.error(`stamp-sw: FAIL — assets placeholder (${ASSETS_PLACEHOLDER}) not found in ${SW}.`);
  process.exit(1);
}
// Boot-critical assets only: the entry JS/CSS referenced by dist/index.html.
// Pre-caching every emitted chunk broke the saveData contract (deck chunks landed in
// Cache Storage on SW install before any user intent — tests/offline-prefetch.journey.mjs).
const indexHtml = readFileSync(DIST + '/index.html', 'utf8');
const bootAssets = [...new Set([...indexHtml.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+)"/g)].map((m) => m[1]))].sort();
if (bootAssets.length === 0) {
  console.error('stamp-sw: FAIL — no entry assets found in dist/index.html');
  process.exit(1);
}
const stamped = src
  .replace(PLACEHOLDER, `const CACHE = 'ember-${h}'`)
  .replace(ASSETS_PLACEHOLDER, `const BUILD_ASSETS = ${JSON.stringify(bootAssets)};`);
writeFileSync(SW, stamped);
console.log(`stamp-sw: CACHE = ember-${h} (${hashable.length} asset names+contents hashed)`);
