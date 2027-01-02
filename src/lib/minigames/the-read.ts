/* eslint-env es2022 */
/**
 * The Read — a game-show duel for two partners on one phone. Pure reducer:
 * no DOM, no storage, no Date.now, no timers.
 *
 * RULES
 *   Two heats. In each heat one partner is the SUBJECT (answers four questions
 *   about themselves in private) and the other is the READER (reads them).
 *   The reader has four bet chips — ×1, ×2, ×3, ×4 — each played ONCE per heat,
 *   so every heat spends all four across its four questions. For each question
 *   the reader places a chip and picks the answer they think the subject gave.
 *   Correct: 10 × chip. Wrong: 0 (never negative — a miss costs the bet, not a
 *   penalty).
 *   After both heats: THE FINAL READ. Both partners privately answer the same
 *   "us" question. Same answer: +50 each. Different: 0.
 *   Highest total wins. A tie is a dead heat (both win). Winner picks a prize.
 *
 * PHASES
 *   intro -> subject-veil -> subject -> reader-veil -> reader -> reveal
 *     (next question, or after question 4:) -> heat-end
 *   -> heat 2: subject-veil -> ... -> heat-end -> us-veil-a -> us-a ->
 *      us-veil-b -> us-b -> us-reveal -> result -> prize
 *
 * Every action returns the SAME state object untouched when it is not legal in
 * the current phase, so a double tap or a stale handler can never corrupt a game.
 */
import { SELF_QUESTIONS, US_QUESTIONS, PRIZES, type ReadQuestion } from './the-read-bank.ts';

export type Seat = 'a' | 'b';
export type Chip = 1 | 2 | 3 | 4;

export const CHIPS: Chip[] = [1, 2, 3, 4];
export const PER_HEAT = 4;
export const POINT = 10;
export const FINAL_BONUS = 50;
export const HEATS = 2;

export type ReadPhase =
  | 'intro'
  | 'subject-veil'
  | 'subject'
  | 'reader-veil'
  | 'reader'
  | 'reveal'
  | 'heat-end'
  | 'us-veil-a'
  | 'us-a'
  | 'us-veil-b'
  | 'us-b'
  | 'us-reveal'
  | 'result'
  | 'prize';

export interface HeatResult {
  truth: number;
  pick: number;
  chip: Chip;
  correct: boolean;
  points: number;
}

export interface ReadState {
  phase: ReadPhase;
  heat: 0 | 1;
  qIndex: number; // 0..3 inside the current heat (subject and reader each walk it)
  qIds: string[]; // 8 self question ids: heat 0 first four, heat 1 last four
  usId: string;
  answers: number[]; // the subject's answers for the current heat (one per answered question)
  usedChips: Chip[]; // chips spent in the current heat
  chip: Chip | null; // pending chip in the reader phase
  pick: number | null; // pending pick in the reader phase
  results: HeatResult[]; // every locked question, heat 0 then heat 1 (max 8)
  scores: { a: number; b: number };
  usAnswers: { a: number | null; b: number | null };
  usMatch: boolean | null;
  prize: number | null;
  usedIds: string[]; // every question id shown this session (rematch avoids them)
  game: number; // 1-based count of games in this session
}

export interface ReadRecord {
  played: number;
  best: number; // highest total by either partner
  bestRead: number; // most correct reads out of 4 in one heat
}

// ---------------------------------------------------------------------------
// Seeded draw
// ---------------------------------------------------------------------------

