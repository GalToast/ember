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
  rankPoints,
  PROMPTS,
  PROMPTS_BY_ID,
  DEAL_SIZE,
  ROUNDS,
  NEGOTIATE_MS,
  EACH_GOAL,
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
  g = settle(g, d[2], 0);
  check('one seat alone cannot settle', g.phase === 'negotiate' && g.rounds[0].proposal?.id === d[2], g.rounds[0].proposal);
  g = settle(g, d[2], 0);
  check('the proposer cannot confirm their own proposal', g.phase === 'negotiate');
  g = settle(g, d[2], 1);
  check('settling picks the agreed prompt', g.rounds[0].pick === d[2] && g.rounds[0].outcome === 'agreed');
  check('and it is tallied as agreed', tally(g).agreed === 1);
  check('a prompt outside the deal cannot be settled on', settle({ ...g, phase: 'negotiate' }, 'p99', 0).rounds[0].pick === d[2]);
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
  check('the clock starts at the reveal, no start button', g.rounds[0].talking === true && tick(g, 1000).rounds[0].msLeft === NEGOTIATE_MS - 1000);
  g = openNegotiation(g);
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

// ---- the values: your ranking IS your value list ---------------------------------------
{
  check('first is worth 3, second 2, third 1', rankPoints(['x','y','z'],'x')===3 && rankPoints(['x','y','z'],'y')===2 && rankPoints(['x','y','z'],'z')===1);
  check('unranked is worth nothing', rankPoints(null,'x')===0 && rankPoints(['x'],'z')===0);
  check('no dealt value table exists to disclose', !('values' in beginTrade(initTrade(), 11).rounds[0]));
}

// ---- settling scores each side by ITS OWN ranking --------------------------------------
{
  let g = beginTrade(initTrade(), 13);
  const d = g.rounds[0].deal;
  g = rank(g, d[0], 0); g = commitRank(g); g = passVeil(g);
  g = rank(g, d[1], 0); g = commitRank(g); g = openNegotiation(g);
  const picked = d[2];
  g = settle(g, picked, 0); g = settle(g, picked, 1);
  check('each side scores where IT ranked the shared prompt',
    g.rounds[0].scored.a === rankPoints(g.rounds[0].a, picked) && g.rounds[0].scored.b === rankPoints(g.rounds[0].b, picked), g.rounds[0].scored);
  check('the tally adds both columns', tally(g).tookA === g.rounds[0].scored.a && tally(g).tookB === g.rounds[0].scored.b, tally(g));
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
  g = openNegotiation(g);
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
  g = rank(g, d[2], 1); // same top, genuinely different underneath
  g = commitRank(g);
  g = openNegotiation(g);
  // same top = at most one swap apart = echo-priced (see anti-convention below)
  check('a shared top pick is echo-priced 2 and 2', g.rounds[0].scored?.a === 2 && g.rounds[0].scored?.b === 2, g.rounds[0].scored);
}

// ---- determinism ------------------------------------------------------------------------------
{
  const a = beginTrade(initTrade(), 21);
  const b = beginTrade(initTrade(), 21);
  check('the same seed opens the same deal', JSON.stringify(a.rounds[0].deal) === JSON.stringify(b.rounds[0].deal));
}

