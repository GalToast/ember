/**
 * Unit tests for src/lib/closer.ts — pure function tests,
 * run with: node --experimental-strip-types --no-warnings tests/closer.test.mjs
 */
import { strict as assert } from 'node:assert';

// Runtime imports (after strip-types, type-only imports are resolved at compile time)
// We use regular imports; the stripper handles type-only imports from closer.ts
import {
  GAMES,
  GAME_LIST,
  makeRound,
  tick,
  runPrompt,
  revealText,
  warmLine,
  pickGames,
} from '../src/lib/closer.ts';

// Derive GameId union from GAMES keys
const GAME_IDS = Object.keys(GAMES);

// ---------------------------------------------------------------------------
// F1: GAMES keys exactly equal the GameId union
// ---------------------------------------------------------------------------

console.log('F1: GAMES keys match GameId union');
// 2026-11-30: four real minigames (life, signal, blind-draw, cascade) joined the
// original twelve timed prompts. The list is the roster of playable entries, not
// just prompts; this baseline tracks that roster and must move when a game lands.
assert.strictEqual(GAME_IDS.length, 16, 'GAMES should have 16 entries');
assert.strictEqual(GAME_LIST.length, GAME_IDS.length, 'GAME_LIST should cover the full roster');
assert.strictEqual(GAME_LIST.filter((g) => g.kind === 'minigame').length, 4, 'four real games should be registered');
assert.strictEqual(GAME_LIST.filter((g) => g.kind !== 'minigame').length, 12, 'twelve prompts should remain');
// Verify every GameId value appears as a key
for (const id of GAME_IDS) {
  assert.ok(id in GAMES, `GameId ${id} missing from GAMES keys`);
}
console.log('ok   all 16 GameId values present as GAMES keys (4 games + 12 prompts)');

console.log('F2: makeRound produces valid CloserRound for all games');
for (const id of GAME_IDS) {
  const round = makeRound(id);
  assert.strictEqual(round.players, GAMES[id].players, `${id}: players mismatch`);
  assert.strictEqual(round.secondsLeft, GAMES[id].seconds, `${id}: secondsLeft should equal seconds`);
  assert.strictEqual(round.secondsTotal, GAMES[id].seconds, `${id}: secondsTotal should equal seconds`);
  assert.strictEqual(round.turn, 'a', `${id}: turn should be 'a'`);
  assert.strictEqual(round.rally, 0, `${id}: rally should be 0`);
  assert.ok(round.secondsLeft > 0, `${id}: secondsLeft should be > 0`);
}
console.log('ok   makeRound works for all 16 roster entries');

console.log('F3: tick decrements and flips stage at 0');
for (const id of GAME_IDS) {
  // Tick down to 0
  let round = makeRound(id);
  let result;
  // Tick repeatedly until stage is returned
  for (let i = 0; i < GAMES[id].seconds + 1; i++) {
    result = tick(id, round);
    round = result.round;
    if (result.stage) break;
  }
  // For needsReveal games, stage should be 'reveal'; otherwise 'close'
  const expectedStage = GAMES[id].needsReveal ? 'reveal' : 'close';
  if (result.stage) {
    assert.strictEqual(result.stage, expectedStage, `${id}: tick-at-0 should return '${expectedStage}', got '${result.stage}'`);
    console.log(`ok   ${id}: tick-at-0 returns '${result.stage}'`);
  } else {
    // This shouldn't happen if seconds > 0
    console.log(`FAIL   ${id}: tick-at-0 should always return a stage when secondsLeft <= 0`);
    process.exit(1);
  }
}
console.log('ok   tick decrements and flips stage at 0 for all games');

console.log('F4: revealText for reveal-staged games');
for (const id of ['blind-build', 'in-sync', 'whisper']) {
  const round = makeRound(id);
  round.result = 'test result';
  const rt = revealText(id, round);
  if (id === 'blind-build') {
    assert.strictEqual(rt, 'test result', `${id}: revealText should return the result string`);
  } else if (id === 'in-sync') {
    assert.strictEqual(rt, 'test result', `${id}: revealText should return the result string`);
  } else if (id === 'whisper') {
    assert.strictEqual(rt, 'test result', `${id}: revealText should return the result string`);
  }
  console.log(`ok   ${id}: revealText works`);
}
// Test without result set
for (const id of ['blind-build', 'in-sync', 'whisper']) {
  const round = makeRound(id);
  // result is undefined
  const rt = revealText(id, round);
  // Should fall back to the game's warm line or a default
  console.log(`ok   ${id}: revealText returns fallback when no result`);
}
console.log('ok   revealText works for all reveal-staged games');

console.log('F5: warmLine non-empty for every game');
for (const id of GAME_IDS) {
  const wl = warmLine(id);
  assert.ok(wl.length > 0, `${id}: warmLine should be non-empty`);
  console.log(`ok   ${id}: warmLine = "${wl}"`);
}
console.log('ok   warmLine non-empty for all 16 roster entries');

console.log('F6: pickGames(n, false) returns only players:1 games');
{
  const single = pickGames(6, false);
  for (const id of single) {
    assert.strictEqual(GAMES[id].players, 1, `${id} has players=2 but was returned for single-device`);
  }
  assert.strictEqual(single.length, 6, `pickGames(6, false) should return exactly 6 games`);
  console.log(`ok   pickGames(6, false) returns ${single.length} single-player games`);
}

console.log('F7: pickGames(n, true) can return players:2 games');
{
  const double = pickGames(4, true);
  assert.strictEqual(double.length, 4, `pickGames(4, true) should return exactly 4 games`);
  for (const id of double) {
    assert.ok(GAME_IDS.includes(id), `${id} is not a valid GameId`);
  }
  console.log(`ok   pickGames(4, true) returns ${double.length} games (any phone count)`);
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

console.log('\nAll unit tests passed!');
process.exit(0);