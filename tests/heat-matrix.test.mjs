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
import { buildMatrix, stepCeiling } from '../src/lib/heat-matrix.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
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
eq('seven decks on disk', ids.length, 7);
const nonInferno = ids.filter((d) => d !== 'inferno' && d !== 'extreme');

// ---- Mixup at the default ceiling (the shipped default) -------------------------------------------
const mixup = buildMatrix(decks, nonInferno, 6);
eq('mixup@6 awake', mixup.awake, 600);
eq('mixup@6 asleep', mixup.asleep, 0); // every non-adult-heavy deck is <= 6
eq('mixup@6 off', mixup.off, 800); // inferno 200 + extreme 600
eq('mixup@6 totals add up', mixup.awake + mixup.asleep + mixup.off, mixup.total);
eq('mixup@6 decks on', mixup.decksOn, 5);

// ---- all decks, ceiling 6: the screenshot state (667 awake) ----------------------------------------
const all6 = buildMatrix(decks, ids, 6);
eq('all@6 awake', all6.awake, 667); // 600 + inferno's 67 <= 6
eq('all@6 asleep', all6.asleep, 733);
eq('all@6 off', all6.off, 0);
const inferno6 = all6.rows.find((r) => r.id === 'inferno');
eq('inferno@6 splits 67 / 133', [inferno6.awake, inferno6.asleep], [67, 133]);
const extreme6 = all6.rows.find((r) => r.id === 'extreme');
eq('extreme@6 is entirely asleep', [extreme6.awake, extreme6.asleep], [0, 600]);
eq('extreme cells at 7..10 are asleep', extreme6.cells.filter((c) => c.state === 'asleep').map((c) => c.level), [7, 8, 9, 10]);

// ---- the edge actually moves the numbers ---------------------------------------------------------
eq('all@7 awake', buildMatrix(decks, ids, 7).awake, 667 + 68 + 40);
eq('all@8 awake', buildMatrix(decks, ids, 8).awake, 667 + 68 + 40 + 62 + 193);
eq('all@10 awake is the whole box', buildMatrix(decks, ids, 10).awake, 1400);
eq('all@1 awake is spark only', buildMatrix(decks, ids, 1).awake, 90);

// ---- the three states stay distinct ---------------------------------------------------------------
const offDeck = buildMatrix(decks, nonInferno, 10); // everything on except inferno+extreme
const exOff = offDeck.rows.find((r) => r.id === 'extreme');
eq('a deck that is off is OFF, not asleep', [exOff.awake, exOff.asleep, exOff.off], [0, 0, 600]);
eq('off cards are counted as off, not asleep', offDeck.asleep, 0);
eq('no state is ever leaked into another', offDeck.awake + offDeck.asleep + offDeck.off, 1400);

// ---- clamps and garbage ---------------------------------------------------------------------------
eq('ceiling 0 clamps to 1', buildMatrix(decks, ids, 0).ceiling, 1);
eq('ceiling 99 clamps to 10', buildMatrix(decks, ids, 99).ceiling, 10);
eq('NaN ceiling clamps to 1', buildMatrix(decks, ids, NaN).ceiling, 1);
eq('no decks selected is coherent', buildMatrix(decks, [], 6).awake, 0);
eq('unknown deck id is ignored', buildMatrix(decks, ['nope'], 6).decksOn, 0);

// ---- the summary is a real sentence (a11y parses it) ----------------------------------------------
const s = all6.summary;
if (/667 of 1400 cards are awake tonight at edge 6/.test(s) && /733 sleep above your edge/.test(s) && /Extreme 600/.test(s)) {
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

console.log('');
if (failures) {
  console.log(`HEAT MATRIX FAILED — ${failures} assertion(s)`);
  process.exit(1);
}
console.log('HEAT MATRIX PASS — real decks, three distinct states, clamped edge, keyboard semantics, a11y summary');
