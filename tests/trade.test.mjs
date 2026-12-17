/**
 * Trade — the rules, asserted. The five scoring rules the spec names, plus the negotiation clock.
 */
import {
  initTrade,
  beginTrade,
  rank,
  completeDraft,
  commitRank,
  passVeil,
  sameTop,
  openNegotiation,
  tick,
  settle,
  playRound,
  fallbackPick,
  tally,
  closingLine,
  deal,
  dealValues,
  PROMPTS,
  PROMPTS_BY_ID,
  DEAL_SIZE,
  ROUNDS,
  NEGOTIATE_MS,
  GOAL_POINTS,
  ACTS,
  actForRound,
  clockForRound,
  CLOCK_BY_ROUND,
  goalProgress,
  decidingRoundIndex,
  goalLine,
  outcomeOf,
} from '../src/lib/minigames/trade.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

// ---- the pool and the deal -------------------------------------------------------------
{
  check('the pool holds 24 prompts', PROMPTS.length === 24, PROMPTS.length);
  check('every prompt id is unique', new Set(PROMPTS.map((p) => p.id)).size === 24);
  const d = deal(7, 0);
  check('a deal is three distinct prompts', d.length === DEAL_SIZE && new Set(d).size === DEAL_SIZE, d);
  check('a deal only contains real prompts', d.every((id) => !!PROMPTS_BY_ID[id]));
  check('the same seed and round deal the same prompts', JSON.stringify(deal(7, 0)) === JSON.stringify(deal(7, 0)));
  check('a different round deals something different', JSON.stringify(deal(7, 0)) !== JSON.stringify(deal(7, 1)));
}

// ---- ranking is a complete order, never a partial one ------------------------------------
{
  let g = beginTrade(initTrade(), 3);
  const d = g.rounds[0].deal;
  check('begin opens the first player ranking', g.phase === 'rank' && g.ranker === 0);
  g = rank(g, d[2], 0);
  check('ranking puts a prompt where you asked', g.draft[0] === d[2], g.draft);
  g = rank(g, d[0], 0);
  check('a later rank can displace the first', g.draft[0] === d[0] && g.draft[1] === d[2], g.draft);
  check('no duplicates creep in', new Set(g.draft).size === g.draft.length);
  const done = completeDraft(g);
  check('completing the draft yields every dealt prompt once', done.draft.length === DEAL_SIZE && d.every((id) => done.draft.includes(id)), done.draft);
  check('a prompt outside the deal is refused', rank(g, 'p99', 0).draft.length === g.draft.length);
  check('positions are clamped', rank(g, d[1], 99).draft[rank(g, d[1], 99).draft.length - 1] === d[1]);
}

// ---- the handover and the two private orders ----------------------------------------------
{
  let g = beginTrade(initTrade(), 5);
  const d = g.rounds[0].deal;
  g = commitRank(g);
  check('player one committing hands over', g.phase === 'veil', g.phase);
  check('player two has not ranked yet', g.rounds[0].b === null);
  g = passVeil(g);
  check('the veil opens player two with an empty draft', g.phase === 'rank' && g.ranker === 1 && g.draft.length === 0);
  check('player one cannot rank while it is player two\'s turn', g.rounds[0].a !== null);
  g = rank(g, d[1], 0);
  g = commitRank(g);
  check('player two committing opens the negotiation', g.phase === 'negotiate', g.phase);
  check('both orders are recorded in full', g.rounds[0].a.length === DEAL_SIZE && g.rounds[0].b.length === DEAL_SIZE);
}

// ---- rule 1: the same top pick is free -----------------------------------------------------
{
  let g = beginTrade(initTrade(), 9);
  const d = g.rounds[0].deal;
  g = rank(g, d[0], 0);
  g = commitRank(g);
  g = passVeil(g);
  g = rank(g, d[0], 0);
  g = commitRank(g);
  check('a shared top pick is detected', sameTop(g));
  g = openNegotiation(g);
  check('a shared top pick skips the clock and plays', g.phase === 'play' && g.rounds[0].pick === d[0]);
  check('and it is tallied as a free pick', tally(g).free === 1, tally(g));
}

// ---- rule 2: agreement inside the clock ----------------------------------------------------
{
  let g = beginTrade(initTrade(), 11);
  const d = g.rounds[0].deal;
  g = rank(g, d[0], 0);
  g = commitRank(g);
  g = passVeil(g);
  g = rank(g, d[1], 0);
  g = commitRank(g);
  check('different top picks do NOT skip the clock', !sameTop(g));
  g = openNegotiation(g);
  check('the clock is running', g.phase === 'negotiate');
  g = tick(g, 5000);
  check('the clock counts down', g.rounds[0].msLeft === NEGOTIATE_MS - 5000, g.rounds[0].msLeft);
  g = settle(g, d[2]);
  check('settling picks the agreed prompt', g.rounds[0].pick === d[2] && g.rounds[0].outcome === 'agreed');
  check('and it is tallied as agreed', tally(g).agreed === 1);
  check('a prompt outside the deal cannot be settled on', settle({ ...g, phase: 'negotiate' }, 'p99').rounds[0].pick === d[2]);
}

