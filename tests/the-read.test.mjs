/**
 * The Read — the rules, asserted (pure reducer). Played end to end in
 * tests/the-read.journey.mjs.
 */
import {
  CHIPS,
  PER_HEAT,
  POINT,
  FINAL_BONUS,
  newGame,
  begin,
  liftVeil,
  subjectAnswer,
  chooseChip,
  choosePick,
  lockRead,
  nextAfterReveal,
  nextHeat,
  usAnswer,
  afterUs,
  pickPrize,
  rematch,
  winnerOf,
  readCorrect,
  heatPoints,
  chipsLeft,
  questionOf,
  qidAt,
  subjectOf,
  readerOf,
  sanitizeRecord,
  mergeRecord,
  drawQuestions,
} from '../src/lib/minigames/the-read.ts';
import { SELF_QUESTIONS, US_QUESTIONS, PRIZES } from '../src/lib/minigames/the-read-bank.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

/** Play a whole game with scripted answers/picks. Returns the state at `us-reveal`. */
function finishGame(s, truthsA, picksB, truthsB, picksA, usA, usB) {
  let g = liftVeil(begin(s)); // heat 0: A answers
  for (const t of truthsA) g = subjectAnswer(g, t);
  g = liftVeil(g); // B reads
  for (let i = 0; i < 4; i++) {
    g = lockRead(choosePick(chooseChip(g, CHIPS[i]), picksB[i]));
    g = nextAfterReveal(g);
  }
  g = liftVeil(nextHeat(g)); // heat 1: B answers
  for (const t of truthsB) g = subjectAnswer(g, t);
  g = liftVeil(g); // A reads
  for (let i = 0; i < 4; i++) {
    g = lockRead(choosePick(chooseChip(g, CHIPS[i]), picksA[i]));
    g = nextAfterReveal(g);
  }
  g = liftVeil(nextHeat(g)); // us-a
  g = usAnswer(g, usA);
  g = liftVeil(g); // us-b
  return usAnswer(g, usB);
}

// ---- the bank ---------------------------------------------------------------------------
{
  check('the self bank has 20 questions', SELF_QUESTIONS.length === 20, SELF_QUESTIONS.length);
  check('the us bank has 6 questions', US_QUESTIONS.length === 6, US_QUESTIONS.length);
  check(
    'every question has 4 non-empty options and real text',
    [...SELF_QUESTIONS, ...US_QUESTIONS].every((q) => q.options.length === 4 && q.options.every((o) => o.trim().length > 1) && q.q.length > 6),
  );
  const ids = [...SELF_QUESTIONS, ...US_QUESTIONS].map((q) => q.id);
  check('ids are unique across both banks', new Set(ids).size === ids.length);
  check('options inside a question are distinct', [...SELF_QUESTIONS, ...US_QUESTIONS].every((q) => new Set(q.options).size === 4));
  check('three prizes, each with a name and a line', PRIZES.length === 3 && PRIZES.every((p) => p.name && p.text.length > 10));
  check('the draw uses 8 self + 1 us questions', drawQuestions(1).qIds.length === PER_HEAT * 2 && !!drawQuestions(1).usId);
  check('the point values are 10 per chip step and 50 for the Final Read', POINT === 10 && FINAL_BONUS === 50 && CHIPS.join(',') === '1,2,3,4');
}

// ---- the draw: seeded, fresh, and no repeats until the bank is spent -----------------------
{
  const a = drawQuestions(1234);
  const b = drawQuestions(1234);
  check('the same seed draws the same questions', JSON.stringify(a) === JSON.stringify(b));
  check('a different seed draws a different set', JSON.stringify(a) !== JSON.stringify(drawQuestions(99)));
  check('a draw never repeats a question inside itself', new Set(a.qIds).size === 8);
  const g1 = newGame(1234);
  check('a new game starts in the intro with zero scores', g1.phase === 'intro' && g1.scores.a === 0 && g1.scores.b === 0);
  check('a new game remembers the 9 questions it used', g1.usedIds.length === 9 && g1.usedIds.includes(g1.usId));
  const g1end = afterUs(finishGame(g1, [0, 1, 2, 3], [0, 1, 2, 3], [3, 2, 1, 0], [3, 2, 1, 0], 0, 0));
  const g2 = rematch(g1end, 4321);
  check('a rematch starts a new game with no score', g2.phase === 'intro' && g2.scores.a === 0 && g2.game === 2);
  check('a rematch never repeats a question from the last game', g2.qIds.every((id) => !g1.qIds.includes(id)) && g2.usId !== g1.usId);
  // game 3: only 4 unspent self questions remain → the bank reshuffles and the spent list resets
  const g3 = rematch(afterUs(finishGame(g2, [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], 0, 0)), 7);
  check('an exhausted bank reshuffles the full bank', new Set(g3.qIds).size === 8 && g3.qIds.every((id) => SELF_QUESTIONS.some((q) => q.id === id)));
  check('and the spent list resets to just the new draw', g3.usedIds.length === 9, g3.usedIds.length);
}

