/**
 * Cascade — the rules, asserted. This is now a RUN: a goal you can miss, three announced acts, a beat that shows
 * both choices, and a win or a loss at the end.
 */
import {
  initRun,
  begin,
  tap,
  advance,
  endBeat,
  tickBeat,
  windowMs,
  actFor,
  ACTS,
  GOAL_CHAIN,
  BEAT_MS,
  promoteAnchors,
  mergeRecord,
  MAX_EVENTS,
  START_THREAD,
  EVENTS,
} from '../src/lib/minigames/cascade.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

/** Resolve the current event by feeding both taps, then a full window of time. Lands in the beat. */
const resolve = (s, a, b, seed = 7) => {
  let next = s;
  if (a !== null) next = tap(next, 'a', a);
  if (b !== null) next = tap(next, 'b', b);
  return advance(next, windowMs(next.chain) + 10, seed);
};
/** Resolve, then close the beat: the full beat of one event. */
const step = (s, a, b, seed = 7) => endBeat(resolve(s, a, b, seed), seed);

// ---- the acts: announced pressure ------------------------------------------------------
{
  check('there are three acts', ACTS.length === 3);
  check('the acts are ordered and named', ACTS.map((a) => a.label).join('>') === 'Warm-up>Pressure>Edge', ACTS.map((a) => a.label));
  check('the window SHRINKS between acts', ACTS[0].window > ACTS[1].window && ACTS[1].window > ACTS[2].window, ACTS.map((a) => a.window));
  check('a young chain is in the warm-up', actFor(0).n === 1 && actFor(2).n === 1);
  check('a middling chain is under pressure', actFor(3).n === 2 && actFor(5).n === 2);
  check('a long chain is at the edge', actFor(6).n === 3 && actFor(20).n === 3);
  check('windowMs follows the act, not a smooth curve', windowMs(0) === ACTS[0].window && windowMs(4) === ACTS[1].window && windowMs(9) === ACTS[2].window);
}

// ---- the goal: a chain of 10 wins (fix300 #21) -------------------------------------------
{
  check('the goal is a chain of ten', GOAL_CHAIN === 10);
  // build a chain by matching reads whose stakes follow the events
  let s = begin(initRun(), 3);
  const boldLeft = EVENTS.find((e) => e.stakes[0] === 'bold');
  const boldRight = EVENTS.find((e) => e.stakes[1] === 'bold');
  const safeLeft = EVENTS.find((e) => e.stakes[0] === 'safe');
  const safeRight = EVENTS.find((e) => e.stakes[1] === 'safe');
  // honest reads follow the events — varied sides AND stakes, not a
  // metronome (always-bold is a priced convention now; fix300 #21)
  for (const [event, side] of [[boldLeft, 0], [boldLeft, 0], [safeRight, 1], [safeLeft, 0], [boldRight, 1], [boldRight, 1]]) {
    if (s.chain >= GOAL_CHAIN) break;
    s = step({ ...s, current: event }, side, side, 3);
  }
  check('matching varied reads reaches the goal', s.chain >= GOAL_CHAIN, s.chain);
  check('and the run is won, not merely tallying', s.won === true, { won: s.won, chain: s.chain });
}

// ---- the beat: both choices visible, then the next event ---------------------------------
{
  let s = begin(initRun(), 5);
  const first = s.current;
  const resolved = resolve(s, 0, 0);
  check('a resolution lands in the BEAT, not the next event', resolved.phase === 'beat', resolved.phase);
  check('the beat holds both choices', resolved.lastBeat?.a === 0 && resolved.lastBeat?.b === 0, resolved.lastBeat);
  check('the beat knows whether they matched', resolved.lastBeat?.matched === true);
  check('the beat keeps the event it belongs to', resolved.lastBeat?.event.id === first.id);
  check('the beat has a clock', resolved.beatMs === BEAT_MS, resolved.beatMs);

  const t1 = tickBeat(resolved, 100);
  check('the beat clock counts down', t1.state.beatMs === BEAT_MS - 100 && !t1.beatOver);
  const t2 = tickBeat(resolved, BEAT_MS);
  check('the beat ends exactly at its budget', t2.beatOver === true && t2.state.beatMs === 0);

  const closed = endBeat(resolved, 5);
  check('closing the beat deals the next event', closed.phase === 'run' && closed.current !== null && closed.current.id !== first.id);
  check('and clears the taps before the next event', closed.taps.a === null && closed.taps.b === null);
}

