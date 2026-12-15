/**
 * D1 theme weighting tests (top50-v2 #35 consumer).
 *
 * Spine: Cascade agree-counts nudge draws toward categories the couple
 * agrees on — weight 1 + 2×agree-share (1×..3×), NEVER below 1 (weighting
 * nudges, exclusion is strike-out's job), and with no record the draw is
 * uniform (pre-feature behavior preserved).
 */
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-test-bundle-d1w');
const ENTRY = path.join(OUT, 'game.mjs');

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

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
  loveCounts: {}, drawIndex: 0, lastBombIndex: -99, safeword: '', landing: false,
  heatCeiling: 10, ...over,
});

const card = (id, category) => ({ id, deck: 'custom', type: 'truth', level: 3, text: id, love: 'words', category });

async function main() {
  await mkdir(OUT, { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src/lib/game.svelte.ts')],
    bundle: true, format: 'esm', platform: 'neutral', write: true,
    outfile: ENTRY, logLevel: 'silent', loader: { '.json': 'json' },
  });
  ok('bundle emitted', existsSync(ENTRY), ENTRY);
  const g = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());

  // --- themeWeight unit pins ---
  const C = (category) => card('x', category);
  ok('no category => weight 1', g.themeWeight(card('x', undefined), { family: { split: 0, agreed: 9 } }) === 1);
  ok('unknown category in record => weight 1', g.themeWeight(C('family'), {}) === 1);
  ok('zero totals => weight 1', g.themeWeight(C('family'), { family: { split: 0, agreed: 0 } }) === 1);
  ok('fully agreed => weight 3', g.themeWeight(C('family'), { family: { split: 0, agreed: 4 } }) === 3);
  ok('fully split => weight 1 (never below 1)', g.themeWeight(C('family'), { family: { split: 4, agreed: 0 } }) === 1);
  ok('half agreed => weight 2', g.themeWeight(C('family'), { family: { split: 2, agreed: 2 } }) === 2);

  // --- statistical: agreed category deals ~3x in a 1v1 pool ---
  const pool = [card('fam-1', 'family'), card('money-1', 'money')];
  store.set('ember.themes', JSON.stringify({
    family: { split: 0, agreed: 6 },
    money: { split: 6, agreed: 0 },
  }));
  if (g.forgetRecent) g.forgetRecent();
  g.seedSeen([]);
  // NOTE: seen/recent must not eat the 2-card pool across iterations —
  // exhausting the pool is fine (draw sheds seen and retries), the
  // family:money ratio is what carries the signal.
  let fam = 0, mon = 0, other = 0;
  for (let i = 0; i < 300; i++) {
    const c = g.draw('custom', [], [], NS({ drawIndex: i }), undefined, pool);
    if (c?.category === 'family') fam++;
    else if (c?.category === 'money') mon++;
    else other++;
  }
  ok(`agreed category out-deals split category (${fam} vs ${mon} of 300)`, fam > mon * 1.8 && other === 0, `fam=${fam} mon=${mon}`);

  // --- no record: uniform-ish, both categories deal ---
  store.delete('ember.themes');
  if (g.forgetRecent) g.forgetRecent();
  g.seedSeen([]);
  fam = 0; mon = 0;
  for (let i = 0; i < 120; i++) {
    const c = g.draw('custom', [], [], NS({ drawIndex: i }), undefined, pool);
    if (c?.category === 'family') fam++;
    else if (c?.category === 'money') mon++;
  }
  ok(`no record deals both categories (${fam}/${mon} of 120)`, fam > 30 && mon > 30, `fam=${fam} mon=${mon}`);

  // --- corrupt record must not break or skew the draw ---
  store.set('ember.themes', 'not-json{');
  if (g.forgetRecent) g.forgetRecent();
  g.seedSeen([]);
  const c = g.draw('custom', [], [], NS({}), undefined, pool);
  ok('corrupt theme record still draws', !!c, c?.id);

  console.log(fails.length === 0 ? `\nD1-WEIGHT PASS (${pass} checks)` : `\n${fails.length} FAILED: ${fails.join('; ')}`);
  process.exit(fails.length === 0 ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
