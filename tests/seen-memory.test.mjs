/**
 * Cross-night seen memory tests (top50-v2 #4).
 *
 * Spine: a couple must not re-meet the same warm cards the next night. The
 * rolling window (ember.seen.v1) persists across nights, draw excludes it,
 * but pool exhaustion must still deal (small pools cannot starve), and the
 * window is bounded so storage never grows without limit.
 *
 * Run: node tests/seen-memory.test.mjs
 */
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-test-bundle-seen');
const ENTRY = path.join(OUT, 'game.mjs');

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

// --- localStorage stub (the engine guards every access; this one is honest) ---
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  key: (i) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};

const NS = () => ({ mode: 'mixup', decks: ['spark'], cardId: null, count: 0, skips: 6, seen: [], loveCounts: {}, drawIndex: 0, lastBombIndex: -99, safeword: '', landing: false });

async function main() {
  await mkdir(OUT, { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src/lib/game.svelte.ts')],
    bundle: true, format: 'esm', platform: 'neutral', write: true,
    outfile: ENTRY, logLevel: 'silent', loader: { '.json': 'json' },
  });
  ok('bundle emitted', existsSync(ENTRY), ENTRY);
  const g = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
  await g.loadAllDecks();

  const spark = g.DECKS.spark.cards;
  ok('spark pool exists', spark.length > 50, spark.length);

  // 1. Drawn cards land in the persisted rolling window.
  g.seedSeen([]);
  const first = g.draw('mixup', ['spark'], [], NS());
  ok('first draw returns a card', !!first, first?.id);
  const persisted1 = JSON.parse(store.get('ember.seen.v1') || '[]');
  ok('drawn card persisted to ember.seen.v1', persisted1.includes(first.id), persisted1.slice(0, 3).join(','));

  // 2. Cross-night: a fresh night (seedSeen with the NEW night's ids only) still
  //    excludes last night's cards. Simulate night 2 by seeding only one new id.
  const night1Ids = [];
  g.seedSeen([]);
  for (let i = 0; i < 20; i++) {
    const c = g.draw('mixup', ['spark'], [], NS());
    if (c) night1Ids.push(c.id);
  }
  ok('night 1 drew 20 cards', night1Ids.length === 20, night1Ids.length);
  const night2Seen = new Set();
  for (let i = 0; i < 30; i++) {
    // night boundary: engine seen resets via seedSeen([]) — recent must survive
    if (i === 0) g.seedSeen([]);
    const c = g.draw('mixup', ['spark'], [], NS());
    if (c) night2Seen.add(c.id);
  }
  const repeat = [...night2Seen].filter((id) => night1Ids.includes(id));
  ok('night 2 deals no night-1 card while pool remains', repeat.length === 0, repeat.slice(0, 3).join(','));

  // 3. Persistence round-trip: stored window reloads (fresh module state would
  //    need re-import; here we assert the stored array is valid + bounded).
  const persisted = JSON.parse(store.get('ember.seen.v1') || '[]');
  ok('persisted window is an array of ids', Array.isArray(persisted) && persisted.every((x) => typeof x === 'string'));
  ok('persisted window holds night-1 cards', night1Ids.every((id) => persisted.includes(id)));
  ok('persisted window bounded by cap', persisted.length <= 800, persisted.length);

  // 4. Exhaustion safety: tiny pool where recent covers everything must still deal.
  const tiny = spark.slice(0, 3);
  g.seedSeen(tiny.map((c) => c.id)); // recent now contains all three
  const rescued = g.draw('mixup', ['spark'], tiny.slice(3).map((c) => c.id), NS());
  // retired = [] beyond slice... draw over spark with only 3 non-recent unseen:
  const c2 = g.draw('mixup', ['spark'], spark.filter((c) => !tiny.includes(c)).map((c) => c.id), NS());
  ok('exhausted pool still deals (recent shed on retry)', !!c2, c2?.id);
  ok('rescued card is from the tiny pool', tiny.some((c) => c.id === c2?.id), c2?.id);

  // 5. forgetRecent clears storage + memory.
  g.forgetRecent();
  const afterForget = JSON.parse(store.get('ember.seen.v1') || '[]');
  ok('forgetRecent empties the window', afterForget.length === 0, afterForget.length);

  // 6. Corrupt storage must not crash load (module already loaded; exercise via
  //    a second seedSeen after poisoning + forget reload path is load-once, so
  //    assert the guard by direct poison + noteSeen of a fresh id).
  store.set('ember.seen.v1', '{not json');
  let threw = false;
  try { g.markSeen('spark-999'); } catch { threw = true; }
  ok('corrupt stored window does not crash noteSeen', !threw);

  console.log(fails.length === 0 ? `\nSEEN-MEMORY PASS (${pass} checks)` : `\n${fails.length} FAILED: ${fails.join('; ')}`);
  process.exit(fails.length === 0 ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
