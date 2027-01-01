/** probeKeepPlaying must not burn the card it peeks at (P1 sweep 2026-12-30):
 *  the old probe was a full draw() — noteSeen() consumed an unseen card into
 *  tonight's seen + the persisted recent window, and pool exhaustion cleared
 *  seen as a probe side effect. */
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-test-bundle-probe');
const ENTRY = path.join(OUT, 'game.mjs');
let pass = 0; const fails = [];
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
};
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  key: (i) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};
const NS = (over = {}) => ({
  mode: 'custom', decks: [], cardId: null, count: 0, skips: 6, seen: [],
  loveCounts: {}, drawIndex: 0, lastBombIndex: -99, safeword: '', landing: true,
  heatCeiling: 10, ...over,
});
const card = (id) => ({ id, deck: 'custom', type: 'truth', level: 3, text: id, tags: [], love: 'words' });

await mkdir(OUT, { recursive: true });
await build({
  entryPoints: [path.join(ROOT, 'src/lib/game.svelte.ts')],
  bundle: true, format: 'esm', platform: 'neutral', write: true,
  outfile: ENTRY, logLevel: 'silent', loader: { '.json': 'json' },
});
ok('bundle emitted', existsSync(ENTRY), ENTRY);
const g = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());

const pool = [card('p1'), card('p2')];
g.forgetRecent(); g.seedSeen([]);
const seenBefore = JSON.stringify(g.seenIds());
const recentBefore = store.get('ember.seen.v1') ?? null;
ok('probe finds a card', g.probeKeepPlaying('custom', [], [], NS(), pool[0], pool) === true);
ok('probe leaves seen untouched', JSON.stringify(g.seenIds()) === seenBefore, JSON.stringify(g.seenIds()));
ok('probe leaves persisted recent untouched', (store.get('ember.seen.v1') ?? null) === recentBefore);
// Repeated probes (resume path) burn nothing either.
g.probeKeepPlaying('custom', [], [], NS(), pool[0], pool);
g.probeKeepPlaying('custom', [], [], NS(), pool[0], pool);
ok('repeated probes still burn nothing', JSON.stringify(g.seenIds()) === seenBefore);
// The probed card is still dealable for real.
const dealt = g.draw('custom', [], [], NS(), pool[0], pool);
ok('keep-playing can still deal the probed card', dealt?.id === 'p2', dealt?.id);
// Exhausted pool: probe reports the reset pool exists without clearing seen.
g.forgetRecent(); g.seedSeen(['p1', 'p2']);
const exhaustedSeen = JSON.stringify(g.seenIds().sort());
ok('exhausted probe still true (reset pool exists)',
  g.probeKeepPlaying('custom', [], [], NS(), pool[0], pool) === true);
ok('exhausted probe does not clear seen',
  JSON.stringify(g.seenIds().sort()) === exhaustedSeen, JSON.stringify(g.seenIds()));
// Truly nothing: only the excepted card exists.
g.forgetRecent(); g.seedSeen([]);
ok('probe false when only the landing card exists',
  g.probeKeepPlaying('custom', [], [], NS(), pool[0], [pool[0]]) === false);

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
