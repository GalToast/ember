/**
 * Signal — the rules, asserted. Exact = 3, one step = 2, else 0, and no round can beat 9.
 */
import {
  initSignal,
  beginSignal,
  setDial,
  commit,
  passVeil,
  nextRound,
  scoreRound,
  worstDial,
  total,
  agreement,
  closingLine,
  worstLine,
  neutralReadings,
  DIALS,
  DIAL_ORDER,
  ROUNDS,
  ROUND_MAX,
  GAME_MAX,
} from '../src/lib/minigames/signal.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

const R = (heat, pace, closeness) => ({ heat, pace, closeness });

// ---- scoring ---------------------------------------------------------------------------
check('identical readings score 9 for the round', total({ rounds: [{ score: scoreRound(R(5, 3, 3), R(5, 3, 3)) }] }) === 9);
{
  const s = scoreRound(R(5, 3, 3), R(5, 3, 3));
  check('every dial is a 3 when exact', DIAL_ORDER.every((d) => s[d] === 3), s);
}
{
  const s = scoreRound(R(5, 3, 3), R(6, 4, 4));
  check('one step off on every dial scores 6', DIAL_ORDER.every((d) => s[d] === 2), s);
}
{
  const s = scoreRound(R(5, 3, 3), R(7, 3, 3));
  check('two steps off on one dial scores nothing for it', s.heat === 0 && s.pace === 3 && s.closeness === 3, s);
}
{
  const s = scoreRound(R(1, 1, 1), R(10, 5, 5));
  check('the widest possible gap scores 0', DIAL_ORDER.every((d) => s[d] === 0), s);
}
{
  const s = scoreRound(R(1, 1, 1), R(10, 1, 1));
  check('heat is scored on its own 1..10 scale, not the 1..5 one', s.heat === 0 && s.pace === 3, s);
}

// ---- the worst dial ----------------------------------------------------------------------
check('the worst dial is the biggest gap', worstDial(R(5, 3, 3), R(5, 2, 4)) === 'pace', worstDial(R(5, 3, 3), R(5, 2, 4)));
check('a tie resolves to the first dial in order', DIAL_ORDER.indexOf(worstDial(R(5, 3, 3), R(6, 2, 3))) === 0);

// ---- the machine --------------------------------------------------------------------------
{
  let s = initSignal(0);
  check('a game starts on the intro', s.phase === 'intro');
  s = beginSignal(s, 4);
  check('begin opens round one with a prompt for player A', s.phase === 'a' && s.rounds.length === 1 && s.rounds[0].prompt.length > 10);
  check('the draft starts neutral', JSON.stringify(s.draft) === JSON.stringify(neutralReadings()));

  s = setDial(s, 'heat', 99);
  check('dials clamp to their own range', s.draft.heat === DIALS.heat.max, s.draft.heat);
  s = setDial(s, 'pace', -5);
  check('dials clamp at the bottom too', s.draft.pace === DIALS.pace.min, s.draft.pace);

  const aDraft = { ...s.draft };
  s = commit(s);
  check('committing A moves to the veil', s.phase === 'veil');
  check('A\'s readings are stored', JSON.stringify(s.rounds[0].a) === JSON.stringify(aDraft));
  check('A cannot keep dialling from the veil', setDial(s, 'heat', 9).draft.heat === s.draft.heat);
  check('the veil does not reveal A\'s readings to B yet', s.rounds[0].b === null);

  s = passVeil(s);
  check('passing the veil opens B\'s turn with a fresh draft', s.phase === 'b' && JSON.stringify(s.draft) === JSON.stringify(neutralReadings()));

  s = setDial(s, 'heat', aDraft.heat);
  s = commit(s);
  check('committing B reveals the round', s.phase === 'reveal');
  check('the round carries a score per dial', s.rounds[0].score !== null && Object.keys(s.rounds[0].score).length === 3);
  check('the reveal names a dial to talk about', typeof s.rounds[0].worst === 'string');
}

