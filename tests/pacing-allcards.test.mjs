#!/usr/bin/env node
/**
 * Pacing + All Cards + deck balance (Fred 2026-12-30):
 *  - "decks don't make sense, and the incrementality with the slider doesn't either"
 *  - "We don't even have an 'all cards' deck"
 *  - "shouldn't we pace the cards so people don't cum from the first draw?"
 *
 * Pins: the climb curve (gentle start, ceiling by ~14 draws, max +2 jump),
 * All Cards = every deck, first draw of an All-Cards ceiling-10 night is
 * never above level 3, deck-balanced dealing (Extreme+Mindfuck are 56% of
 * the cards but must not be 56% of the night), and mode/lastLevel survive
 * sanitizeNight. Also pins the APK art guard wiring that stops a build
 * shipping bare cards when art-local/ was never seeded.
 */
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { existsSync, readFileSync as readSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { paceCap, paceLine, PACE_RAMP_DRAWS } from '../src/lib/pacing.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
let failures = 0;
const ok = (m, cond, detail = '') => {
  if (cond) console.log(`  ok   ${m}`);
  else { console.log(`  FAIL ${m}${detail ? ` — ${detail}` : ''}`); failures++; }
};

// ---- climb curve ----
ok('first draw caps at 3 even at ceiling 10', paceCap(0, 10) === 3, `got ${paceCap(0, 10)}`);
ok('cap reaches ceiling by ramp end', paceCap(PACE_RAMP_DRAWS, 10) === 10);
ok('cap stays at ceiling after ramp', paceCap(100, 10) === 10);
ok('low ceiling is its own start (no artificial ramp)', paceCap(0, 2) === 2 && paceCap(0, 3) === 3);
ok('mid-ramp is between start and ceiling', paceCap(7, 10) > 3 && paceCap(7, 10) < 10, `got ${paceCap(7, 10)}`);
let monotone = true;
for (let i = 1; i <= 30; i++) if (paceCap(i, 10) < paceCap(i - 1, 10)) monotone = false;
ok('climb is monotone', monotone);
ok('no jump >2 past last dealt level mid-ramp', paceCap(7, 10, 3) === 5, `got ${paceCap(7, 10, 3)}`);
ok('step cap escapes a low/high-only pool eventually', paceCap(40, 10, 2) === 10, `got ${paceCap(40, 10, 2)}`);
ok('paceLine describes the climb', paceLine(10).includes('climbs to 10'));

// ---- art guard wiring (source pins; behavior is exit-code simple) ----
const pkg = JSON.parse(readSync(path.join(ROOT, 'package.json'), 'utf8'));
ok('prebuild:apk runs the art guard', pkg.scripts['prebuild:apk'].includes('check-art-staged'));
ok('art guard script exists', existsSync(path.join(ROOT, 'scripts/check-art-staged.mjs')));
const ci = readSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8');
ok('CI art-partial builds opt out explicitly', (ci.match(/EMBER_ART_PARTIAL=1 npm run build:apk/g) ?? []).length === 2);

// ---- engine behavior via bundle (same pattern as tests/game.test.mjs) ----
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const OUT = path.join(os.tmpdir(), 'ember-test-bundle-pacing');
await mkdir(OUT, { recursive: true });
const ENTRY = path.join(OUT, 'game.mjs');
await build({
  entryPoints: [path.join(ROOT, 'src/lib/game.svelte.ts')],
  bundle: true, format: 'esm', platform: 'neutral', write: true,
  outfile: ENTRY, logLevel: 'silent', loader: { '.json': 'json' },
});
const g = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
await g.loadAllDecks();

ok('All Cards mode exists in MODES', g.MODES.some((m) => m.id === 'all' && m.name === 'All Cards'));
ok('All Cards deals from every deck', JSON.stringify(g.decksFor('all')) === JSON.stringify(g.ALL_DECKS));
ok('Mixup blurb no longer claims all-but-inferno',
  !g.MODES.find((m) => m.id === 'mixup').blurb.includes('all but'));

const night = (over = {}) => ({
  mode: 'all', decks: g.ALL_DECKS, cardId: null, count: 0, skips: 6, seen: [],
  loveCounts: {}, drawIndex: 0, lastBombIndex: -99, safeword: 'red',
  landing: false, heatCeiling: 10, strikeOut: [], tokens: { a: 3, b: 3 },
  turn: 'a', adultConsent: true, ...over,
});

// First draw of a ceiling-10 All-Cards night: never the finale.
let maxFirst = 0;
for (let i = 0; i < 200; i++) {
  g.seedSeen([]);
  const c = g.draw('all', g.ALL_DECKS, [], night(), undefined, []);
  if (c) maxFirst = Math.max(maxFirst, c.level);
}
ok('first draw never above level 3 (200 trials)', maxFirst <= 3, `max ${maxFirst}`);

// Single-deck Extreme still deals (pacing is a preference, not a wall).
g.seedSeen([]);
const ex = g.draw('extreme', ['extreme'], [], night({ mode: 'extreme', decks: ['extreme'] }), undefined, []);
ok('Extreme-only night still deals level 7+ first', !!ex && ex.level >= 7, ex && `${ex.id} L${ex.level}`);

// Deck balance after the ramp: every deck gets a real share.
const shares = {};
const N = 4000;
for (let i = 0; i < N; i++) {
  g.seedSeen([]);
  const c = g.draw('all', g.ALL_DECKS, [], night({ drawIndex: 50, count: 50 }), undefined, []);
  if (c) shares[c.deck] = (shares[c.deck] ?? 0) + 1;
}
const share = (d) => (shares[d] ?? 0) / N;
ok('Spark share is deck-sized, not card-count-sized (>6%)', share('spark') > 0.06, `spark ${(share('spark') * 100).toFixed(1)}%`);
ok('Extreme share is not its 34% card share (<22%)', share('extreme') < 0.22, `extreme ${(share('extreme') * 100).toFixed(1)}%`);
ok('every deck deals in All Cards', g.ALL_DECKS.every((d) => share(d) > 0.04),
  JSON.stringify(Object.fromEntries(Object.entries(shares).map(([k, v]) => [k, +(v / N).toFixed(3)]))));

// sanitizeNight keeps the new mode + pacing state.
const clean = g.sanitizeNight({ ...night(), cardId: 'spark-001', count: 3, drawIndex: 3, seen: ['spark-001'], lastLevel: 4 });
ok('sanitizeNight keeps mode all', clean?.mode === 'all');
ok('sanitizeNight keeps lastLevel', clean?.lastLevel === 4);
const forged = g.sanitizeNight({ ...night(), cardId: 'spark-001', count: 3, drawIndex: 3, seen: ['spark-001'], lastLevel: 99 });
ok('sanitizeNight clamps forged lastLevel', forged?.lastLevel === 10);

console.log('');
if (failures) { console.log(`PACING/ALL-CARDS FAILED — ${failures} assertion(s)`); process.exit(1); }
console.log('PACING/ALL-CARDS PASS — climb, All Cards deck, deck balance, art guard');
