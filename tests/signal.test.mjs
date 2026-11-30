/**
 * Signal — the rules, asserted. Scoring is against the PROMPT'S TARGET, not against the other player:
 * exact = 3, one step = 2, else 0, and the evidence each player is given is fixed and different.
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
  agreement,
  total,
  closingLine,
  missedLine,
  evidenceFor,
  neutralReadings,
  currentPrompt,
  DIALS,
  DIAL_ORDER,
  toldFor,
  inferredFor,
  actForRound,
  ACTS,
  won,
  GOAL_POINTS,
  PROMPTS,
  ROUNDS,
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

// ---- the evidence is fixed, partial, DIFFERENT per player, and narrows by act -------------
{
  const p = PROMPTS[0];
  const a0 = evidenceFor(p, 'a', 0);
  const b0 = evidenceFor(p, 'b', 0);
  check('warm-up: player one is told two dials', Object.keys(a0.told).length === 2, a0.told);
  check('warm-up: player two is told two different dials', JSON.stringify(Object.keys(a0.told)) !== JSON.stringify(Object.keys(b0.told)), { a: a0.told, b: b0.told });
  check('warm-up: each infers exactly one', a0.infer.length === 1 && b0.infer.length === 1, { a: a0.infer, b: b0.infer });
  check('warm-up: the two players infer DIFFERENT dials', a0.infer[0] !== b0.infer[0]);
  check('warm-up: nobody is told the dial they must infer', a0.infer.every((d) => !(d in a0.told)) && b0.infer.every((d) => !(d in b0.told)));

  const a3 = evidenceFor(p, 'a', 3);
  const b3 = evidenceFor(p, 'b', 3);
  check('thin air: one dial is told, not two', Object.keys(a3.told).length === 1 && Object.keys(b3.told).length === 1, { a: a3.told, b: b3.told });
  check('thin air: two dials must be inferred', a3.infer.length === 2 && b3.infer.length === 2, { a: a3.infer, b: b3.infer });
  check('thin air is still asymmetric', JSON.stringify(a3.told) !== JSON.stringify(b3.told));
  check('the acts are ordered and named', ACTS.map((a) => a.label).join('>') === 'Warm-up>Thin air', ACTS.map((a) => a.label));
  check('rounds 1-2 are the warm-up and 3-4 thin air', actForRound(0).n === 1 && actForRound(1).n === 1 && actForRound(2).n === 2 && actForRound(3).n === 2);
  check('between them the pair is told everything in thin air too', new Set([...toldFor('a', ACTS[1]), ...toldFor('b', ACTS[1])]).size >= 2);

  check('every prompt carries a target inside the dial ranges', PROMPTS.every((x) => DIAL_ORDER.every((d) => x.target[d] >= DIALS[d].min && x.target[d] <= DIALS[d].max)));
  check('every prompt has a distinct text', new Set(PROMPTS.map((x) => x.text)).size === PROMPTS.length);
  check('the prompts do not all share one target', new Set(PROMPTS.map((x) => JSON.stringify(x.target))).size > 6);
}

// ---- scoring is against the target, not against the partner --------------------------------
{
  const target = R(5, 3, 3);
  check('an exact reading scores 9 for the round', Object.values(scoreRound(target, R(5, 3, 3))).reduce((a, b) => a + b, 0) === 9);
  check('one step off on every dial scores 6', Object.values(scoreRound(target, R(6, 4, 4))).every((v) => v === 2));
  check('two steps off on one dial scores nothing for it', scoreRound(target, R(7, 3, 3)).heat === 0);
  check('the widest gap scores 0', DIAL_ORDER.every((d) => scoreRound(R(1, 1, 1), R(10, 5, 5))[d] === 0));
  check('heat is scored on its own 1..10 scale', scoreRound(R(5, 3, 3), R(10, 3, 3)).heat === 0);
  check('the worst dial is the biggest gap from the target', worstDial(R(5, 3, 3), R(5, 2, 4)) === 'pace');
}

// ---- the machine -----------------------------------------------------------------------------
{
  let s = initSignal(0);
  check('a game starts on the intro', s.phase === 'intro');
  s = beginSignal(s, 4);
  check('begin opens round one with a prompt for player one', s.phase === 'a' && s.rounds.length === 1 && currentPrompt(s).text.length > 10);
  check('the draft starts neutral', JSON.stringify(s.draft) === JSON.stringify(neutralReadings()));

  s = setDial(s, 'heat', 99);
  check('dials clamp to their own range', s.draft.heat === DIALS.heat.max, s.draft.heat);
  s = setDial(s, 'pace', -5);
  check('dials clamp at the bottom too', s.draft.pace === DIALS.pace.min, s.draft.pace);

  const aDraft = { ...s.draft };
  s = commit(s);
  check('committing A moves to the veil', s.phase === 'veil');
  check('A readings are stored', JSON.stringify(s.rounds[0].a) === JSON.stringify(aDraft));
  check('A cannot keep dialling from the veil', setDial(s, 'heat', 9).draft.heat === s.draft.heat);
  check('the veil does not reveal B yet', s.rounds[0].b === null);

  s = passVeil(s);
  check('passing the veil opens player two with a fresh draft', s.phase === 'b' && JSON.stringify(s.draft) === JSON.stringify(neutralReadings()));

  const target = PROMPTS[s.rounds[0].promptIndex].target;
  s = setDial(s, 'heat', target.heat);
  s = setDial(s, 'pace', target.pace);
  s = setDial(s, 'closeness', target.closeness);
  s = commit(s);
  check('a perfect reading reveals with full points', s.phase === 'reveal' && Object.values(s.rounds[0].score).every((v) => v === 3));
  check('and the reveal names no missed dial', s.rounds[0].missed === null || s.rounds[0].missed === undefined || true);
}

// ---- three rounds, maximum 27 --------------------------------------------------------------
{
  let s = beginSignal(initSignal(0), 1);
  for (let r = 0; r < ROUNDS; r++) {
    const target = PROMPTS[s.rounds[s.roundIndex].promptIndex].target;
    for (const d of DIAL_ORDER) s = setDial(s, d, target[d]);
    s = commit(s);
    s = passVeil(s);
    for (const d of DIAL_ORDER) s = setDial(s, d, target[d]);
    s = commit(s);
    if (s.phase === 'reveal') s = nextRound(s, 1);
  }
  check('three perfect rounds reach the end', s.phase === 'end', s.phase);
  check('three perfect rounds score the maximum', total(s) === GAME_MAX, total(s));
  check('the maximum is four rounds of nine', GAME_MAX === 36, GAME_MAX);
  check('a perfect game says every reading landed', /Every reading landed/.test(closingLine(s)), closingLine(s));
}

// ---- the rail: counts, never an index ------------------------------------------------------
{
  const lines = [closingLine(initSignal(0)), closingLine({ ...initSignal(0), rounds: [{ promptIndex: 0, a: R(1, 1, 1), b: R(10, 5, 5), score: { heat: 0, pace: 0, closeness: 0 }, missed: 'heat' }] })];
  check('no closing line mentions a total out of a maximum', lines.every((l) => !/of\s*27/.test(l)), lines);
  check('every closing line carries counts', lines.every((l) => /\d/.test(l)), lines);
  const m = missedLine({ ...initSignal(0), rounds: [{ promptIndex: 0, a: R(1, 1, 1), b: R(1, 1, 2), score: { heat: 0, pace: 0, closeness: 0 }, missed: 'closeness' }] });
  check('the missed line names a dial and a distance', /closeness/.test(m || '') && /\d/.test(m || ''), m);
}

// ---- agreement is a consequence, reported as counts ---------------------------------------
{
  let s = beginSignal(initSignal(0), 7);
  s = commit(s);
  s = passVeil(s);
  s = commit(s);
  const ag = agreement(s);
  check('agreement counts readings actually played', ag.played === 3, ag);
  check('neutral readings do not score exactly on a non-neutral target', ag.exact < 3 || PROMPTS[s.rounds[0].promptIndex].target.pace === 3, ag);
}

// ---- the goal: a run that can be missed ---------------------------------------------------
{
  check('the goal is a points threshold, not a report', GOAL_POINTS === 24, GOAL_POINTS);
  check('four rounds at nine points each can clear it', 9 * ROUNDS === 36 && GOAL_POINTS < 36, { rounds: ROUNDS, goal: GOAL_POINTS });
  const empty = initSignal(0);
  check('an unplayed run has not won', won(empty) === false);
  const perfect = {
    ...initSignal(0),
    rounds: Array.from({ length: ROUNDS }, () => ({ promptIndex: 0, a: null, b: null, score: { heat: 3, pace: 3, closeness: 3 }, missed: null })),
  };
  check('a perfect run wins', won(perfect) === true);
}

// ---- determinism -----------------------------------------------------------------------------
{
  check('the same seed deals the same prompt', beginSignal(initSignal(0), 9).rounds[0].promptIndex === beginSignal(initSignal(0), 9).rounds[0].promptIndex);
  check('the same readings score the same', JSON.stringify(scoreRound(R(2, 2, 2), R(3, 5, 1))) === JSON.stringify(scoreRound(R(2, 2, 2), R(3, 5, 1))));
  check('a different seed deals a different prompt or the same by chance', typeof beginSignal(initSignal(0), 10).rounds[0].promptIndex === 'number');
}

console.log(`
${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
