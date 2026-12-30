/**
 * Hot & Cold — the rules, asserted. Distance bands, the found radius, the tap budget, and the score.
 */
import {
  initGame,
  beginGame,
  chooseDifficulty,
  hide,
  confirmHide,
  passVeil,
  seek,
  nextRound,
  bandFor,
  heatFor,
  distance,
  score,
  closingLine,
  radiusFor,
  rewardFor,
  roundPayout,
  totalPayout,
  personPayout,
  payoutLine,
  DIFFICULTIES,
  STEP,
  FOUND_RADIUS,
  MAX_TAPS,
  ROUNDS,
  TAP_POOL,
} from '../src/lib/minigames/hot-cold.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

const P = (x, y) => ({ x, y });
/** Hiding is now three moves: pick the rung, place the spot, hand over. */
const arm = (g, gid = 'close') => chooseDifficulty(g, gid);

// ---- the bands are ordered and named ------------------------------------------------
{
  check('a point on the hidden spot is found', bandFor(0) === 'found');
  check('the found radius is inclusive', bandFor(FOUND_RADIUS) === 'found');
  check('just outside the radius is hot, not found', bandFor(FOUND_RADIUS + 0.001) === 'hot');
  const ladder = [0, 0.1, 0.2, 0.3, 0.45, 0.9].map((d) => bandFor(d));
  check('the ladder runs found -> freezing', JSON.stringify(ladder) === JSON.stringify(['found', 'hot', 'warm', 'cool', 'cold', 'freezing']), ladder);
  check('every band carries a heat number', [0, 0.1, 0.2, 0.3, 0.45, 0.9].every((d) => heatFor(d) >= 0));
  check('heat decreases with distance', heatFor(0) > heatFor(0.2) && heatFor(0.2) > heatFor(0.5), [heatFor(0), heatFor(0.2), heatFor(0.5)]);
  check('band and heat agree at every step', [0, 0.1, 0.2, 0.3, 0.45, 0.9].every((d) => bandFor(d) !== 'freezing' || heatFor(d) === 0));
}

// ---- distance is euclidean in normalised space --------------------------------------
check('distance is 0 for the same point', distance(P(0.5, 0.5), P(0.5, 0.5)) === 0);
check('a horizontal offset is its own distance', Math.abs(distance(P(0, 0), P(0.3, 0)) - 0.3) < 1e-9);
check('a diagonal is the hypotenuse', Math.abs(distance(P(0, 0), P(0.3, 0.4)) - 0.5) < 1e-9);

// ---- the machine ----------------------------------------------------------------------
{
  let g = initGame();
  check('a game starts on the intro with player one hiding', g.phase === 'intro' && g.hider === 0);
  g = beginGame(g);
  check('begin opens the hide stage with one empty round', g.phase === 'hide' && g.rounds.length === 1 && g.rounds[0].hidden === null);
  check('seeking before hiding is refused', seek(g, P(0.5, 0.5)).phase === 'hide');

  g = arm(g);
  g = hide(g, P(0.6, 0.4));
  check('hiding stores the point and KEEPS the hider on the hide stage', g.phase === 'hide' && g.rounds[0].hidden !== null);
  check('a second tap can correct the spot', hide(g, P(0.1, 0.1)).rounds[0].hidden.x === 0.1);
  const beforeConfirm = g;
  g = confirmHide(g);
  check('confirming hands over to the veil', g.phase === 'veil');
  check('confirming without a spot is refused', confirmHide({ ...beforeConfirm, rounds: [{ hidden: null, guesses: [], foundIn: null, difficulty: 'close' }] }).phase === 'hide');
  check('a hidden point is clamped to the field', JSON.stringify(hide({ ...g, phase: 'hide' }, P(-1, 2)).rounds[0].hidden) === JSON.stringify(P(0, 1)));
  check('seeking from the veil is refused', seek(g, P(0.6, 0.4)).phase === 'veil');

  g = passVeil(g);
  check('passing the veil opens the search', g.phase === 'seek');

  g = seek(g, P(0.2, 0.8));
  check('a cold guess keeps the search open', g.phase === 'seek' && g.rounds[0].guesses.length === 1);
  check('the guess records its band', g.rounds[0].guesses[0].band === 'cold' || g.rounds[0].guesses[0].band === 'freezing', g.rounds[0].guesses[0].band);

  g = seek(g, P(0.605, 0.405));
  check('a guess inside the radius ends the search', g.phase === 'reveal');
  check('the round records how many taps it took', g.rounds[0].foundIn === 2, g.rounds[0].foundIn);
}