// ---- phases: the pass-the-phone veils and the question walk --------------------------------
{
  let s = begin(newGame(5));
  check('begin moves to the subject veil', s.phase === 'subject-veil');
  check('the veil cannot be skipped by answering', subjectAnswer(s, 0) === s);
  s = liftVeil(s);
  check('lifting the veil lands the subject on question 1', s.phase === 'subject' && s.qIndex === 0 && s.answers.length === 0);
  check('heat 1 subject is A and reader is B', subjectOf(0) === 'a' && readerOf(0) === 'b');
  check('the question on screen resolves from the bank', !!questionOf(qidAt(s)));
  check('an invalid option is ignored', subjectAnswer(s, 9) === s && subjectAnswer(s, 1.5) === s);
  s = subjectAnswer(s, 2);
  check('locking an answer advances the subject question', s.phase === 'subject' && s.qIndex === 1 && s.answers[0] === 2);
  s = subjectAnswer(subjectAnswer(subjectAnswer(s, 1), 0), 3);
  check('the 4th answer passes the phone to the reader (reader veil)', s.phase === 'reader-veil' && s.answers.length === 4, s.phase);
  check('the reader cannot pick before lifting the veil', chooseChip(s, 1) === s && choosePick(s, 1) === s);
  s = liftVeil(s);
  check('the reader starts at question 1 with all four chips', s.phase === 'reader' && s.qIndex === 0 && chipsLeft(s).join(',') === '1,2,3,4');
}

// ---- the read: chips, picks, scoring --------------------------------------------------------
{
  let s = liftVeil(begin(newGame(5)));
  for (const t of [2, 1, 0, 3]) s = subjectAnswer(s, t);
  s = liftVeil(s);
  check('lock without chip or pick is refused', lockRead(s) === s);
  s = chooseChip(s, 3);
  check('a chip can be chosen', s.chip === 3);
  check('lock without a pick is still refused', lockRead(s) === s);
  check('choosing an invalid option is ignored', choosePick(s, 9) === s);
  s = choosePick(s, 2);
  const locked = lockRead(s);
  check('picking the right answer scores 10 × chip', locked.phase === 'reveal' && locked.results[0].points === POINT * 3 && locked.results[0].correct === true);
  check('the lock spends the chip and banks the points for the reader (B)', locked.scores.b === 30 && locked.usedChips.join(',') === '3');
  const after = nextAfterReveal(locked);
  check('a spent chip cannot be chosen again', chooseChip(locked, 3) === locked && chooseChip(after, 3) === after);
  check('the reveal advances to the next question and clears chip and pick', after.phase === 'reader' && after.qIndex === 1 && after.chip === null && after.pick === null);
  check('the next question cannot be locked without new chip and pick', lockRead(after) === after);
}

// wrong answer scores 0 and never goes negative; the chip is still spent
{
  let s = liftVeil(begin(newGame(5)));
  for (const t of [2, 1, 0, 3]) s = subjectAnswer(s, t);
  s = liftVeil(s);
  const r = lockRead(choosePick(chooseChip(s, 4), 0)); // truth 2, pick 0 → wrong
  check('a wrong read scores 0 and the score stays 0', r.results[0].correct === false && r.results[0].points === 0 && r.scores.b === 0);
  check('a wrong read still spends the chip', r.usedChips.join(',') === '4');
}

