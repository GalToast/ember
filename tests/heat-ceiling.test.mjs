/**
 * Heat-ceiling invariant.
 *
 * WHY THIS EXISTS: on 2026-11-25 the board reported "the ceiling defect caps deals at 6" as the
 * blocker that would make the heat 7-10 content unreachable. I could not reproduce it on any
 * shipping path — with Inferno selected and the ceiling set to 10, 13 of 18 consecutive deals were
 * level 7-8. The real explanation is content, not code: only Inferno holds cards above 6 (levels
 * 7:68, 8:62, 9:3), so a ceiling-10 Mixup night correctly draws nothing above 6 because nothing
 * above 6 exists in those decks.
 *
 * But the *capability* was never pinned by a test, which is how a real cap could arrive silently.
 * These assertions are the pin: the draw filter honours the ceiling upward, refuses beyond it
 * downward, and the 7-10 band is reachable at all.
 */
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-heat-ceiling-bundle');
const ENTRY = path.join(OUT, 'game.mjs');

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

const night = (heatCeiling) => ({
  mode: 'mixup',
  decks: ['inferno'],
  cardId: null,
  count: 0,
  skips: 0,
  seen: [],
  loveCounts: {},
  drawIndex: 99, // clears the bomb-pacing window
  lastBombIndex: -99,
  safeword: '',
  landing: false,
  tokens: { a: 3, b: 3 },
  turn: 'a',
  release: { holder: 'a', state: 'held' },
  heatCeiling,
});

async function main() {
  await mkdir(OUT, { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src/lib/game.svelte.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    write: true,
    outfile: ENTRY,
    logLevel: 'silent',
    loader: { '.json': 'json' },
  });
  const g = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());
  await g.loadAllDecks(); // slice B: lazy decks

  ok('DEFAULT_HEAT_CEILING is 6 (documented pre-migration feel)', g.DEFAULT_HEAT_CEILING === 6, String(g.DEFAULT_HEAT_CEILING));

  // The band exists at all: Inferno must hold cards above 6, or "unreachable content" is a data
  // problem and no amount of ceiling fixing can help.
  const inferno = g.DECKS.inferno.cards;
  const above6 = inferno.filter((c) => c.level > 6);
  ok('Inferno holds cards in the 7-10 band', above6.length > 0, `${above6.length} of ${inferno.length}`);

  // CEILING 10 must actually yield 7+ — this is the assertion that would have caught a real cap.
  const seen = new Set();
  let maxAt10 = 0;
  for (let i = 0; i < 400; i++) {
    const c = g.draw('mixup', ['inferno'], [...seen], night(10));
    if (!c) break;
    seen.add(c.id);
    maxAt10 = Math.max(maxAt10, c.level);
  }
  ok('ceiling 10 can deal above level 6', maxAt10 > 6, `max dealt was ${maxAt10} over ${seen.size} draws`);

  // CEILING 6 must never exceed 6, over the whole deck.
  const seen6 = new Set();
  let maxAt6 = 0;
  for (let i = 0; i < 400; i++) {
    const c = g.draw('mixup', ['inferno'], [...seen6], night(6));
    if (!c) break;
    seen6.add(c.id);
    maxAt6 = Math.max(maxAt6, c.level);
  }
  ok('ceiling 6 never deals above level 6', maxAt6 <= 6, `max dealt was ${maxAt6}`);
  ok('ceiling 6 still fills from the eligible pool', seen6.size > 50, `${seen6.size} distinct cards`);

  // An ABSENT ceiling must fall back to 6, not to "no filter" — the safe direction.
  const seenNone = new Set();
  let maxNone = 0;
  for (let i = 0; i < 400; i++) {
    const c = g.draw('mixup', ['inferno'], [...seenNone], { ...night(undefined) });
    if (!c) break;
    seenNone.add(c.id);
    maxNone = Math.max(maxNone, c.level);
  }
  ok('absent ceiling falls back to 6 (fails closed, never open)', maxNone <= 6, `max dealt was ${maxNone}`);

  console.log(failed === 0 ? '\nHEAT CEILING INVARIANT PASS' : `\n${failed} heat-ceiling check(s) FAILED`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('heat-ceiling test crashed:', e);
  process.exit(1);
});