/** Small deterministic PRNG (mulberry32) so tests and replays are repeatable. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}

function drawFrom(bank: ReadQuestion[], n: number, used: string[], rand: () => number): string[] {
  let pool = bank.filter((q) => !used.includes(q.id));
  if (pool.length < n) pool = bank.slice(); // the bank is spent: reshuffle it
  return shuffle(pool, rand).slice(0, n).map((q) => q.id);
}

export function drawQuestions(seed: number, usedIds: string[] = []): { qIds: string[]; usId: string } {
  const rand = rng(seed);
  const used = Array.isArray(usedIds) ? usedIds : [];
  return {
    qIds: drawFrom(SELF_QUESTIONS, PER_HEAT * HEATS, used, rand),
    usId: drawFrom(US_QUESTIONS, 1, used, rand)[0],
  };
}

/** A fresh game in the intro phase. `usedIds` carries the session's spent questions. */
export function newGame(seed: number, usedIds: string[] = [], game = 1): ReadState {
  const used = Array.isArray(usedIds) ? usedIds.filter((id) => typeof id === 'string') : [];
  const draw = drawQuestions(seed, used);
  const drawn = [...draw.qIds, draw.usId];
  const spent = drawn.some((id) => used.includes(id)); // the draw had to reshuffle the bank
  return {
    phase: 'intro',
    heat: 0,
    qIndex: 0,
    qIds: draw.qIds,
    usId: draw.usId,
    answers: [],
    usedChips: [],
    chip: null,
    pick: null,
    results: [],
    scores: { a: 0, b: 0 },
    usAnswers: { a: null, b: null },
    usMatch: null,
    prize: null,
    usedIds: spent ? drawn : [...used, ...drawn],
    game: Number.isFinite(game) && game >= 1 ? Math.floor(game) : 1,
  };
}

// ---------------------------------------------------------------------------
// Selectors
// ---------------------------------------------------------------------------

export const subjectOf = (heat: number): Seat => (heat === 0 ? 'a' : 'b');
export const readerOf = (heat: number): Seat => (heat === 0 ? 'b' : 'a');

/** The id of the question on screen right now (subject, reader and reveal phases). */
export const qidAt = (s: ReadState): string => s.qIds[s.heat * PER_HEAT + s.qIndex];

export function questionOf(id: string): ReadQuestion | undefined {
  return SELF_QUESTIONS.find((q) => q.id === id) ?? US_QUESTIONS.find((q) => q.id === id);
}

/** Chips still available in this heat, in order. */
export function chipsLeft(s: ReadState): Chip[] {
  return CHIPS.filter((c) => !s.usedChips.includes(c));
}

export function winnerOf(scores: { a: number; b: number }): Seat | 'tie' {
  return scores.a === scores.b ? 'tie' : scores.a > scores.b ? 'a' : 'b';
}

/** Correct reads by the reader of a heat (0..4). */
export function readCorrect(s: ReadState, heat: 0 | 1): number {
  return s.results.slice(heat * PER_HEAT, heat * PER_HEAT + PER_HEAT).filter((r) => r.correct).length;
}

/** Points banked in a heat. */
export function heatPoints(s: ReadState, heat: 0 | 1): number {
  return s.results.slice(heat * PER_HEAT, heat * PER_HEAT + PER_HEAT).reduce((n, r) => n + r.points, 0);
}

// ---------------------------------------------------------------------------
// Actions — each one a pure transition; illegal moves return the same object
// ---------------------------------------------------------------------------

export function begin(s: ReadState): ReadState {
  return s.phase === 'intro' ? { ...s, phase: 'subject-veil' } : s;
}

/** Lift a pass-the-phone veil: moves into the answering / reading screen. */
export function liftVeil(s: ReadState): ReadState {
  if (s.phase === 'subject-veil') return { ...s, phase: 'subject', qIndex: 0, answers: [] };
  if (s.phase === 'reader-veil') return { ...s, phase: 'reader', qIndex: 0, chip: null, pick: null, usedChips: [] };
  if (s.phase === 'us-veil-a') return { ...s, phase: 'us-a' };
  if (s.phase === 'us-veil-b') return { ...s, phase: 'us-b' };
  return s;
}

/** The subject locks an answer for the current question. After the 4th, the phone passes to the reader. */
export function subjectAnswer(s: ReadState, option: number): ReadState {
  if (s.phase !== 'subject') return s;
  if (!Number.isInteger(option) || option < 0 || option > 3) return s;
  const answers = [...s.answers, option];
  if (answers.length >= PER_HEAT) return { ...s, answers, phase: 'reader-veil' };
  return { ...s, answers, qIndex: s.qIndex + 1 };
}

