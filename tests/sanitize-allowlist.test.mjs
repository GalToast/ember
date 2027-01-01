/**
 * Seed-boundary truthfulness + storage sanitizer allowlist.
 * Run: node --experimental-strip-types --no-warnings tests/sanitize-allowlist.test.mjs
 */
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { sanitizeSeeds, seedBoundaryTags, sanitizeBoundaryTags } from '../src/lib/seeds.ts';
import { parseImportPayload, isImportableKey } from '../src/lib/privacy-import.ts';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => { if (cond) { pass++; console.log('ok   ' + name); } else { fail++; console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); } };

// seeds: free text never becomes a tag; structured tags survive, junk drops
const seeds = sanitizeSeeds([
  { who: 'a', wish: 'slow mornings', boundary: 'no anal tonight', boundaryTags: ['anal', 'bogus', 'anal'] },
  { who: 'b', wish: 'more talk', boundary: 'work' },
  { who: 'a', wish: 'dupe seat' },
  null, { who: 'x', wish: 'nope' },
]);
ok('seeds sanitized + deduped by seat', seeds.length === 2 && seeds[0].boundaryTags.join() === 'anal');
ok('free-text boundary is not enforcement', seedBoundaryTags([seeds[1]]).length === 0);
ok('seed tags union', seedBoundaryTags(seeds).join() === 'anal');
ok('bare-string tags rejected', sanitizeBoundaryTags('anal').length === 0);

// privacy import allowlist
const imp = (data) => parseImportPayload(JSON.stringify({ version: 1, data }));
ok('known keys import', imp({ 'ember.muted': '1', 'ember.night': '{"cardId":"x"}' }).ok);
const ageImp = imp({ 'ember.age.v1': '{"confirmed":true}', 'ember.muted': '1' });
ok('age pre-confirm dropped, never imported', ageImp.ok && !('ember.age.v1' in ageImp.incoming) && ageImp.incoming['ember.muted'] === '1');
ok('test hook rejected', !imp({ 'ember.focusCustom': '1' }).ok);
ok('unknown ember key rejected', !imp({ 'ember.evil': 'x' }).ok);
ok('coach prefix allowed', imp({ 'ember.coach.economy.v1': '1' }).ok && isImportableKey('ember.towerasync.room1'));
ok('non-string value rejected', !imp({ 'ember.muted': 1 }).ok);
ok('corrupt JSON value rejected', !imp({ 'ember.night': '{nope' }).ok);

// night/custom sanitizers via esbuild bundle (game.svelte.ts import graph)
const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-sanitize-bundle');
await mkdir(OUT, { recursive: true });
await build({ entryPoints: [path.join(ROOT, 'src/lib/game.svelte.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: path.join(OUT, 'game.mjs'), logLevel: 'silent' });
const { sanitizeNight, sanitizeCustomCards } = await import(pathToFileURL(path.join(OUT, 'game.mjs')).href);

const night = sanitizeNight({
  mode: 'bogus', decks: ['spark', 'nope', 7], cardId: 'spark-001', count: 5, skips: 'x',
  seen: ['a', 1, 'a'], strikeOut: 'anal', seeds: [null, { who: 'a', wish: 'hi there', boundaryTags: ['oral'] }],
  heatCeiling: 99, adultConsent: 'yes', tokens: { a: -5, b: 2 }, turn: 'z', safeword: 42,
  gatedCard: { id: 'x', type: 'dare', text: 'do it', tags: 'anal', level: 10 },
});
ok('night survives corrupt fields', !!night && night.mode === 'mixup' && night.decks.join() === 'spark');
ok('bare-string strikeOut does not un-strike into letters', night.strikeOut.length === 0);
ok('night seeds sanitized', night.seeds.length === 1 && night.seeds[0].boundaryTags.join() === 'oral');
ok('ceiling clamped, consent not widened', night.heatCeiling === 10 && night.adultConsent === false);
ok('tokens/turn/safeword coerced', night.tokens.a === 0 && night.turn === 'a' && night.safeword === '');
ok('incoherent gated card dropped (fix200 #72)', night.gatedCard === null);
ok('corrupt night absent', sanitizeNight({ cardId: 5, count: 3 }) === null && sanitizeNight(null) === null);

// Fresh pass-the-phone night held at the safeword gate: count 0, no cardId
// yet, but seeds/strike-outs/held card are a real night - reload must keep it.
const gatedFresh = sanitizeNight({
  mode: 'extreme', decks: ['extreme'], cardId: null, count: 0, skips: 6, seen: [],
  drawIndex: 0, safeword: '', ptp: true, gatedFrom: 'ptp', strikeOut: ['anal'],
  seeds: [{ who: 'a', wish: 'hi there', boundaryTags: ['anal'] }],
  gatedCard: { id: 'extreme-1', deck: 'extreme', type: 'dare', text: 'held', level: 8 },
});
ok('fresh gated PTP night (count 0) survives sanitize', !!gatedFresh && gatedFresh.count === 0 && gatedFresh.gatedCard?.id === 'extreme-1');
ok('gated PTP night keeps seeds + strike-outs + gatedFrom',
  !!gatedFresh && gatedFresh.seeds.length === 1 && gatedFresh.strikeOut.join() === 'anal' && gatedFresh.gatedFrom === 'ptp' && gatedFresh.ptp === true);
ok('count-0 night without a held card is still a ghost',
  sanitizeNight({ cardId: 'spark-001', count: 0 }) === null && sanitizeNight({ count: 0 }) === null);

const custom = sanitizeCustomCards([
  { id: 'c1', type: 'dare', text: 'kiss', level: 10, tags: 'anal' },
  { id: 'c2', text: 'missing type' },
  { id: 'c1', type: 'truth', text: 'dupe id' },
  'junk',
]);
// Overflow fix: an id collision between DISTINCT cards keeps both (suffixed
// id) instead of silently dropping one; only true duplicates dedupe.
ok('custom sanitized: type required, collision kept, level capped 6', custom.length === 2 && custom[0].level === 6 && custom[0].tags === undefined && custom[0].id !== custom[1].id);

console.log(`\nsanitize-allowlist: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
