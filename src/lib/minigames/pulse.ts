/**
 * Pulse — a real-time synchrony game. No prompt, no card, no text to read.
 *
 * A beat runs. Both of you tap your own half ON the beat. A beat where you land within 90 ms of the click AND
 * within 70 ms of each other is a TOGETHER; one of you and not the other is a SLIP; nobody is skipped. Three
 * slips and the run is over. Twelve togethers in a row is the goal — and the tempo climbs in three acts, so the
 * later beats are physically harder to hold.
 *
 * This is the first game in the roster whose fun is the mechanic itself: there is nothing to read, nothing to
 * decide, and everything to feel. Pure reducer; the surface feeds it elapsed time and taps.
 */

export type Phase = 'intro' | 'run' | 'result';
export type Verdict = 'together' | 'slip' | 'skipped';

export interface Act {
  n: 1 | 2 | 3;
  label: string;
  /** beats per minute */
  bpm: number;
}

/** Escalation you can feel in your thumbs: 80 → 104 → 128 bpm. */
export const ACTS: Act[] = [
  { n: 1, label: 'Settle', bpm: 80 },
  { n: 2, label: 'Push', bpm: 104 },
  { n: 3, label: 'Hold on', bpm: 128 },
];

export const GOAL_STREAK = 12;
export const MAX_SLIPS = 3;
/** How near the click a tap must land to count as on the beat. */
export const BEAT_TOLERANCE_MS = 90;
/** How near each other the two taps must land to count as together. */
export const PAIR_TOLERANCE_MS = 70;

export interface BeatRecord {
  index: number;
  verdict: Verdict;
  /** ms each player was from the click; null = did not tap */
  a: number | null;
  b: number | null;
}

export interface PulseState {
  phase: Phase;
  /** ms since the run began */
  t: number;
  /** the beat the players are currently on */
  beatIndex: number;
  /** when the current beat's click lands */
  beatAt: number;
  /** taps on the current beat: ms since the run began, null = not yet */
  taps: { a: number | null; b: number | null };
  streak: number;
  best: number;
  slips: number;
  /** one record per finished beat, newest last */
  history: BeatRecord[];
  /** the verdict of the beat that just resolved, for the surface's flash */
  lastVerdict: Verdict | null;
  won: boolean;
}

export function initPulse(): PulseState {
  return {
    phase: 'intro',
    t: 0,
    beatIndex: 0,
    beatAt: 0,
    taps: { a: null, b: null },
    streak: 0,
    best: 0,
    slips: 0,
    history: [],
    lastVerdict: null,
    won: false,
  };
}

export function beatMs(bpm: number): number {
  return 60000 / bpm;
}

/** The act for a given beat index: the tempo climbs every eight beats. */
export function actForBeat(beatIndex: number): Act {
  if (beatIndex >= 16) return ACTS[2];
  if (beatIndex >= 8) return ACTS[1];
  return ACTS[0];
}

export function beginPulse(state: PulseState): PulseState {
  const act = actForBeat(0);
  return {
    ...state,
    phase: 'run',
    t: 0,
    beatIndex: 0,
    beatAt: beatMs(act.bpm),
    taps: { a: null, b: null },
    streak: 0,
    best: 0,
    slips: 0,
    history: [],
    lastVerdict: null,
    won: false,
  };
}

/** A thumb lands. Recorded against the CURRENT beat; one tap per player per beat. */
export function tap(state: PulseState, player: 'a' | 'b', at = state.t): PulseState {
  if (state.phase !== 'run') return state;
  if (state.taps[player] !== null) return state;
  return { ...state, taps: { ...state.taps, [player]: at } };
}

/**
 * Resolve one beat from its two tap times. A tap more than BEAT_TOLERANCE_MS from the click does not count as a
 * tap on this beat at all — it is as if that player watched it go by.
 */
export function judgeBeat(beatAt: number, a: number | null, b: number | null): BeatRecord['verdict'] {
  const onA = a !== null && Math.abs(a - beatAt) <= BEAT_TOLERANCE_MS;
  const onB = b !== null && Math.abs(b - beatAt) <= BEAT_TOLERANCE_MS;
  if (!onA && !onB) return 'skipped';
  if (onA && onB) return Math.abs((a as number) - (b as number)) <= PAIR_TOLERANCE_MS ? 'together' : 'slip';
  return 'slip';
}

/**
 * Advance the clock. When it passes a click, that beat is judged, the streak and slips update, and the next
 * beat's click is scheduled at the current act's tempo. The run ends at the goal or when the slips are gone.
 */
export function tick(state: PulseState, dtMs: number): PulseState {
  if (state.phase !== 'run') return state;
  let next: PulseState = { ...state, t: state.t + dtMs };

  // resolve any beat whose click has passed (a long dt could cross one; not two, but the loop is cheap)
  let guard = 0;
  while (next.t >= next.beatAt && guard++ < 4) {
    const verdict = judgeBeat(next.beatAt, next.taps.a, next.taps.b);
    const record: BeatRecord = {
      index: next.beatIndex,
      verdict,
      a: next.taps.a === null ? null : Math.round(next.taps.a - next.beatAt),
      b: next.taps.b === null ? null : Math.round(next.taps.b - next.beatAt),
    };
    const streak = verdict === 'together' ? next.streak + 1 : 0;
    const slips = verdict === 'slip' ? next.slips + 1 : next.slips;
    const history = [...next.history, record];
    const won = streak >= GOAL_STREAK;
    const lost = slips >= MAX_SLIPS;
    if (won || lost) {
      return {
        ...next,
        t: next.t,
        phase: 'result',
        taps: { a: null, b: null },
        streak,
        best: Math.max(next.best, streak),
        slips,
        history,
        lastVerdict: verdict,
        won,
      };
    }
    next = {
      ...next,
      beatIndex: next.beatIndex + 1,
      beatAt: next.beatAt + beatMs(actForBeat(next.beatIndex + 1).bpm),
      taps: { a: null, b: null },
      streak,
      best: Math.max(next.best, streak),
      slips,
      history,
      lastVerdict: verdict,
    };
  }
  return next;
}

/** Where the pulse is between clicks: 0 just after a click, 1 at the next click. Drives the contracting ring. */
export function phaseOf(state: PulseState): number {
  const ms = beatMs(actForBeat(state.beatIndex).bpm);
  const since = state.t - (state.beatAt - ms);
  return Math.max(0, Math.min(1, since / ms));
}

export function closingLine(state: PulseState): string {
  if (state.won) return `Twelve togethers at ${actForBeat(state.beatIndex).bpm} bpm. You were one pulse.`;
  if (state.best === 0) return `You never landed one together. The click is not the hard part — the two of you are.`;
  return `The best run was ${state.best} togethers before it slipped. Which one of you was early?`;
}