// ---- rule 3: expiry is an outcome, not a dead end -------------------------------------------
{
  let g = beginTrade(initTrade(), 13);
  const d = g.rounds[0].deal;
  g = rank(g, d[0], 0);
  g = commitRank(g);
  g = passVeil(g);
  g = rank(g, d[1], 0);
  g = commitRank(g);
  g = tick(g, NEGOTIATE_MS + 1000);
  check('the clock expiring ends the negotiation', g.phase === 'play');
  check('an expired round still has a prompt to play', typeof g.rounds[0].pick === 'string', g.rounds[0].pick);
  check('the fallback is one of the dealt prompts', d.includes(g.rounds[0].pick));
  check('and the fallback prefers a prompt both ranked', (() => {
    const both = d.filter((id) => g.rounds[0].a.includes(id) && g.rounds[0].b.includes(id));
    return both.includes(g.rounds[0].pick) || both.length === 0;
  })(), g.rounds[0].pick);
  check('expiry is tallied as expired', tally(g).expired === 1);
  check('the clock never goes negative', g.rounds[0].msLeft === 0);
}

// ---- the fallback rule itself ---------------------------------------------------------------
{
  const round = { deal: ['x', 'y', 'z'], a: ['z', 'x', 'y'], b: ['y', 'z', 'x'], pick: null, outcome: null, msLeft: 0 };
  check('the fallback is the prompt highest in both orders', fallbackPick(round) === 'z', fallbackPick(round));
  const round2 = { ...round, a: null, b: null };
  check('the fallback survives missing orders', round2.deal.includes(fallbackPick(round2)));
}

// ---- three rounds and the tally ---------------------------------------------------------------
{
  let g = beginTrade(initTrade(), 17);
  for (let r = 0; r < ROUNDS; r++) {
    const d = g.rounds[g.roundIndex].deal;
    g = rank(g, d[0], 0);
    g = commitRank(g);
    g = passVeil(g);
    g = rank(g, d[0], 0);
    g = commitRank(g);
    g = openNegotiation(g);
    if (g.phase === 'play') g = playRound(g);
  }
  check('three rounds end the game', g.phase === 'end', g.phase);
  check('every round is tallied', tally(g).played === ROUNDS, tally(g));
  check('three free picks say so', /all 3 times/.test(closingLine(g)), closingLine(g));
  check('the closing line carries counts, not an index', !/\bof\s+\d+\b/.test(closingLine(g).replace(/\d+ (free|agreed)/g, '')), closingLine(g));
}

// ---- the values: secret, per player, and the price of agreeing -------------------------
{
  const d = deal(11, 0);
  const v = dealValues(11, 0, d);
  check('every dealt prompt has a value for both players', d.every((id) => typeof v.a[id] === 'number' && typeof v.b[id] === 'number'), v);
  check('values sit in 1..5', d.every((id) => v.a[id] >= 1 && v.a[id] <= 5 && v.b[id] >= 1 && v.b[id] <= 5));
  check('the two tables are not identical (there is something to trade)', JSON.stringify(v.a) !== JSON.stringify(v.b), v);
  check('the same seed and round deal the same values', JSON.stringify(dealValues(11, 0, d)) === JSON.stringify(v));
  check('a different round deals different values', JSON.stringify(dealValues(11, 1, d)) !== JSON.stringify(v));
}

// ---- settling scores each side its OWN value -------------------------------------------
{
  let g = beginTrade(initTrade(), 13);
  const round = g.rounds[0];
  const d = round.deal;
  g = rank(g, d[0], 0);
  g = commitRank(g);
  g = passVeil(g);
  g = rank(g, d[1], 0);
  g = commitRank(g);
  const picked = d[2];
  g = settle(g, picked);
  check('the round records what each player took', g.rounds[0].scored !== null, g.rounds[0].scored);
  check('each side takes its OWN value for the shared prompt', g.rounds[0].scored.a === round.values.a[picked] && g.rounds[0].scored.b === round.values.b[picked], { scored: g.rounds[0].scored, values: round.values });
  check('the tally adds both columns', tally(g).tookA === round.values.a[picked] && tally(g).tookB === round.values.b[picked], tally(g));
}

// ---- an expired round still scores the fallback -------------------------------------------
{
  let g = beginTrade(initTrade(), 17);
  const d = g.rounds[0].deal;
  g = rank(g, d[0], 0);
  g = commitRank(g);
  g = passVeil(g);
  g = rank(g, d[1], 0);
  g = commitRank(g);
  const values = g.rounds[0].values;
  g = tick(g, NEGOTIATE_MS + 1);
  const pick = g.rounds[0].pick;
  check('an expired round plays a prompt but SCORES NOTHING', g.rounds[0].scored === null, { pick, scored: g.rounds[0].scored });
  check('and it is still a real outcome, not a dead end', typeof pick === 'string' && pick.length > 0);
  check('the tally records the expiry', tally(g).expired === 1, tally(g));
  check('and neither side banked a value', tally(g).tookA === 0 && tally(g).tookB === 0, tally(g));
}