// ---- the core rule: agreement pays by STAKE ----------------------------------------------
{
  const safeEvent = EVENTS.find((e) => e.stakes[0] === 'safe');
  const boldEvent = EVENTS.find((e) => e.stakes[0] === 'bold');
  check('the deck has both kinds of stake', !!safeEvent && !!boldEvent);

  let s = step({ ...begin(initRun(), 3), current: safeEvent }, 0, 0);
  check('a SAFE match grows the chain by one', s.chain === 1, s.chain);
  check('a safe match restores no thread', s.thread === START_THREAD, s.thread);

  let b = step({ ...begin(initRun(), 3), current: boldEvent, thread: 1 }, 0, 0);
  check('a BOLD match grows the chain by two', b.chain === 2, b.chain);
  check('a bold match buys a thread back', b.thread === 2, b.thread);
  check('the thread never exceeds its ceiling', step({ ...begin(initRun(), 3), current: boldEvent, thread: START_THREAD }, 0, 0).thread === START_THREAD);
}

// ---- divergence: chain dies, thread pays, fragment recorded -----------------------------
{
  let s = begin(initRun(), 5);
  const safeEvent = EVENTS.find((e) => e.stakes[0] === 'safe');
  const cat = safeEvent.category;
  s = step({ ...s, current: safeEvent }, 0, 1);
  check('a split resets the chain', s.chain === 0, s.chain);
  check('a split costs two threads', s.thread === START_THREAD - 2, s.thread);
  check('the split is recorded under its category', s.split[cat] === 1, s.split);
  check('the divergence key is category:choice', s.divergences[0].startsWith(`${cat}:`), s.divergences);
}

// ---- silence is a miss too ---------------------------------------------------------------
{
  let s = step(begin(initRun(), 9), null, null);
  check('nobody answering costs two threads (silence is not the discount)', s.thread === START_THREAD - 2, s.thread);
  check('silence records no divergence fragment', s.divergences.length === 0, s.divergences);
}

// ---- losing: the threads run out ---------------------------------------------------------
{
  let s = begin(initRun(), 11);
  s = step(s, 0, 1);
  s = step(s, 1, 0);
  check('two splits leave no thread and end the run', s.thread <= 0 && s.phase === 'result', { thread: s.thread, phase: s.phase });
  check('the run is lost', s.won === false, s.won);
  check('no event is left on the table', s.current === null, s.current);
}

// ---- boundary thread cost for bold split -------------------------------------------------------
{
  let s = begin(initRun(), 13);
  s.thread = 1;
  const safeEvent = EVENTS.find((e) => e.stakes[0] === 'safe');
  s = step({ ...s, current: safeEvent }, 0, 1);
  check('bold split from 1 thread ends run', s.thread <= 0 && s.phase === 'result', { thread: s.thread, phase: s.phase });

  s = begin(initRun(), 14);
  s.thread = 2;
  s = step({ ...s, current: safeEvent }, 0, 1);
  check('bold split from 2 threads ends run', s.thread <= 0 && s.phase === 'result', { thread: s.thread, phase: s.phase });
}

// ---- one tap per player per event ---------------------------------------------------------
{
  let s = begin(initRun(), 13);
  s = tap(s, 'a', 0);
  s = tap(s, 'a', 1);
  check('a second tap from the same player is ignored', s.taps.a === 0, s.taps);
}

// ---- a tap after the window closed belongs to nobody -------------------------------------
{
  let s = begin(initRun(), 41);
  const atEdge = { ...s, eventAge: windowMs(s.chain) };
  check('a tap at the window edge is refused', tap(atEdge, 'a', 0).taps.a === null);
  const justInside = { ...s, eventAge: windowMs(s.chain) - 1 };
  check('a tap just inside the window is accepted', tap(justInside, 'a', 0).taps.a === 0);
}

// ---- the event cap ------------------------------------------------------------------------
{
  let s = begin(initRun(), 17);
  let guard = 0;
  while (s.phase !== 'result' && guard++ < MAX_EVENTS + 5) {
    // alternate matches from the warm-up so the chain never reaches the goal
    s = step({ ...s, current: EVENTS.find((e) => e.stakes[0] === 'safe') }, 0, 1);
    s = { ...s, thread: Math.max(1, s.thread) };
  }
  check('the cap ends the run eventually', s.phase === 'result', { phase: s.phase, played: s.played });
}

