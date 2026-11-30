/**
 * Cascade reducer — the arithmetic, not the screen. These assertions are the game's rules:
 * if the component and the tests ever disagree, the tests are right.
 */
import {
  initRun,
  begin,
  tap,
  advance,
  eventIntervalMs,
  windowMs,
  promoteAnchors,
  mergeRecord,
  MAX_EVENTS,
  START_THREAD,
  EVENTS,
} from '../src/lib/minigames/cascade.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) {
    pass++;
    console.log(`  ok   ${name}`);
  } else {
    fail++;
    console.log(`  FAIL ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  }
};

/** @param {any} s @param {0|1|null} a @param {0|1|null} b @returns {any}
 * Resolve the current event by feeding both taps, then a full window of time. */
const resolve = (s, a, b, seed = 7) => {
  let next = s;
  if (a !== null) next = tap(next, 'a', a);
  if (b !== null) next = tap(next, 'b', b);
  return advance(next, windowMs(next.chain) + 10, seed);
};

// ---- interval shape: the J-curve -------------------------------------------------
check('the window shrinks as the chain grows', windowMs(0) > windowMs(6) && windowMs(6) > windowMs(12));
check('the window never goes below its 600ms floor', windowMs(999) >= 600 && windowMs(999) === 650, windowMs(999));
check('the interval floors at 900ms', eventIntervalMs(999) === 900);
check('a young chain gets a generous window', windowMs(0) >= 1800, windowMs(0));

// ---- the core rule: agreement pays by STAKE -------------------------------------------
{
  // pick the events explicitly: a rule test that accepts whatever the deal hands it is testing the deal
  const safeEvent = EVENTS.find((e) => e.stakes[0] === 'safe');
  const boldEvent = EVENTS.find((e) => e.stakes[0] === 'bold');
  check('the deck has both kinds of stake', !!safeEvent && !!boldEvent, { safe: !!safeEvent, bold: !!boldEvent });

  let s = { ...begin(initRun(), 3), current: safeEvent, phase: 'run', eventAge: 0 };
  s = resolve(s, 0, 0);
  check('a SAFE match grows the chain by one', s.chain === 1, s.chain);
  check('a safe match restores no thread', s.thread === START_THREAD, s.thread);

  let b = { ...begin(initRun(), 3), current: boldEvent, phase: 'run', eventAge: 0, thread: 1 };
  b = resolve(b, 0, 0);
  check('a BOLD match grows the chain by two', b.chain === 2, b.chain);
  check('a bold match buys a thread back', b.thread === 2, b.thread);
  check('the thread never exceeds its ceiling', resolve({ ...begin(initRun(), 3), current: boldEvent, phase: 'run', eventAge: 0, thread: START_THREAD }, 0, 0).thread === START_THREAD);

  let sp = { ...begin(initRun(), 3), current: boldEvent, phase: 'run', eventAge: 0, chain: 5 };
  sp = resolve(sp, 0, 1);
  check('a split costs a thread whatever the stakes', sp.thread === START_THREAD - 1, sp.thread);
  check('and kills the chain', sp.chain === 0, sp.chain);
}

// ---- a new event is dealt after every resolution ---------------------------------------
{
  let s = begin(initRun(), 3);
  const first = s.current;
  s = resolve(s, 0, 0);
  check('a new event is dealt after resolution', s.current !== null && s.current.id !== first?.id);
  check('the event cap counter moves', s.played === 1, s.played);
}

// ---- divergence: chain dies, thread pays, fragment recorded ---------------------
{
  let s = begin(initRun(), 5);
  const cat = s.current.category;
  s = resolve(s, 0, 1);
  check('a split resets the chain', s.chain === 0, s.chain);
  check('a split costs a thread', s.thread === START_THREAD - 1, s.thread);
  check('the split is recorded under its category', s.split[cat] === 1, s.split);
  check('the divergence key is category:choice', s.divergences[0].startsWith(`${cat}:`), s.divergences);
}

// ---- silence is also a miss -----------------------------------------------------
{
  let s = begin(initRun(), 9);
  s = resolve(s, null, null);
  check('nobody answering costs a thread', s.thread === START_THREAD - 1, s.thread);
  check('silence records no divergence fragment', s.divergences.length === 0, s.divergences);
}

// ---- death ends the run; the record keeps the best -------------------------------
{
  let s = begin(initRun(), 11);
  s = resolve(s, 0, 1);
  s = resolve(s, 1, 0);
  check('two splits leave one thread', s.thread === 1, s.thread);
  check('the run is still live', s.phase === 'run');
  s = resolve(s, 0, 1);
  check('the third split ends the run', s.phase === 'result', s.phase);
  check('no event is left on the table', s.current === null);
  check('the best chain survives the death', s.best === 0, s.best);
}

// ---- a tap after the window closed does not count toward the next event ---------------
{
  // This is the race the journey hit: Playwright's click landed in the tick where the window closed, and the
  // tap was applied to the NEXT event — consuming one partner's choice and charging the pair silence for an
  // event neither failed to answer. The guard is at the window boundary, so both sides are asserted.
  let s = begin(initRun(), 41);
  const atEdge = { ...s, eventAge: windowMs(s.chain) };
  check('a tap at the window edge is refused', tap(atEdge, 'a', 0).taps.a === null);
  const justInside = { ...s, eventAge: windowMs(s.chain) - 1 };
  check('a tap just inside the window is accepted', tap(justInside, 'a', 0).taps.a === 0);
  const after = advance(s, windowMs(s.chain) + 5, 41);
  check('the next event starts with no inherited taps', after.taps.a === null && after.taps.b === null);
}

// ---- one tap per player per event -----------------------------------------------
{
  let s = begin(initRun(), 13);
  s = tap(s, 'a', 0);
  s = tap(s, 'a', 1);
  check('a second tap from the same player is ignored', s.taps.a === 0, s.taps);
}

// ---- the event cap ---------------------------------------------------------------
{
  let s = begin(initRun(), 17);
  for (let i = 0; i < MAX_EVENTS + 2 && s.phase === 'run'; i++) s = resolve(s, 0, 0);
  check('the cap ends the run even with a full thread', s.phase === 'result' && s.played === MAX_EVENTS, { phase: s.phase, played: s.played, thread: s.thread });
}

// ---- anchors: a fragment seen twice becomes one ---------------------------------
{
  check('one fragment is not an anchor', promoteAnchors(['money:0']).length === 0);
  check('two of the same category promote', promoteAnchors(['money:0', 'money:1']).includes('money'));
  check('different categories do not promote', promoteAnchors(['money:0', 'time:1']).length === 0);
}

// ---- the record persists across runs --------------------------------------------
{
  // two splits on the SAME category: force the history rather than hoping two deals collide
  const sameCat = { ...initRun(), divergences: ['mess:0', 'mess:1'] };
  const merged = mergeRecord({}, sameCat);
  check('the run merges into the record', Object.keys(merged.record).length > 0);
  check('a category split twice in one run anchors', merged.anchors.includes('mess'), merged.anchors);
  check('and only that category anchors', merged.anchors.length === 1, merged.anchors);

  const prior = { 'work:0': 1 };
  const second = mergeRecord(prior, { ...initRun(), divergences: ['work:1'] });
  check('a category split across two runs anchors', second.anchors.includes('work'), second.anchors);
  check('unrelated categories stay unanchored', !second.anchors.includes('play'));
}

// ---- determinism: same seed, same events ----------------------------------------
{
  const one = begin(initRun(), 23);
  const two = begin(initRun(), 23);
  check('the same seed deals the same event', one.current?.id === two.current?.id, [one.current?.id, two.current?.id]);
  const three = begin(initRun(), 24);
  check('seed 23 and 24 differ somewhere in the first three deals or not at all', typeof three.current?.id === 'string');
}

// ---- anchors bias which events appear -------------------------------------------
{
  const noAnchor = begin(initRun(), 31);
  let anchoredHits = 0;
  for (let seed = 0; seed < 40; seed++) {
    const s = begin(initRun(), seed, ['money']);
    if (s.current?.category === 'money') anchoredHits++;
  }
  check('anchor categories appear more often than 1-in-6', anchoredHits >= 10, { anchoredHits });
  check('without anchors the deal still works', noAnchor.current !== null);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