// ---- the tap budget -------------------------------------------------------------------
{
  let g = passVeil(confirmHide(hide(arm(beginGame(initGame())), P(0.5, 0.5))));
  for (let i = 0; i < MAX_TAPS; i++) g = seek(g, P(0.05, 0.05));
  check('the search gives up after the tap budget', g.phase === 'reveal');
  check('and does not claim it was found', g.rounds[0].foundIn === null, g.rounds[0].foundIn);
  check('every tap is recorded', g.rounds[0].guesses.length === MAX_TAPS, g.rounds[0].guesses.length);
  check('seeking after the reveal is refused', seek(g, P(0.5, 0.5)).phase === 'reveal');
}

// ---- rounds alternate, and the game ends ---------------------------------------------
{
  let g = beginGame(initGame());
  const hiders = [];
  for (let r = 0; r < ROUNDS; r++) {
    hiders.push(g.hider);
    g = confirmHide(hide(arm(g), P(0.5, 0.5)));
    g = passVeil(g);
    g = seek(g, P(0.5, 0.5));
    if (g.phase === 'reveal') g = nextRound(g);
  }
  check('the hider alternates every round', JSON.stringify(hiders) === JSON.stringify([0, 1, 0, 1]), hiders);
  check('all found rounds end the game', g.phase === 'end', g.phase);
}

// ---- scoring and the closing line ------------------------------------------------------
{
  let g = beginGame(initGame());
  g = confirmHide(hide(arm(g), P(0.5, 0.5)));
  g = passVeil(g);
  g = seek(g, P(0.9, 0.9));
  g = seek(g, P(0.51, 0.5));
  const s = score(g);
  check('a found round scores its taps', s.taps === 2 && s.found === 1 && s.played === 1, s);
  check('the closing line carries its counts', /\d/.test(closingLine(g)), closingLine(g));
  check('a run that found one says so with counts', /found 1 of 4|found all/i.test(closingLine(g)), closingLine(g));
}
{
  let g = passVeil(confirmHide(hide(arm(beginGame(initGame())), P(0.5, 0.5))));
  for (let i = 0; i < MAX_TAPS; i++) g = seek(g, P(0.05, 0.05));
  const s = score(g);
  check('a missed round costs the tap budget', s.taps === MAX_TAPS && s.found === 0, s);
  check('a failed run is a sentence, not a verdict', /None of the|beat you/i.test(closingLine(g)) && !/fail|wrong/i.test(closingLine(g)), closingLine(g));
}
check('an unplayed game has a line too', closingLine(initGame()).length > 5);

// ---- the run: one shared pocket, a goal, and feedback that teaches ---------------------
{
  check('the run starts with a shared tap pocket', initGame().tapsLeft === TAP_POOL, initGame().tapsLeft);
  let g = beginGame(initGame());
  // the hide is THREE steps now: pick the rung, place (or replace) the spot, then confirm — the hider keeps the
  // stage until the hand-over, so a mis-tap is still correctable
  g = confirmHide(hide(arm(g), P(0.5, 0.5)));
  g = passVeil(g);
  const pool0 = g.tapsLeft;
  g = seek(g, P(0.2, 0.2));
  check('a guess spends from the pocket', g.tapsLeft === pool0 - 1, g.tapsLeft);
  check('the first guess reads as "first", not closer/farther', g.lastDelta === 'first', g.lastDelta);

  const before = g.rounds[0].guesses[0].distance;
  // move toward the hidden point
  g = seek(g, P(0.45, 0.45));
  check('a guess that closes the distance says so', g.lastDelta === 'closer' || g.lastDelta === 'found', { delta: g.lastDelta, before });
  if (g.phase === 'seek') {
    g = seek(g, P(0.1, 0.1));
    check('a guess that widens the distance says so', g.lastDelta === 'farther', g.lastDelta);
  }
}

// ---- winning needs every spot; losing is the empty pocket -------------------------------
{
  let g = beginGame(initGame());
  let found = 0;
  let guard = 0;
  // three rounds x four stages each = 12 steps, so the guard has to clear that
  while (g.phase !== 'end' && guard++ < 40) {
    if (g.phase === 'hide') g = confirmHide(hide(arm(g), P(0.5, 0.5)));
    else if (g.phase === 'veil') g = passVeil(g);
    else if (g.phase === 'seek') g = seek(g, P(0.5, 0.5));
    else if (g.phase === 'reveal') g = nextRound(g);
  }
  check('finding every spot wins the run', g.phase === 'end' && g.won === true, { phase: g.phase, won: g.won, found: g.rounds.filter((r) => r.foundIn).length });
}

