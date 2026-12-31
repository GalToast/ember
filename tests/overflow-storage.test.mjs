/**
 * Overflow storage/privacy/audio regressions (third-audit Storage line +
 * second-audit import/delete mute + storage-health stale/trivia).
 * Run: node --experimental-strip-types --no-warnings tests/overflow-storage.test.mjs
 */
import { build } from 'esbuild';
import { mkdir, rm, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { get } from 'svelte/store';
import { storageHealth, noteStorageWrite, resetStorageHealth, isTriviaStorageKey } from '../src/lib/storage-health.ts';
import { netHealth, noteNetFailure, resetNetHealth } from '../src/lib/net-health.ts';
import { sanitizeCarry, mergeCarry, carriedCategories, carryLine } from '../src/lib/minigames/life.ts';
import { parseImportPayload } from '../src/lib/privacy-import.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
let pass = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

// ---- storage-health: trivia failure is not a lost night ----
resetStorageHealth();
noteStorageWrite(false, 'ember.muted');
ok('trivia failure flags failed but not critical',
  get(storageHealth).failed === true && get(storageHealth).critical === false
  && get(storageHealth).triviaKeys.join() === 'ember.muted', JSON.stringify(get(storageHealth)));
noteStorageWrite(false, 'ember.counters');
noteStorageWrite(false, 'ember.coach.life.v1');
ok('counters/coach are trivia too', get(storageHealth).critical === false);
noteStorageWrite(false, 'ember.night');
ok('night failure is critical', get(storageHealth).critical === true
  && get(storageHealth).criticalKeys.join() === 'ember.night');
noteStorageWrite(true, 'ember.night');
ok('night recovery clears critical, trivia remains named',
  get(storageHealth).critical === false && get(storageHealth).failed === true);
ok('default bucket is critical (unknown = assume important)', !isTriviaStorageKey('storage'));
resetStorageHealth();
ok('reset clears all', get(storageHealth).failed === false && get(storageHealth).critical === false);

// ---- net-health: serializer success must not clear a rooms failure ----
resetNetHealth();
noteNetFailure(false, 'rooms');
noteNetFailure(true, 'book');
noteNetFailure(true, 'counters');
ok('book/counters serializer success does not clear rooms failure',
  get(netHealth).failed === true && get(netHealth).sources.join() === 'rooms',
  JSON.stringify(get(netHealth)));
noteNetFailure(true, 'rooms');
ok('rooms success clears rooms', get(netHealth).failed === false);
resetNetHealth();

// ---- Life carry: unsanitized import shapes ----
ok('string count dropped, not concatenated', sanitizeCarry({ money: '3' }).money === undefined);
ok('bogus category dropped', !('bogus' in sanitizeCarry({ bogus: 5, money: 2 })));
ok('null/array/string shapes -> empty',
  Object.keys(sanitizeCarry(null)).length === 0
  && Object.keys(sanitizeCarry([1, 2])).length === 0
  && Object.keys(sanitizeCarry('money')).length === 0);
ok('negative/NaN/Infinity dropped, fractional floored, huge capped',
  JSON.stringify(sanitizeCarry({ money: -1, work: NaN, home: Infinity, time: 2.9, play: 1e9 }))
  === JSON.stringify({ time: 2, play: 10000 }));
const merged = mergeCarry({ money: '3' }, { money: 1, bogus: 9 });
ok('mergeCarry never string-concatenates', merged.money === 1 && !('bogus' in merged), JSON.stringify(merged));
ok('carryLine never says undefined',
  carryLine({ bogus: 5, money: 3 }) === 'You have split on money before. This life will bring it back.',
  String(carryLine({ bogus: 5, money: 3 })));
ok('carriedCategories ignores junk', carriedCategories({ bogus: 9 }).length === 0);

// ---- privacy-import: carry shape validated at the border ----
const imp = (carry) => parseImportPayload(JSON.stringify({
  version: 1, data: { 'ember:life:carry': JSON.stringify(carry) },
}));
ok('import accepts a real carry table', imp({ money: 3, home: 0 }).ok);
ok('import rejects string count', !imp({ money: '3' }).ok);
ok('import rejects bogus category', !imp({ bogus: 2 }).ok);
ok('import rejects negative/huge counts', !imp({ money: -1 }).ok && !imp({ money: 1e9 }).ok);

// ---- source pins for UI wiring (no DOM in this suite) ----
const read = (f) => readFile(path.join(ROOT, f), 'utf8');
const [privacy, app, custom, card] = await Promise.all([
  read('src/components/Privacy.svelte'), read('src/App.svelte'),
  read('src/components/CustomDeck.svelte'), read('src/components/Card.svelte'),
]);
ok('mute toggle reachable in Privacy (outside play)', privacy.includes('data-testid="privacy-mute"'));
ok('mute label names vibration in Privacy + play topbar',
  privacy.includes('Mute sound and vibration') && app.includes('Mute sound and vibration'));
ok('secure toggle disabled without native bridge',
  privacy.includes('disabled={!!busy || !secureAvailable}'));
ok('copy-link falls back when clipboard missing',
  privacy.includes('if (!navigator.clipboard?.writeText)'));
ok('export/delete failures are messaged, not silent',
  privacy.includes('Export could not be made') && privacy.includes('Delete could not finish'));
ok('delete local wipe not blocked by identity capture',
  privacy.includes('storeRooms().catch(() => [])'));
ok('privacy diagnostics reads audio/net health (not write-only)',
  privacy.includes('$audioHealth.failed') && privacy.includes('$netHealth.failed'));
ok('privacy copy names seat tokens + push alerts',
  privacy.includes('seat tokens') && privacy.includes('push address'));
ok('cross-tab mute/secure sync in App',
  app.includes("e.key === 'ember.muted'") && app.includes("e.key === 'ember.secure'"));
ok('play save-warning is critical-only', app.includes('$storageHealth.critical'));
ok('custom export revoke is delayed, not immediate',
  custom.includes('setTimeout(() => URL.revokeObjectURL(url), 2000)')
  && !custom.includes('URL.revokeObjectURL(a.href)'));
ok('Card deal guard is module-level dealOnce', card.includes('dealOnce(shown.id'));

// no unkeyed storage-health callers left in src
import { readdirSync, statSync } from 'node:fs';
const walk = (d) => readdirSync(d).flatMap((f) => {
  const p = path.join(d, f);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
let unkeyed = [];
for (const f of walk(path.join(ROOT, 'src'))) {
  const src = await readFile(f, 'utf8').catch(() => '');
  if (/noteStorageWrite\((?:true|false)\)/.test(src)) unkeyed.push(path.relative(ROOT, f));
}
ok('no unkeyed noteStorageWrite callers in src', unkeyed.length === 0, unkeyed.join(','));

// ---- audio behavior: reduced-motion, dealOnce, loadMuted ctx ----
// Same $state transform + esbuild bundle pattern as audio-behavior.test.mjs.
const OUT = path.join(os.tmpdir(), 'ember-overflow-storage-test');
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const audioSource = await read('src/lib/audio.svelte.ts');
const polyfill = `
class State { #value; constructor(v) { this.#value = v; }
  get value() { return this.#value; } set value(v) { this.#value = v; } }
function $state(initial) { return new State(initial); }
`;
const transformed = polyfill + audioSource
  .replace(/return muted;/g, 'return muted.value;')
  .replace(/muted = m;/g, 'muted.value = m;')
  .replace(/if \(c && !muted\)/g, 'if (c && !muted.value)')
  .replace(/if \(muted\) return;/g, 'if (muted.value) return;');
const transformedPath = path.join(OUT, 'audio-transformed.svelte.ts');
await writeFile(transformedPath, transformed);
const ENTRY = path.join(OUT, 'audio.mjs');
await build({
  entryPoints: [transformedPath], bundle: true, format: 'esm', platform: 'neutral',
  write: true, outfile: ENTRY, logLevel: 'silent', loader: { '.ts': 'ts' },
  plugins: [{
    name: 'resolve-src-lib',
    setup(b) {
      b.onResolve({ filter: /^\.\.?\// }, (args) => {
        const base = args.importer === transformedPath ? path.join(ROOT, 'src', 'lib') : path.dirname(args.importer);
        const p = path.resolve(base, args.path);
        for (const ext of ['', '.ts', '.js', '/index.ts', '/index.js']) {
          if (existsSync(p + ext)) return { path: p + ext };
        }
        return null;
      });
    },
  }],
});

let starts = 0;
let reduced = false;
globalThis.matchMedia = (q) => ({ matches: reduced && q.includes('prefers-reduced-motion') });
class Node { connect(d) { return d; } }
globalThis.AudioContext = class {
  constructor() { this.state = 'running'; this.sampleRate = 44100; this.destination = {}; this.currentTime = 0; }
  createOscillator() { return Object.assign(new Node(), { frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, type: 'sine', start() { starts++; }, stop() {} }); }
  createGain() { return Object.assign(new Node(), { gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} } }); }
  createBiquadFilter() { return Object.assign(new Node(), { type: 'bandpass', frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, Q: { value: 0 } }); }
  createBufferSource() { return Object.assign(new Node(), { buffer: null, start() { starts++; }, stop() {} }); }
  createBuffer() { return { getChannelData: () => new Float32Array(10) }; }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  resume() { this.state = 'running'; return Promise.resolve(); }
};
const ls = new Map();
globalThis.localStorage = {
  getItem: (k) => (ls.has(k) ? ls.get(k) : null),
  setItem: (k, v) => ls.set(k, String(v)),
  removeItem: (k) => ls.delete(k),
};
const a = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
a.unlockAudio();

// reduced-motion: decorative silent, signal sounds still play
reduced = true;
starts = 0; a.deal();
ok('reduced-motion silences deal', starts === 0, String(starts));
starts = 0; a.whoosh(); a.heartbeat(); a.swell();
ok('reduced-motion silences whoosh/heartbeat/swell', starts === 0, String(starts));
starts = 0; a.chime();
ok('reduced-motion keeps timer chime (signal)', starts > 0, String(starts));
reduced = false;
starts = 0; a.deal();
ok('deal sounds without reduced-motion', starts > 0, String(starts));

// dealOnce: remount of same card silent, new card sounds, re-deal after another sounds
starts = 0;
ok('dealOnce first deal sounds', a.dealOnce('card-a') === true && starts > 0);
starts = 0;
ok('dealOnce remount of same card is silent', a.dealOnce('card-a') === false && starts === 0);
ok('dealOnce new card sounds', a.dealOnce('card-b') === true);
ok('dealOnce same card after another sounds again', a.dealOnce('card-a') === true);

// loadMuted (import/delete/cross-tab path) drives the context
ls.set('ember.muted', '1');
ok('loadMuted picks up imported mute', a.loadMuted() === true && a.isMuted() === true);
await new Promise((r) => setTimeout(r, 10));
starts = 0; a.chime();
ok('muted via loadMuted silences sounds', starts === 0);
ls.set('ember.muted', '0');
ok('loadMuted picks up unmute', a.loadMuted() === false);
await new Promise((r) => setTimeout(r, 10));
starts = 0; a.chime();
ok('unmuted via loadMuted resumes context and sounds', starts > 0, String(starts));

console.log(fails.length ? `\nOVERFLOW STORAGE FAIL (${fails.length}): ${fails.join('; ')}` : `\nOVERFLOW STORAGE PASS (${pass})`);
process.exit(fails.length ? 1 : 0);