// ---- anchors: a fragment seen twice becomes one ------------------------------------------
{
  check('one fragment is not an anchor', promoteAnchors(['money:0']).length === 0);
  check('two of the same category promote', promoteAnchors(['money:0', 'money:1']).includes('money'));
  check('different categories do not promote', promoteAnchors(['money:0', 'time:1']).length === 0);
  const sameCat = { ...initRun(), divergences: ['mess:0', 'mess:1'] };
  const merged = mergeRecord({}, sameCat);
  check('the run merges into the record', Object.keys(merged.record).length > 0);
  check('a category split twice in one run anchors', merged.anchors.includes('mess'), merged.anchors);
}

// ---- determinism -------------------------------------------------------------------------
{
  const one = begin(initRun(), 23);
  const two = begin(initRun(), 23);
  check('the same seed deals the same event', one.current?.id === two.current?.id);
}


// ---- anti-convention: always pressing the same side cannot win --------------------------
{
  let s = begin(initRun(), 3);
  let guard = 0;
  while (s.phase !== 'result' && guard++ < 40) s = step(s, 0, 0, 3);
  check('always option 0 never reaches the goal', s.won !== true && s.best < GOAL_CHAIN, { best: s.best, won: s.won });
}

// ---- anti-convention: blind short cycles stall below the goal, honest varied wins -------
// Alternating 0,1,0,1 blind used to win 300/300 seeds (only the immediate
// repeat was priced). Confirmed short cycles (period <= 4) now hold the chain.
{
  for (const [name, pattern] of [['alternating', [0, 1]], ['0,0,1,1', [0, 0, 1, 1]], ['0,0,1', [0, 0, 1]], ['0,1,0,0', [0, 1, 0, 0]]]) {
    let wins = 0;
    let maxBest = 0;
    for (let seed = 0; seed < 300; seed++) {
      let s = begin(initRun(), seed);
      let guard = 0;
      while (s.phase !== 'result' && guard++ < 40) {
        const side = pattern[guard % pattern.length];
        s = step(s, side, side, seed);
      }
      if (s.won) wins++;
      maxBest = Math.max(maxBest, s.best);
    }
    check(`blind ${name} never wins in 300 seeds`, wins === 0 && maxBest < GOAL_CHAIN, { wins, maxBest });
  }
  // honest varied play: both read the event (side follows its content, so
  // stakes vary with the deal) and agree — the goal is reached on most seeds.
  // Always-bold, by contrast, is a priced convention (fix300 #21).
  const readSide = (s) => [...s.current.id].reduce((n, c) => n + c.charCodeAt(0), 0) % 2;
  let honestWins = 0;
  for (let seed = 0; seed < 300; seed++) {
    let s = begin(initRun(), seed);
    let guard = 0;
    while (s.phase !== 'result' && guard++ < 40) {
      const side = readSide(s);
      s = step(s, side, side, seed);
    }
    if (s.won) honestWins++;
  }
  check('honest varied reads win on most seeds', honestWins > 200, honestWins);
}

// ---- regression: a single anchor category must not collapse the deck (#2) --------
// Stride-7 over a 21-pool visited 3 indices: 3 distinct events, 0/50 honest wins.
{
  for (const anchors of [['money'], ['time'], ['play'], ['work']]) {
    let wins = 0;
    let distinctTotal = 0;
    for (let seed = 0; seed < 50; seed++) {
      let s = begin(initRun(), seed, anchors);
      const seen = new Set();
      let guard = 0;
      while (s.phase !== 'result' && guard++ < 40) {
        seen.add(s.current.id);
        const side = [...s.current.id].reduce((n, c) => n + c.charCodeAt(0), 0) % 2;
        s = tap(tap(s, 'a', side), 'b', side);
        s = endBeat(advance(s, windowMs(s.chain) + 10, seed, anchors), seed, anchors);
      }
      distinctTotal += seen.size;
      if (s.won) wins++;
    }
    check(`anchor ${anchors[0]}: deck stays varied (avg distinct > 8)`, distinctTotal / 50 > 8, distinctTotal / 50);
    check(`anchor ${anchors[0]}: honest varied reads win most seeds`, wins > 35, wins);
  }
  // silence costs at least as much as disagreeing, one tap or none (#81)
  const s0 = begin(initRun(), 9);
  const oneTap = advance(tap(s0, 'a', 0), windowMs(s0.chain) + 10, 9);
  check('one-sided silence costs two threads', oneTap.thread === START_THREAD - 2, oneTap.thread);
  check('the beat records the missing pick as null, not invented', oneTap.lastBeat?.b === null, oneTap.lastBeat);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