{
  // burn the pocket on misses: the run must end as a loss, not continue
  let g = beginGame(initGame());
  let guard = 0;
  while (g.phase !== 'end' && guard++ < 40) {
    if (g.phase === 'hide') g = confirmHide(hide(arm(g, 'far'), P(0.05, 0.05)));
    else if (g.phase === 'veil') g = passVeil(g);
    else if (g.phase === 'seek') g = seek(g, P(0.9, 0.9));
    else if (g.phase === 'reveal') g = nextRound(g);
  }
  check('an empty pocket ends the run as a loss', g.phase === 'end' && g.won === false, { phase: g.phase, won: g.won, left: g.tapsLeft });
  check('and the pocket never goes negative', g.tapsLeft >= 0, g.tapsLeft);
}

// ---- determinism -----------------------------------------------------------------------
{
  const a = seek(passVeil(confirmHide(hide(arm(beginGame(initGame())), P(0.3, 0.3)))), P(0.4, 0.3));
  const b = seek(passVeil(confirmHide(hide(arm(beginGame(initGame())), P(0.3, 0.3)))), P(0.4, 0.3));
  check('the same taps produce the same state', JSON.stringify(a.rounds) === JSON.stringify(b.rounds));
}

// ---- the hider's decision: pick the risk BEFORE hiding, and get paid for it -----------------
// The critic's charge was "the hider is furniture". These assertions are the answer: the hider names the risk,
// the risk sets the target size, and the target size sets what surviving is worth.
{
  // (1) no rung, no hide
  const bare = beginGame(initGame());
  check('a hide with no rung picked is refused', hide(bare, P(0.5, 0.5)).rounds[0].hidden === null, bare.rounds[0]);
  check('and a fresh round starts with no rung', bare.rounds[0].difficulty === null, bare.rounds[0].difficulty);
  check('the pick is what unlocks the field', hide(arm(bare), P(0.5, 0.5)).rounds[0].hidden !== null);

  // (2) each rung is a distinct, ordered radius
  const radii = DIFFICULTIES.map((d) => radiusFor(d.id));
  check('each rung maps to a distinct radius', new Set(radii).size === DIFFICULTIES.length, radii);
  check('the rungs grow in the order close < wide < far', radii[0] < radii[1] && radii[1] < radii[2], radii);
  check('the tightest rung is the radius this game always had', radiusFor('close') === FOUND_RADIUS, radiusFor('close'));
  check('every radius is its step count times the field step', DIFFICULTIES.every((d) => Math.abs(radiusFor(d.id) - d.steps * STEP) < 1e-12), radii);

  // (3) the reward runs the other way, exactly
  const rewards = DIFFICULTIES.map((d) => rewardFor(d.id));
  check('the hider\'s reward scales inversely with the radius', rewards[0] > rewards[1] && rewards[1] > rewards[2], rewards);
  // priced by measured triangulation cost (4.65/4.05/3.70 mean taps), not inverse radius:
  // close:far stake ratio tracks the tap ratio instead of doubling it
  check('stakes track triangulation cost (4 / 3.5 / 3)', JSON.stringify(rewards) === JSON.stringify([4, 3.5, 3]), rewards);
  check('close pays ~1.33x far, not double', Math.abs(rewardFor('close') / rewardFor('far') - 4 / 3) < 1e-9, rewards);

  // (4) the radius is not decoration: the same tap misses one rung and lands on another
  const tapAt = (gid) => seek(passVeil(confirmHide(hide(arm(beginGame(initGame()), gid), P(0.5, 0.5)))), P(0.6, 0.5));
  const closeMiss = tapAt('close');
  const farHit = tapAt('far');
  check('a tap 0.10 away misses a close hide', closeMiss.phase === 'seek' && closeMiss.rounds[0].foundIn === null, closeMiss.phase);
  check('the same tap lands on a far hide', farHit.phase === 'reveal' && farHit.rounds[0].foundIn === 1, farHit.rounds[0]);

  // (5) an unfound hide still pays the hider
  const survived = (gid) => {
    let s = passVeil(confirmHide(hide(arm(beginGame(initGame()), gid), P(0.5, 0.5))));
    for (let i = 0; i < MAX_TAPS; i++) s = seek(s, P(0.05, 0.05));
    return s;
  };
  const closeSurvived = survived('close');
  const farSurvived = survived('far');
  const cPayout = roundPayout(closeSurvived);
  check('an unfound hide still pays the hider', cPayout?.to === 'hider' && cPayout.status === 'survived', cPayout);
  check('the hider\'s payment is the rung\'s reward', cPayout?.reward === rewardFor('close'), cPayout);
  check('the seeker gets nothing for a hide they never found', totalPayout(closeSurvived).seeker === 0, totalPayout(closeSurvived));
  check('a survived close hide is worth more than a survived far one', totalPayout(closeSurvived).hider > totalPayout(farSurvived).hider, { close: totalPayout(closeSurvived), far: totalPayout(farSurvived) });

  // (6) a found hide pays the seeker, and the seeker pays at the rung's rate
  let cracked = passVeil(confirmHide(hide(arm(beginGame(initGame()), 'wide'), P(0.5, 0.5))));
  cracked = seek(cracked, P(0.5, 0.5));
  const kPayout = roundPayout(cracked);
  check('a found hide pays the seeker', kPayout?.to === 'seeker' && kPayout.status === 'found', kPayout);
  check('finding a tight hide pays better than finding a loose one', rewardFor('close') > rewardFor('far'), [rewardFor('close'), rewardFor('far')]);
  check('a found round pays the hider nothing', totalPayout(cracked).hider === 0 && totalPayout(cracked).seeker === rewardFor('wide'), totalPayout(cracked));
  check('a round still being played pays nobody yet', roundPayout(passVeil(confirmHide(hide(arm(beginGame(initGame())), P(0.5, 0.5))))) === null);

  // (7) the rung locks when the spot exists
  const locked = hide(arm(beginGame(initGame()), 'close'), P(0.5, 0.5));
  check('the rung cannot be changed after hiding', chooseDifficulty(locked, 'far').rounds[0].difficulty === 'close', locked.rounds[0].difficulty);
  const moved = hide(locked, P(0.2, 0.2));
  check('moving the spot keeps the rung', moved.rounds[0].difficulty === 'close' && moved.rounds[0].hidden.x === 0.2, moved.rounds[0]);
  check('the rung cannot be picked once the phone changes hands', chooseDifficulty(passVeil(confirmHide(locked)), 'far').rounds[0].difficulty === 'close');
  check('and every new round asks again', nextRound(seek(passVeil(confirmHide(locked)), P(0.5, 0.5))).rounds[1].difficulty === null);
}

