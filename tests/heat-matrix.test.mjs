#!/usr/bin/env node
/**
 * Heat-matrix model gate.
 *
 * The matrix makes a claim to a couple at 11pm: "667 awake" must mean 667 cards can be drawn. That is
 * arithmetic over the real deck files, so it is tested against them rather than against a fixture that
 * could drift from what ships.
 *
 * Also pins the THREE states apart, because conflating them is the mistake the first prototype made:
 * above-your-edge (asleep) and deck-not-chosen (off) are different promises and a regression that merges
 * them would read as "nothing is hidden" while 600 cards vanished.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildMatrix, stepCeiling, cardsAtOrBelow, poolRecipe } from '../src/lib/heat-matrix.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const REG = JSON.parse(readFileSync(`${ROOT}docs/counts-registry.json`, 'utf8'));
const REG_TOTAL = REG.decks.total;
const REG_EXTREME = REG.decks.byDeck.extreme.cards;
let failures = 0;
const ok = (m) => console.log(`  ok   ${m}`);
const eq = (m, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) ok(`${m} (${JSON.stringify(got)})`);
  else {
    console.log(`  FAIL ${m} — got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
    failures++;
  }
};

// ---- the real box -------------------------------------------------------------------------------
const decks = readdirSync(`${ROOT}content/decks`)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(`${ROOT}content/decks/${f}`, 'utf8')))
  .sort((a, b) => a.id.localeCompare(b.id));

const ids = decks.map((d) => d.id);
eq('eight decks on disk', ids.length, 8);
// Mixup is the APP's set, not "everything but inferno/extreme": src/lib/game.svelte.ts
// decksFor('mixup') returns exactly spark/closer/slowburn/afterdark/curious. mindfuck is on disk
// (400 cards, heats 8/9/10, owner ruling 5678) but is NOT in ALL_DECKS or any decksFor() arm yet
// - the ingest's eleven sites are still outstanding - so it is excluded here to keep this test
// modelling the shipped app. When the ingest lands, this filter is the line that must change.
const mixupIds = ids.filter((d) => ['spark', 'closer', 'slowburn', 'afterdark', 'curious'].includes(d));
const nonInferno = ids.filter((d) => d !== 'inferno' && d !== 'extreme' && d !== 'mindfuck');

// ---- Mixup at the default ceiling (the shipped default) -------------------------------------------
const mixup = buildMatrix(decks, mixupIds, 6); // the APP's mixup: decksFor('mixup'), five decks
eq('mixup@6 awake', mixup.awake, 600);
eq('mixup@6 asleep', mixup.asleep, 0); // every non-adult-heavy deck is <= 6
eq('mixup@6 off', mixup.off, REG.decks.byDeck.inferno.cards + REG_EXTREME + REG.decks.byDeck.mindfuck.cards); // inferno + extreme + mindfuck (all off)
eq('mixup@6 totals add up', mixup.awake + mixup.asleep + mixup.off, mixup.total);
eq('mixup@6 decks on', mixup.decksOn, 5);

// ---- all decks, ceiling 6: the screenshot state (667 awake) ----------------------------------------
const all6 = buildMatrix(decks, ids, 6);
eq('all@6 awake', all6.awake, 667); // 600 + inferno's 67 <= 6
const ASLEEP6 = REG_TOTAL - 667; // awake@6 = 667 is level-distribution arithmetic, kept literal
eq('all@6 asleep', all6.asleep, ASLEEP6); // total - 667; extreme + inferno 133 + mindfuck 400 sleep at edge 6 (EXN truths L7-10 all asleep)
eq('all@6 off', all6.off, 0);
const inferno6 = all6.rows.find((r) => r.id === 'inferno');
eq('inferno@6 splits 67 / 133', [inferno6.awake, inferno6.asleep], [67, 133]);
const extreme6 = all6.rows.find((r) => r.id === 'extreme');
eq('extreme@6 is entirely asleep', [extreme6.awake, extreme6.asleep], [0, REG_EXTREME]);
eq('extreme cells at 7..10 are asleep', extreme6.cells.filter((c) => c.state === 'asleep').map((c) => c.level), [7, 8, 9, 10]);

// ---- the edge actually moves the numbers ---------------------------------------------------------
eq('all@7 awake', buildMatrix(decks, ids, 7).awake, 667 + 68 + 40 + 5); // +5 EXN L7 truths
// mindfuck (400 cards, heats 8/9/10 only per owner ruling 5678) joins at level 8: 127 cards.
// Derived, not inferred - counted from content/decks/mindfuck.json by script on 2026-12-04:
//   mindfuck by level {8: 127, 9: 159, 10: 114}; all eight decks total 1820.
eq('all@8 awake', buildMatrix(decks, ids, 8).awake, 667 + 68 + 40 + 62 + 193 + 127 + 10); // +10 EXN L7+L8 truths
eq('all@10 awake is the whole box', buildMatrix(decks, ids, 10).awake, REG_TOTAL);
eq('all@1 awake is spark only', buildMatrix(decks, ids, 1).awake, 90);

// ---- the three states stay distinct ---------------------------------------------------------------
const offDeck = buildMatrix(decks, nonInferno, 10); // everything on except inferno+extreme
const exOff = offDeck.rows.find((r) => r.id === 'extreme');
eq('a deck that is off is OFF, not asleep', [exOff.awake, exOff.asleep, exOff.off], [0, 0, REG_EXTREME]);
eq('off cards are counted as off, not asleep', offDeck.asleep, 0);
eq('no state is ever leaked into another', offDeck.awake + offDeck.asleep + offDeck.off, REG_TOTAL);

// ---- clamps and garbage ---------------------------------------------------------------------------
eq('ceiling 0 clamps to 1', buildMatrix(decks, ids, 0).ceiling, 1);
eq('ceiling 99 clamps to 10', buildMatrix(decks, ids, 99).ceiling, 10);
eq('NaN ceiling clamps to 1', buildMatrix(decks, ids, NaN).ceiling, 1);
eq('no decks selected is coherent', buildMatrix(decks, [], 6).awake, 0);
eq('unknown deck id is ignored', buildMatrix(decks, ['nope'], 6).decksOn, 0);

// ---- the summary is a real sentence (a11y parses it) ----------------------------------------------
const s = all6.summary;
if (new RegExp(`667 of ${REG_TOTAL} cards are awake tonight at edge 6`).test(s) && new RegExp(`${ASLEEP6} sleep above your edge`).test(s) && new RegExp(`Extreme ${REG_EXTREME}`).test(s)) {
  ok('summary states awake total, edge, sleeping and which decks sleep');
} else {
  console.log(`  FAIL summary is not informative — "${s}"`);
  failures++;
}

// ---- keyboard semantics ---------------------------------------------------------------------------
eq('ArrowRight steps up', stepCeiling(6, 'ArrowRight'), 7);
eq('ArrowLeft steps down', stepCeiling(6, 'ArrowLeft'), 5);
eq('PageDown steps two', stepCeiling(6, 'PageDown'), 4);
eq('Home is 1', stepCeiling(6, 'Home'), 1);
eq('End is 10', stepCeiling(6, 'End'), 10);
eq('ArrowRight at 10 stays 10', stepCeiling(10, 'ArrowRight'), 10);
eq('ArrowLeft at 1 stays 1', stepCeiling(1, 'ArrowLeft'), 1);
eq('unknown key changes nothing', stepCeiling(6, 'Tab'), 6);

// ---- counts honesty: one primitive + a recipe that explains the number --------------------------
const loaded = Object.fromEntries(decks.map((d) => [d.id, d]));
const deckNames = Object.fromEntries(decks.map((d) => [d.id, d.name ?? d.id]));
eq('cardsAtOrBelow agrees with buildMatrix.awake (mixup@6)',
  cardsAtOrBelow(mixupIds.flatMap((id) => loaded[id].cards), 6), mixup.awake);
const selectedMixup = mixupIds.filter((id) => id !== 'slowburn');
const recipe = poolRecipe({
  selected: selectedMixup,
  vibeName: 'Mixup',
  vibeDecks: mixupIds,
  ceiling: 6,
  loaded,
  deckNames,
});
eq('recipe count matches buildMatrix for the selected decks',
  recipe.count, buildMatrix(decks, selectedMixup, 6).awake);
eq('recipe shows the vibe and the exclusion in plain words, heat said once on the thumb',
  recipe.recipe, 'Mixup without Slow Burn');
eq('recipe is complete when all selected decks are loaded', recipe.complete, true);
eq('recipe hides when it would only repeat the vibe name',
  poolRecipe({ selected: mixupIds, vibeName: 'Mixup', vibeDecks: mixupIds, ceiling: 6, loaded, deckNames }).recipe, '');
const partial = poolRecipe({
  selected: ['spark', 'slowburn'], vibeName: 'Mixup', vibeDecks: mixupIds,
  ceiling: 6, loaded: { spark: loaded.spark }, deckNames,
});
eq('recipe flags a still-loading deck honestly', partial.complete, false);
eq('recipe names both exclusions and additions',
  poolRecipe({ selected: [...mixupIds, 'inferno'], vibeName: 'Mixup', vibeDecks: mixupIds, ceiling: 6, loaded, deckNames })
    .recipe === 'Mixup plus Inferno', true);
const custom = poolRecipe({
  selected: ['spark', 'slowburn'], vibeName: null, vibeDecks: null,
  ceiling: 6, loaded, deckNames,
});
eq('custom mode names selected decks once, no duplicate + terms',
  custom.recipe, 'Spark · Slow Burn');

console.log('');
if (failures) {
  console.log(`HEAT MATRIX FAILED — ${failures} assertion(s)`);
  process.exit(1);
}
console.log('HEAT MATRIX PASS — real decks, three distinct states, clamped edge, keyboard semantics, a11y summary');
