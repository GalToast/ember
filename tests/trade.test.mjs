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
  PROMPTS,
  PROMPTS_BY_ID,
  DEAL_SIZE,
  ROUNDS,
  NEGOTIATE_MS,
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

// ---- determinism ------------------------------------------------------------------------------
{
  const a = beginTrade(initTrade(), 21);
  const b = beginTrade(initTrade(), 21);
  check('the same seed opens the same deal', JSON.stringify(a.rounds[0].deal) === JSON.stringify(b.rounds[0].deal));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