// ---- the payout line: the hider's stake, pinned so the surface copy cannot drift ---------------------------
{
  const burnAll = (gid) => {
    let s = passVeil(confirmHide(hide(arm(beginGame(initGame()), gid), P(0.5, 0.5))));
    for (let i = 0; i < MAX_TAPS; i++) s = seek(s, P(0.05, 0.05));
    return s;
  };
  const sLine = payoutLine(burnAll('close'));
  check('the payout line names the rung, the reward, and who banked it', /close/.test(sLine) && /4/.test(sLine) && /hider/.test(sLine), sLine);

  let found = passVeil(confirmHide(hide(arm(beginGame(initGame()), 'wide'), P(0.5, 0.5))));
  found = seek(found, P(0.5, 0.5));
  const fLine = payoutLine(found);
  check('a found round puts the money on the seeker', /wide/.test(fLine) && /3\.5/.test(fLine) && /seeker/.test(fLine), fLine);
  check('a round still in play has no payout line', payoutLine(passVeil(confirmHide(hide(arm(beginGame(initGame()), 'close'), P(0.5, 0.5))))) === null);

  // the running totals sum across finished rounds: a survived close hide (hider +6) then a found wide hide (seeker +4)
  let sums = burnAll('close');
  sums = nextRound(sums);
  sums = passVeil(confirmHide(hide(arm(sums, 'wide'), P(0.5, 0.5))));
  sums = seek(sums, P(0.5, 0.5));
  const t = totalPayout(sums);
  check('totals sum across rounds: survived close pays 4 to the hider, found wide pays 3.5 to the seeker', t.hider === 4 && t.seeker === 3.5, t);
  check("the second round's payout line points at the seeker", payoutLine(sums, 1) === 'wide rung · 3.5 to the seeker — the spot was found', payoutLine(sums, 1));
}

{
  check('rounds are even so each player hides equally', ROUNDS % 2 === 0, ROUNDS);
  // round 1 (a hides, survived close +4 to a), round 2 (b hides, found wide +3.5 to seeker a)
  let s = passVeil(confirmHide(hide(arm(beginGame(initGame()), 'close'), P(0.5, 0.5))));
  for (let i = 0; i < MAX_TAPS; i++) s = seek(s, P(0.05, 0.05));
  s = nextRound(s);
  s = passVeil(confirmHide(hide(arm(s, 'wide'), P(0.5, 0.5))));
  s = seek(s, P(0.5, 0.5));
  const pp = personPayout(s);
  check('person payout banks to people, not roles', pp.a === 7.5 && pp.b === 0, pp);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