// ---- the run: goal, acts, win/lose (2026-12-17 restructure) ------------------------------------
{
  check('each player has a bar to clear', EACH_GOAL === 7 && initTrade().goal === EACH_GOAL);
  check('three acts announced with shrinking clocks', ACTS.map((a) => a.label).join(' < ') === 'Warm-up < Pressure < Edge' && clockForRound(0) > clockForRound(1) && clockForRound(1) > clockForRound(2), ACTS);
  check('the clock for a round is the act clock', clockForRound(0) === CLOCK_BY_ROUND[0] && clockForRound(2) === CLOCK_BY_ROUND[2]);
  check('begin resets the run outcome', beginTrade(initTrade(), 5).won === null && beginTrade(initTrade(), 5).decidedBy === null);

  // play a whole run through the real reducer: settle on the richest prompt each round
  let g = beginTrade(initTrade(), 31);
  for (let r = 0; r < ROUNDS; r++) {
    const round = g.rounds[g.roundIndex];
    const d = round.deal;
    const richest = d[0];
    check(`round ${r + 1} draws from the run seed`, round.deal.join() === deal(31, r).join(), { got: round.deal, want: deal(31, r) });
    check(`round ${r + 1} starts on its act's clock`, round.msLeft === CLOCK_BY_ROUND[r], { msLeft: round.msLeft, want: CLOCK_BY_ROUND[r] });
    g = rank(g, d[1], 0);
    g = commitRank(g);
    g = passVeil(g);
    g = rank(g, d[2], 0);
    g = commitRank(g);
    g = openNegotiation(g);
    if (g.phase === 'negotiate') { const pick = g.rounds[g.roundIndex].deal.slice().sort((x,y)=>Math.min(rankPoints(g.rounds[g.roundIndex].a,y),rankPoints(g.rounds[g.roundIndex].b,y))-Math.min(rankPoints(g.rounds[g.roundIndex].a,x),rankPoints(g.rounds[g.roundIndex].b,x)))[0]; g = settle(g, pick, 0); g = settle(g, pick, 1); }
    g = playRound(g);
  }
  const tp = tally(g);
  const total = tp.tookA + tp.tookB;
  check('three rounds end the run', g.phase === 'end', g.phase);
  check('the run banks what both sides took', total > 0 && total === tp.tookA + tp.tookB, { total, tp });
  const bothOver = tp.tookA >= EACH_GOAL && tp.tookB >= EACH_GOAL;
  check('the run is won only when BOTH clear the bar', g.won === bothOver, { won: g.won, tp });
  check('outcomeOf names the result', outcomeOf(g) === (bothOver ? 'won' : 'lost'), outcomeOf(g));
  check('goalLine names both totals and the bar', goalLine(g).includes(String(tp.tookA)) && goalLine(g).includes(String(tp.tookB)) && (bothOver ? /did it/.test(goalLine(g)) : /short/.test(goalLine(g))), goalLine(g));
  check('goalProgress tracks each side', goalProgress(g).a === tp.tookA && goalProgress(g).b === tp.tookB && goalProgress(g).hit === bothOver);
  const combos = g.rounds.map((r) => Math.min(r.scored?.a ?? 0, r.scored?.b ?? 0));
  const expectedDecider = combos.indexOf(Math.max(...combos));
  check('the deciding round lifted the weaker side most', decidingRoundIndex(g) === expectedDecider, { got: decidingRoundIndex(g), expectedDecider, combos });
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
    g = openNegotiation(g);
    g = tick(g, NEGOTIATE_MS + 50);
    g = playRound(g);
  }
  check('three expired rounds lose the run', g.phase === 'end' && g.won === false, { phase: g.phase, won: g.won });
  check('a lost run says how short it fell without shaming the couple', /short, not this time/.test(goalLine(g)) && !/fail|bad|wrong/i.test(goalLine(g)), goalLine(g));
}

// ---- honest scoring, simulated: random and sacrifice lose, compromise wins -------------
{
  let s = 12345; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const perms = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
  const winRate = (pickFn) => { let w = 0; const N = 4000;
    for (let i = 0; i < N; i++) { let ta = 0, tb = 0;
      for (let r = 0; r < ROUNDS; r++) { const a = perms[Math.floor(rnd()*6)], b = perms[Math.floor(rnd()*6)];
        const p = pickFn(a, b); ta += 3 - a.indexOf(p); tb += 3 - b.indexOf(p); }
      if (ta >= EACH_GOAL && tb >= EACH_GOAL) w++; }
    return w / N; };
  const random = winRate(() => Math.floor(rnd() * 3));
  const sacrifice = winRate((a) => a[0]);
  const compromise = winRate((a, b) => [0,1,2].sort((x,y) => Math.min(3-a.indexOf(y),3-b.indexOf(y)) - Math.min(3-a.indexOf(x),3-b.indexOf(x)))[0]);
  check('random picks rarely win', random < 0.25, random);
  check('always taking one partner\'s top pick usually loses', sacrifice < 0.5, sacrifice);
  check('honest compromise usually wins', compromise > 0.75, compromise);
}