// ---- a free pick still scores ------------------------------------------------------------
{
  let g = beginTrade(initTrade(), 19);
  const d = g.rounds[0].deal;
  g = rank(g, d[0], 0);
  g = commitRank(g);
  g = passVeil(g);
  g = rank(g, d[0], 0);
  g = commitRank(g);
  const values = g.rounds[0].values;
  g = openNegotiation(g);
  check('a shared top pick scores both sides', g.rounds[0].scored?.a === values.a[d[0]] && g.rounds[0].scored?.b === values.b[d[0]], g.rounds[0].scored);
}

// ---- determinism ------------------------------------------------------------------------------
{
  const a = beginTrade(initTrade(), 21);
  const b = beginTrade(initTrade(), 21);
  check('the same seed opens the same deal', JSON.stringify(a.rounds[0].deal) === JSON.stringify(b.rounds[0].deal));
}

// ---- the run: goal, acts, win/lose (2026-12-17 restructure) ------------------------------------
{
  check('the run has a goal to miss', GOAL_POINTS === 16 && initTrade().goal === GOAL_POINTS);
  check('three acts announced with shrinking clocks', ACTS.map((a) => a.label).join(' < ') === 'Warm-up < Pressure < Edge' && clockForRound(0) > clockForRound(1) && clockForRound(1) > clockForRound(2), ACTS);
  check('the clock for a round is the act clock', clockForRound(0) === CLOCK_BY_ROUND[0] && clockForRound(2) === CLOCK_BY_ROUND[2]);
  check('begin resets the run outcome', beginTrade(initTrade(), 5).won === null && beginTrade(initTrade(), 5).decidedBy === null);

  // play a whole run through the real reducer: settle on the richest prompt each round
  let g = beginTrade(initTrade(), 31);
  for (let r = 0; r < ROUNDS; r++) {
    const round = g.rounds[g.roundIndex];
    const d = round.deal;
    const richest = d.slice().sort((x, y) => (round.values.a[y] + round.values.b[y]) - (round.values.a[x] + round.values.b[x]))[0];
    check(`round ${r + 1} draws from the run seed`, round.deal.join() === deal(31, r).join(), { got: round.deal, want: deal(31, r) });
    check(`round ${r + 1} starts on its act's clock`, round.msLeft === CLOCK_BY_ROUND[r], { msLeft: round.msLeft, want: CLOCK_BY_ROUND[r] });
    g = rank(g, d[1], 0);
    g = commitRank(g);
    g = passVeil(g);
    g = rank(g, d[2], 0);
    g = commitRank(g);
    if (sameTop(g)) g = openNegotiation(g);
    else g = settle(g, richest);
    g = playRound(g);
  }
  const tp = tally(g);
  const total = tp.tookA + tp.tookB;
  check('three rounds end the run', g.phase === 'end', g.phase);
  check('the run banks what both sides took', total > 0 && total === tp.tookA + tp.tookB, { total, tp });
  check('the run is won or lost against the goal', g.won === (total >= GOAL_POINTS), { won: g.won, total, goal: GOAL_POINTS });
  check('outcomeOf names the result', outcomeOf(g) === (total >= GOAL_POINTS ? 'won' : 'lost'), outcomeOf(g));
  check('goalLine names the target and the result', goalLine(g).includes(`of ${GOAL_POINTS}`) && (total >= GOAL_POINTS ? /did it/.test(goalLine(g)) : /short/.test(goalLine(g))), goalLine(g));
  check('goalProgress tracks the banked total', goalProgress(g).total === total && goalProgress(g).hit === (total >= GOAL_POINTS));
  const combos = g.rounds.map((r) => (r.scored?.a ?? 0) + (r.scored?.b ?? 0));
  const expectedDecider = combos.indexOf(Math.max(...combos));
  check('the deciding round is the one that banked most', decidingRoundIndex(g) === expectedDecider, { got: decidingRoundIndex(g), expectedDecider, combos });
}

// ---- missable: expiry pays nothing, so three timeouts lose the run -----------------------------
{
  let g = beginTrade(initTrade(), 41);
  for (let r = 0; r < ROUNDS; r++) {
    const d = g.rounds[g.roundIndex].deal;
    g = rank(g, d[0], 0);
    g = commitRank(g);
    g = passVeil(g);
    g = rank(g, d[1], 0);
    g = commitRank(g);
    g = tick(g, NEGOTIATE_MS + 50);
    g = playRound(g);
  }
  check('three expired rounds lose the run', g.phase === 'end' && g.won === false, { phase: g.phase, won: g.won });
  check('a lost run says how short it fell without shaming the couple', /short, not this time/.test(goalLine(g)) && !/fail|bad|wrong/i.test(goalLine(g)), goalLine(g));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