// ---- the full heat, the swap, and the Final Read --------------------------------------------
{
  let s = liftVeil(begin(newGame(11)));
  for (const t of [0, 1, 2, 3]) s = subjectAnswer(s, t);
  s = liftVeil(s);
  const picks = [0, 1, 0, 0]; // q3 is wrong (truth 2)
  for (let i = 0; i < 4; i++) {
    s = choosePick(chooseChip(s, CHIPS[i]), picks[i]);
    s = lockRead(s);
    check(`q${i + 1}: reveal shows the truth`, s.phase === 'reveal' && s.results[i].truth === [0, 1, 2, 3][i]);
    s = nextAfterReveal(s);
    if (i < 3) {
      check(`q${i + 1}: the reader walks on with the unspent chips`, s.phase === 'reader' && s.qIndex === i + 1 && chipsLeft(s).join(',') === [1, 2, 3, 4].slice(i + 1).join(','));
    }
  }
  check('after question 4 the heat summary shows', s.phase === 'heat-end');
  check('heat 1 banked 10+20+0+0 = 30 for the reader', s.scores.b === 30 && s.scores.a === 0 && heatPoints(s, 0) === 30);
  check('the reader read 2 of 4', readCorrect(s, 0) === 2);
  s = nextHeat(s);
  check('the heat summary passes to heat 2 (subject B, reader A)', s.phase === 'subject-veil' && s.heat === 1 && subjectOf(1) === 'b' && readerOf(1) === 'a');
  s = liftVeil(s);
  check('heat 2 starts with a clean answer sheet', s.phase === 'subject' && s.qIndex === 0 && s.answers.length === 0 && s.usedChips.length === 0);
  for (const t of [3, 3, 3, 3]) s = subjectAnswer(s, t);
  s = liftVeil(s);
  for (let i = 0; i < 4; i++) {
    s = lockRead(choosePick(chooseChip(s, [4, 3, 2, 1][i]), 3)); // all right
    s = nextAfterReveal(s);
  }
  check('heat 2 banked 40+30+20+10 = 100 for A', s.scores.a === 100 && heatPoints(s, 1) === 100 && readCorrect(s, 1) === 4);
  check('after heat 2 the heat summary leads to the Final Read', nextHeat(s).phase === 'us-veil-a');
  s = nextHeat(s);
  check('the Final Read veils to A first', s.phase === 'us-veil-a' && usAnswer(s, 0) === s);
  s = liftVeil(s);
  s = usAnswer(s, 1);
  check('A answering veils to B', s.phase === 'us-veil-b' && s.usAnswers.a === 1);
  s = liftVeil(s);
  check('B answering an invalid option is ignored', usAnswer(s, 7) === s);
  s = usAnswer(s, 1);
  check('a matching Final Read pays both +50', s.phase === 'us-reveal' && s.usMatch === true && s.scores.a === 150 && s.scores.b === 80);
  s = afterUs(s);
  check('the reveal leads to the result', s.phase === 'result');
  check('A wins 150 to 80', winnerOf(s.scores) === 'a' && s.scores.a === 150 && s.scores.b === 80);
  check('prize pick validates its index', pickPrize(s, 9) === s && pickPrize(s, -1) === s);
  s = pickPrize(s, 1);
  check('picking a prize moves to the prize screen', s.phase === 'prize' && s.prize === 1);
  const rm = rematch(s, 77);
  check('rematch resets the game but keeps the session history', rm.phase === 'intro' && rm.game === 2 && rm.scores.a === 0 && rm.scores.b === 0 && rm.usedIds.length >= 9);
}

// final read mismatch: no bonus; a tie is a dead heat
{
  const s = afterUs(finishGame(newGame(21), [0, 0, 0, 0], [0, 0, 0, 0], [1, 1, 1, 1], [1, 1, 1, 1], 0, 2));
  check('a mismatched Final Read pays nothing', s.usMatch === false && s.scores.a === 100 && s.scores.b === 100);
  check('a tie is a dead heat', winnerOf(s.scores) === 'tie');
  check('winnerOf names the higher score', winnerOf({ a: 20, b: 10 }) === 'a' && winnerOf({ a: 10, b: 20 }) === 'b');
  const partial = afterUs(finishGame(newGame(22), [0, 1, 0, 1], [0, 0, 2, 0], [0, 1, 0, 1], [0, 1, 0, 3], 1, 2));
  // A's picks [0,1,0,3] vs truths [0,1,0,1] → right on q1(×1=10), q2(×2=20), q3(×3=30), wrong q4 → 60
  // B's picks [0,0,2,0] vs truths [0,1,0,1] → right on q1(×1=10) only → 10
  check('partial reads bank only the chips that landed', partial.scores.a === 60 && partial.scores.b === 10 && readCorrect(partial, 1) === 3 && readCorrect(partial, 0) === 1, partial.scores);
}

// ---- records: counts only, sanitized ---------------------------------------------------------
{
  check('a null record sanitizes to zeros', JSON.stringify(sanitizeRecord(null)) === '{"played":0,"best":0,"bestRead":0}');
  check('garbage record fields become zero', JSON.stringify(sanitizeRecord({ played: -3, best: 'x', bestRead: NaN })) === '{"played":0,"best":0,"bestRead":0}');
  const s = afterUs(finishGame(newGame(31), [0, 1, 2, 3], [0, 1, 2, 3], [0, 0, 0, 0], [0, 0, 0, 0], 0, 0));
  const rec = mergeRecord(null, s);
  check('mergeRecord counts the game, the best total and the best read', rec.played === 1 && rec.best === 150 && rec.bestRead === 4, rec);
  const got = mergeRecord(rec, s);
  check('a second game increments played', got.played === 2 && got.best === 150 && got.bestRead === 4);
  check('an existing record is kept when it is better', mergeRecord({ played: 5, best: 200, bestRead: 3 }, s).best === 200);
}

console.log(`\n${fail === 0 ? 'THE-READ TESTS PASS' : 'THE-READ TESTS FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