// ---- anti-convention: ranking nothing (deal order both sides) cannot win -----------------
{
  let g = beginTrade(initTrade(), 7);
  for (let r = 0; r < ROUNDS; r++) {
    g = commitRank(g); g = passVeil(g); g = commitRank(g); g = openNegotiation(g); g = playRound(g);
  }
  const p = goalProgress(g);
  check('deal-order rankings bank 6 each, under the goal', p.a === 6 && p.b === 6 && !p.hit, p);
}

// ---- anti-convention: manufactured disagreement (deal order vs swap 2nd/3rd) cannot win --
// One side ranks deal order, the other swaps 2nd/3rd: same top, auto-settles
// with zero negotiation. That used to bank 3+3 x3 = 9/9; near-identical
// rankings (one adjacent swap apart) are echo-priced like identical ones.
{
  let g = beginTrade(initTrade(), 7);
  for (let r = 0; r < ROUNDS; r++) {
    const d = g.rounds[g.roundIndex].deal;
    g = commitRank(g); // A: deal order, untouched
    g = passVeil(g);
    g = rank(g, d[0], 0);
    g = rank(g, d[2], 1); // B: [d0, d2, d1] — manufactured disagreement
    g = commitRank(g);
    g = openNegotiation(g);
    check(`manufactured round ${r + 1} auto-settles echo-priced`, g.rounds[g.roundIndex].scored?.a === 2 && g.rounds[g.roundIndex].scored?.b === 2, g.rounds[g.roundIndex].scored);
    g = playRound(g);
  }
  const p = goalProgress(g);
  check('manufactured disagreement banks 6 each, under the goal', p.a === 6 && p.b === 6 && !p.hit && g.won === false, p);
}

// ---- honest differing tops + compromise still clears the goal -----------------------------
{
  let g = beginTrade(initTrade(), 7);
  const picks = [1, 0, 1]; // settle B's top, then A's top, then B's top: 2+3 / 3+2 / 2+3
  for (let r = 0; r < ROUNDS; r++) {
    const d = g.rounds[g.roundIndex].deal;
    g = commitRank(g); // A: [d0, d1, d2]
    g = passVeil(g);
    g = rank(g, d[1], 0);
    g = rank(g, d[2], 1); // B: [d1, d2, d0] — genuinely different order (distance 2)
    g = commitRank(g);
    g = openNegotiation(g);
    check(`honest round ${r + 1} needs negotiation`, g.phase === 'negotiate', g.phase);
    g = settle(g, d[picks[r]], 0);
    g = settle(g, d[picks[r]], 1);
    g = playRound(g);
  }
  const p = goalProgress(g);
  check('honest compromise banks 7 each and wins', p.a === 7 && p.b === 7 && p.hit && g.won === true, p);
}

// ---- regression: clock starts at reveal; shared top settles unseen (#37) ----
{
  let g = beginTrade(initTrade(), 21);
  const d = g.rounds[0].deal;
  g = rank(g, d[0], 0); g = commitRank(g); g = passVeil(g);
  g = rank(g, d[1], 0); g = commitRank(g);
  check('negotiation opens already talking (clock running)', g.phase === 'negotiate' && g.rounds[0].talking === true);
  check('untimed negotiation is impossible: ticking expires it', tick(g, NEGOTIATE_MS + 1).phase === 'play');
  let h = beginTrade(initTrade(), 21);
  const hd = h.rounds[0].deal;
  h = rank(h, hd[0], 0); h = commitRank(h); h = passVeil(h);
  h = rank(h, hd[0], 0); h = commitRank(h);
  check('a shared top settles free at the second lock, orders never shown', h.phase === 'play' && h.rounds[0].outcome === 'free', h.phase);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