export function chooseChip(s: ReadState, chip: Chip): ReadState {
  if (s.phase !== 'reader') return s;
  if (!CHIPS.includes(chip) || s.usedChips.includes(chip)) return s;
  return { ...s, chip };
}

export function choosePick(s: ReadState, option: number): ReadState {
  if (s.phase !== 'reader') return s;
  if (!Number.isInteger(option) || option < 0 || option > 3) return s;
  return { ...s, pick: option };
}

/** Lock the read: score it (10 × chip if right, 0 if wrong) and show the reveal. */
export function lockRead(s: ReadState): ReadState {
  if (s.phase !== 'reader' || s.chip === null || s.pick === null) return s;
  if (s.usedChips.includes(s.chip) || s.answers.length <= s.qIndex) return s;
  const truth = s.answers[s.qIndex];
  if (truth === undefined) return s;
  const correct = s.pick === truth;
  const points = correct ? POINT * s.chip : 0;
  const reader = readerOf(s.heat);
  const res: HeatResult = { truth, pick: s.pick, chip: s.chip, correct, points };
  return {
    ...s,
    phase: 'reveal',
    usedChips: [...s.usedChips, s.chip],
    results: [...s.results, res],
    scores: { ...s.scores, [reader]: s.scores[reader] + points },
  };
}

/** Leave the reveal: next question for the reader, or the heat summary after question 4. */
export function nextAfterReveal(s: ReadState): ReadState {
  if (s.phase !== 'reveal') return s;
  if (s.qIndex + 1 < PER_HEAT) return { ...s, phase: 'reader', qIndex: s.qIndex + 1, chip: null, pick: null };
  return { ...s, phase: 'heat-end' };
}

/** Start the next heat, or move to the Final Read after heat 2. */
export function nextHeat(s: ReadState): ReadState {
  if (s.phase !== 'heat-end') return s;
  if (s.heat === 0) {
    return { ...s, heat: 1, phase: 'subject-veil', qIndex: 0, answers: [], usedChips: [], chip: null, pick: null };
  }
  return { ...s, phase: 'us-veil-a' };
}

/** The Final Read: A answers, then B answers the same "us" question. A match pays both. */
export function usAnswer(s: ReadState, option: number): ReadState {
  if (!Number.isInteger(option) || option < 0 || option > 3) return s;
  if (s.phase === 'us-a') return { ...s, phase: 'us-veil-b', usAnswers: { ...s.usAnswers, a: option } };
  if (s.phase === 'us-b') {
    const usAnswers = { ...s.usAnswers, b: option };
    const match = usAnswers.a === usAnswers.b;
    const scores = match
      ? { a: s.scores.a + FINAL_BONUS, b: s.scores.b + FINAL_BONUS }
      : s.scores;
    return { ...s, phase: 'us-reveal', usAnswers, usMatch: match, scores };
  }
  return s;
}

export function afterUs(s: ReadState): ReadState {
  return s.phase === 'us-reveal' ? { ...s, phase: 'result' } : s;
}

export function pickPrize(s: ReadState, index: number): ReadState {
  if (s.phase !== 'result' || !Number.isInteger(index) || index < 0 || index >= PRIZES.length) return s;
  return { ...s, phase: 'prize', prize: index };
}

/** Start a fresh game (new questions from the unspent bank, scores reset). */
export function rematch(s: ReadState, seed: number): ReadState {
  if (s.phase !== 'result' && s.phase !== 'prize') return s;
  return newGame(seed, s.usedIds, s.game + 1);
}

// ---------------------------------------------------------------------------
// Device record (counts only — never answers)
// ---------------------------------------------------------------------------

export function sanitizeRecord(v: unknown): ReadRecord {
  const o = (v ?? {}) as Partial<ReadRecord>;
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);
  return { played: n(o.played), best: n(o.best), bestRead: n(o.bestRead) };
}

export function mergeRecord(prev: unknown, s: ReadState): ReadRecord {
  const base = sanitizeRecord(prev);
  return {
    played: base.played + 1,
    best: Math.max(base.best, s.scores.a, s.scores.b),
    bestRead: Math.max(base.bestRead, readCorrect(s, 0), readCorrect(s, 1)),
  };
}