// ---- a round cannot beat 9, a game cannot beat 27 ------------------------------------------
{
  let s = beginSignal(initSignal(0), 1);
  const exact = { heat: 7, pace: 3, closeness: 4 };
  for (let r = 0; r < ROUNDS; r++) {
    s = setDial(s, 'heat', exact.heat);
    s = setDial(s, 'pace', exact.pace);
    s = setDial(s, 'closeness', exact.closeness);
    s = commit(s);
    s = passVeil(s);
    s = setDial(s, 'heat', exact.heat);
    s = setDial(s, 'pace', exact.pace);
    s = setDial(s, 'closeness', exact.closeness);
    s = commit(s);
    if (s.phase === 'reveal') s = nextRound(s, 1);
  }
  check('three perfect rounds reach the end', s.phase === 'end', s.phase);
  check('three perfect rounds score the maximum', total(s) === GAME_MAX, total(s));
  check('the maximum is 27', GAME_MAX === 27);
  check('a perfect game is described as a count, not a verdict', /Every reading matched/.test(closingLine(s)), closingLine(s));
}

// ---- silence is not a perfect match ---------------------------------------------------------
{
  let s = beginSignal(initSignal(0), 2);
  s = commit(s); // A commits neutral
  s = passVeil(s);
  s = commit(s); // B commits neutral too: they agree by accident, and the game says so honestly
  const agreed = total(s) === 9;
  check('two untouched drafts are still scored, not skipped', s.phase === 'reveal' && agreed, total(s));
  // A round that is never finished simply does not exist: nextRound is only legal from reveal.
  const stuck = { ...s, phase: 'b' };
  check('nextRound is refused outside the reveal', nextRound(stuck, 2).phase === 'b');
}

// ---- the lines -------------------------------------------------------------------------------
{
  const zero = closingLine({ ...initSignal(0), rounds: [{ score: { heat: 0, pace: 0, closeness: 0 } }] });
  check('a zero game carries its count, not an index', /matched 0 of 3 readings/.test(zero), zero);
  // THE RAIL (docs/BLUEPRINT.md §2 + §3): a closing line may report what they did and ask a question. It may
  // never report the 0-27 index, and it may never tell them what kind of couple they are.
  {
    const games = [
      { ...initSignal(0), rounds: [{ score: { heat: 3, pace: 3, closeness: 3 } }] },
      { ...initSignal(0), rounds: [{ score: { heat: 2, pace: 2, closeness: 2 } }] },
      { ...initSignal(0), rounds: [{ score: { heat: 0, pace: 0, closeness: 0 } }] },
      { ...initSignal(0), rounds: [{ score: { heat: 3, pace: 0, closeness: 2 } }, { score: { heat: 0, pace: 3, closeness: 0 } }] },
    ];
    const verdicts = /nothing to argue about|different evenings|worth finding out why|interesting part\.$/i;
    for (const g of games) {
      const line = closingLine(g);
      check(`no index in the closing line: ${JSON.stringify(line.slice(0, 34))}`, !/27|of 27/.test(line), line);
      check(`no verdict in the closing line: ${JSON.stringify(line.slice(0, 34))}`, !verdicts.test(line.replace(/The interesting part is what you both assumed it meant\./, '')), line);
    }
    const a = agreement(games[1]);
    check('agreement counts readings actually played', a.exact === 0 && a.near === 3 && a.played === 3, a);
    check('an unplayed round contributes nothing', agreement({ ...initSignal(0), rounds: [{ score: null }] }).played === 0);
  }
  const w = worstLine({
    ...initSignal(0),
    rounds: [{ prompt: 'x', a: R(5, 3, 3), b: R(9, 3, 3), score: { heat: 0, pace: 3, closeness: 3 }, worst: 'heat' }],
  });
  check('the worst line names the dial and both readings', /heat/.test(w) && /5 and 9/.test(w), w);
  check('a perfect round has no worst line to make', worstLine({
    ...initSignal(0),
    rounds: [{ prompt: 'x', a: R(5, 3, 3), b: R(5, 3, 3), score: { heat: 3, pace: 3, closeness: 3 }, worst: 'heat' }],
  }) === null);
}

// ---- determinism -------------------------------------------------------------------------------
{
  check('the same seed deals the same prompt', beginSignal(initSignal(0), 9).rounds[0].prompt === beginSignal(initSignal(0), 9).rounds[0].prompt);
  check('the same readings score the same', JSON.stringify(scoreRound(R(2, 2, 2), R(3, 5, 1))) === JSON.stringify(scoreRound(R(2, 2, 2), R(3, 5, 1))));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
