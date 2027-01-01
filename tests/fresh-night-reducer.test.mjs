/** Fresh-night initialization contract for #343: atomic START_NIGHT payload + silent reset. */
import { build } from 'esbuild';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-fresh-night-reducer-test');
const ENTRY = path.join(OUT, 'reducer.mjs');
let pass = 0;
const fails = [];
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};
const eq = (name, got, want) => ok(name, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const card = { id: 'contract-card', deck: 'spark', type: 'truth', level: 1, text: 'Neutral contract card.' };
function makeState() {
  return {
    screen: { type: 'setup' },
    night: {
      mode: 'inferno', decks: ['extreme'], cardId: 'old-card', count: 4, skips: 2,
      seen: ['old-card'], loveCounts: { old: 2 }, drawIndex: 7, lastBombIndex: 3,
      safeword: 'old-word', landing: true, tokens: { a: 0, b: 1 }, turn: 'b',
      release: { holder: 'a', state: 'spent' }, gatedCard: card, ptp: true,
      heatCeiling: 9, adultConsent: true, timeRemaining: 99, softenNext: true,
      seeds: [{ who: 'a', wish: 'Old wish', boundary: 'Old boundary' }],
    },
    persisted: { names: { a: 'A', b: 'B' }, nights: [], retired: [] },
    stageMode: false,
  };
}
const freshEvent = () => ({
  type: 'START_NIGHT', mode: 'mixup', decks: ['spark', 'closer'], heatCeiling: 6,
  adultConsent: false, safeword: 'new-word', strikeOut: ['anal'],
  seeds: [{ who: 'a', wish: 'More together', boundary: 'No pressure' }],
  seen: ['base-1'],
});

async function main() {
  await mkdir(OUT, { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src/lib/reducer.ts')], bundle: true, format: 'esm',
    platform: 'neutral', write: true, outfile: ENTRY, logLevel: 'silent', loader: { '.json': 'json' },
  });
  ok('reducer bundle emitted', existsSync(ENTRY), ENTRY);
  const { reducer, loadAllDecks } = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
  await loadAllDecks();

  // Legacy no-payload callers keep count+1/advance behavior.
  {
    const s = makeState();
    const n = reducer(s, { type: 'START_NIGHT' });
    eq('legacy START_NIGHT increments count', n.night.count, 5);
    eq('legacy START_NIGHT enters play', n.screen.type, 'play');
    eq('legacy caller state is not mutated', s.night.count, 4);
  }

  // Silent fresh payload resets night without dealing or changing screen. Audit 2026-12-22
  // #3/#7: it DOES reset the previous night's tallies (count/skips/landing/keeper) — the old
  // "keep" behavior made a Pass from home inherit 5 cards and Keep going count its first
  // card as 2.
  {
    const s = makeState();
    const event = { ...freshEvent(), silent: true };
    const n = reducer(s, event);
    eq('silent reset keeps screen', n.screen.type, 'setup');
    eq('silent reset resets count to 0', n.night.count, 0);
    eq('silent reset refills skips to 6', n.night.skips, 6);
    eq('silent reset clears stale cardId (#73)', n.night.cardId, null);
    eq('silent reset clears landing flag', n.night.landing, false);
    eq('silent reset clears seen to payload', JSON.stringify(n.night.seen), JSON.stringify(['base-1']));
    eq('silent reset clears love counts', JSON.stringify(n.night.loveCounts), '{}');
    eq('silent reset resets draw index', n.night.drawIndex, 0);
    eq('silent reset resets bomb index', n.night.lastBombIndex, -99);
    eq('silent reset applies mode', n.night.mode, 'mixup');
    eq('silent reset applies decks', JSON.stringify(n.night.decks), JSON.stringify(['spark', 'closer']));
    eq('silent reset applies heat ceiling', n.night.heatCeiling, 6);
    eq('silent reset applies adult consent', n.night.adultConsent, false);
    eq('silent reset applies safeword', n.night.safeword, 'new-word');
    eq('silent reset applies strike-outs before first deal', JSON.stringify(n.night.strikeOut), JSON.stringify(['anal']));
    eq('silent reset clears timeRemaining', n.night.timeRemaining, undefined);
    eq('silent reset clears softenNext', n.night.softenNext, false);
    eq('silent reset restores tokens', JSON.stringify(n.night.tokens), JSON.stringify({ a: 3, b: 3 }));
    eq('silent reset restores turn', n.night.turn, 'a');
    eq('silent reset restores release holder', n.night.release.holder, 'b');
    eq('silent reset restores release state', n.night.release.state, 'held');
    eq('silent reset clears gated card', n.night.gatedCard, null);
    eq('silent reset clears ptp', n.night.ptp, false);
    eq('silent reset clones seeds', n.night.seeds.length, 1);
    ok('silent reset does not share seed object', n.night.seeds[0] !== event.seeds[0]);
    eq('silent reset preserves seed wish', n.night.seeds[0].wish, 'More together');
    eq('source night remains unchanged', s.night.mode, 'inferno');
  }

  // Non-silent fresh payload resets and deals atomically; count still increments once.
  {
    const s = makeState();
    const event = freshEvent();
    const n = reducer(s, event);
    eq('fresh START_NIGHT enters play', n.screen.type, 'play');
    eq('fresh START_NIGHT counts the first card once', n.night.count, 1);
    eq('fresh START_NIGHT resets tokens', JSON.stringify(n.night.tokens), JSON.stringify({ a: 3, b: 3 }));
    eq('fresh START_NIGHT advances turn after reset', n.night.turn, 'b');
    eq('fresh START_NIGHT keeps release holder', n.night.release.holder, 'b');
    eq('fresh START_NIGHT applies mode', n.night.mode, 'mixup');
    eq('fresh START_NIGHT applies safeword', n.night.safeword, 'new-word');
    eq('fresh START_NIGHT resets draw index after deal', n.night.drawIndex, 1);
    ok('fresh START_NIGHT includes payload seen and dealt card', n.night.seen.includes('base-1') && n.night.seen.length >= 2, JSON.stringify(n.night.seen));
    eq('fresh START_NIGHT clones seeds', n.night.seeds.length, 1);
    ok('fresh START_NIGHT does not share seed object', n.night.seeds[0] !== event.seeds[0]);
    eq('source night remains unchanged after fresh deal', s.night.count, 4);
  }

  // App begin delegates initialization instead of assigning night fields directly.
  const lifecycle = await readFile(path.join(ROOT, 'src/lib/engine/night-lifecycle.svelte.ts'), 'utf8');
  const begin = /function begin\(silent = false(?:, snap\?: StartSnapshot)?\) \{([\s\S]*?)\n    \}/.exec(lifecycle)?.[1] ?? '';
  ok('App begin dispatches START_NIGHT payload', begin.includes("type: 'START_NIGHT'") && begin.includes('silent,') && begin.includes('seeds: nextSeeds') && begin.includes('seen: nextSeen'), begin.slice(0, 240));
  ok('App begin has no direct night seen initialization', !begin.includes('night.seen ='));
  ok('App begin has no direct night token initialization', !begin.includes('night.tokens ='));
  ok('App begin has no direct night release initialization', !begin.includes('night.release ='));
  ok('App begin has no direct night mode initialization', !begin.includes('night.mode ='));
}

await main();
console.log(fails.length === 0 ? `\nFRESH NIGHT REDUCER PASS (${pass} assertions)` : `\nFRESH NIGHT REDUCER FAIL (${fails.length}); ${pass} passed`);
process.exit(fails.length === 0 ? 0 : 1);
