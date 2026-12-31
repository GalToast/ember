/**
 * fix300 lane-i: build/CI/PWA bugs #71-80.
 * Run: node --experimental-strip-types --no-warnings tests/fix300-lane-i.test.mjs
 */
import { readFileSync, mkdtempSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { measureChunks, checkBudgets, BUDGETS } from '../scripts/check-chunks.mjs';

let pass = 0; const fails = [];
const ok = (name, cond, detail = '') => { if (cond) { pass++; console.log('ok   ' + name); } else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); } };
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// #71 SW: origin+method guard before navigation handling
const sw = read('public/sw.js');
ok('#71 sw guard precedes navigation branch',
  sw.indexOf("e.request.method !== 'GET'") > -1 &&
  sw.indexOf("e.request.method !== 'GET'") < sw.indexOf('if (isNavigation)') &&
  sw.includes('url.origin !== self.location.origin'));

// #72 gitignore
const gi = read('.gitignore');
ok('#72 .rooms and C: ignored, assets scoped to root',
  gi.includes('\n.rooms/') && gi.includes('\n/C:/') && gi.includes('\n/assets/') && !/\nassets\/\n/.test(gi));

// #73 docker
ok('#73 .dockerignore excludes deps/art/rooms', existsSync(new URL('../.dockerignore', import.meta.url)) &&
  ['node_modules', 'art-local', '.rooms'].every((s) => read('.dockerignore').includes(s)));
const df = read('Dockerfile');
ok('#73 Dockerfile non-root + minimal manifest', df.includes('USER node') && !df.includes('COPY package.json package-lock.json'));

// #74 no double art
ok('#74 gradle copyLocalArt gone', !read('android/app/build.gradle').includes('task copyLocalArt'));
ok('#74 verify-apk fails on art-local duplicate', read('scripts/verify-apk.mjs').includes('double-bundles art'));

// #75 all-skipped journeys fail in both runners
ok('#75 gated runner all-skipped fails', read('scripts/run-journeys-gated.mjs').includes('ran === 0'));
ok('#75 plain runner all-skipped fails (not only --only)', read('scripts/run-journeys.mjs').includes('if (ran === 0)'));

// #76 stamp-sw hashes contents
ok('#76 stamp-sw hashes name+bytes', read('scripts/stamp-sw.mjs').includes('readFileSync(join(DIST, f))'));

// #77 check-chunks empty/entry-less/huge non-JS
const dir = mkdtempSync(path.join(tmpdir(), 'fix300-i-'));
try {
  ok('#77 empty dist fails', checkBudgets(measureChunks(dir)).length > 0);
  writeFileSync(path.join(dir, 'chunk-abc.js'), 'x'.repeat(1000));
  ok('#77 entry-less dist fails', checkBudgets(measureChunks(dir)).some((f) => f.includes('index')));
  writeFileSync(path.join(dir, 'index-abc.js'), 'x'.repeat(1000));
  writeFileSync(path.join(dir, 'hero.webp'), 'y'.repeat(900_000));
  ok('#77 huge webp fails', checkBudgets(measureChunks(dir)).some((f) => f.includes('hero.webp')));
} finally { rmSync(dir, { recursive: true, force: true }); }

// #78 bundle budget aligned + wired
const cfg = JSON.parse(read('scripts/bundle-budget.json'));
const pkg = JSON.parse(read('package.json'));
ok('#78 bundle budget aligned with check-chunks',
  cfg.initialJsMaxBytes === BUDGETS.indexBytesMax && cfg.largestChunkMaxBytes === BUDGETS.singleChunkBytesMax);
ok('#78 bundle budget wired into postbuild', pkg.scripts.postbuild.includes('check-bundle-budget'));

// #79 verify-apk stale/dup/crc
const va = read('scripts/verify-apk.mjs');
ok('#79 stale extras are problems', va.includes('stale unreferenced bundle'));
ok('#79 duplicate entries detected', va.includes('duplicate zip entry'));
ok('#79 CRC verified', va.includes('CRC mismatch'));

// #80 CI docker + release
const ci = read('.github/workflows/ci.yml');
ok('#80 CI builds docker + release APK', ci.includes('docker build') && ci.includes('assembleRelease'));

console.log(`\nfix300-lane-i: ${pass} pass, ${fails.length} fail`);
if (fails.length) process.exit(1);
