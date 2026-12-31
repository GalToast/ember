/**
 * Pulse — a real-time synchrony game with one real decision.
 *
 * A beat runs. Both of you tap your own half ON the beat. A beat where you land within 90 ms of the click AND
 * within 70 ms of each other is a TOGETHER; one of you and not the other is a SLIP; nobody tapping is a
 * SKIPPED beat and slips too — abstaining used to be free forever, so withholding both thumbs never ended
 * the run and dodged every slip. Three
 * slips and the run is over. Twelve togethers in a row is the goal — and the tempo climbs in three acts of
 * four beats, so a perfect run spends its last third at the fastest tempo (overflow: acts of eight meant a
 * perfect twelve ended in act 2 and act 3 only ever arrived after slips).
 *
 * Once a run holds a 3-streak, one window opens: the PUSH. A push is a double-or-nothing bet on the NEXT beat —
 * that beat arrives PUSH_INTERVAL_MULT times sooner (30% sooner), a pushed together adds PUSH_STREAK_GAIN to the
 * streak instead of one, and a pushed beat that is not together (slip OR skipped) costs PUSH_SLIP_COST slips.
 * The push itself costs nothing: it never resets the streak, and there is exactly one push per run.
 *
 * This is the first game in the roster whose fun is the mechanic itself: there is nothing to read, one decision
 * to feel, and everything to time. Pure reducer; the surface feeds it elapsed time and taps.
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
/** A push makes the next beat arrive this much sooner (0.7 = 30% sooner). */
export const PUSH_INTERVAL_MULT = 0.7;
/** A pushed beat that is not together (slip or skipped) costs this many slips. */
export const PUSH_SLIP_COST = 2;
/** A pushed together adds this much to the streak (instead of one). */
export const PUSH_STREAK_GAIN = 2;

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
  /** whether a push decision window is open on this beat (run phase, streak >= 3, push not yet used this run) */
  pushWindow: boolean;
  /** whether the one push for this run has been used */
  pushUsedThisRound: boolean;
  /** push intent sent on the current beat: 1 = none, PUSH_INTERVAL_MULT = a push is armed on this beat. Consumed
   * the moment the next beat's shortened interval is scheduled. */
  nextIntervalMult: number;
  /** marks the PENDING beat: 1 = normal, PUSH_STREAK_GAIN = this pending beat is the pushed beat (it was
   * scheduled with the shortened interval and scores at the pushed rule). Consumed once that beat is scored. */
  nextTogetherMult: number;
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
    pushWindow: false,
    pushUsedThisRound: false,
    nextIntervalMult: 1,
    nextTogetherMult: 1,
  };
}

export function beatMs(bpm: number): number {
  return 60000 / bpm;
}

/** Beats per act. Four, so the 12-streak goal spans all three acts. */
export const BEATS_PER_ACT = 4;

/** The act for a given beat index: the tempo climbs every BEATS_PER_ACT beats. */
export function actForBeat(beatIndex: number): Act {
  if (beatIndex >= BEATS_PER_ACT * 2) return ACTS[2];
  if (beatIndex >= BEATS_PER_ACT) return ACTS[1];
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
    pushWindow: false,
    pushUsedThisRound: false,
    nextIntervalMult: 1,
    nextTogetherMult: 1,
  };
}

/** A thumb lands. Recorded against the CURRENT beat; one tap per player per beat. */
export function tap(state: PulseState, player: 'a' | 'b', at = state.t): PulseState {
  if (state.phase !== 'run') return state;
  if (state.taps[player] !== null) return state;
  return { ...state, taps: { ...state.taps, [player]: at } };
}

/**
 * Player chooses to PUSH during the open window (streak >= 3, not yet used this run): the NEXT beat arrives
 * PUSH_INTERVAL_MULT sooner and scores at PUSH_STREAK_GAIN if together, PUSH_SLIP_COST if not. The push itself
 * never resets the streak. Refused (state returned unchanged) outside the run phase, when there is no window,
 * or when the push was already used.
 */
export function push(state: PulseState, player: 'a' | 'b'): PulseState {
  if (state.phase !== 'run') return state;
  if (!state.pushWindow) return state;
  if (state.pushUsedThisRound) return state;
  // The bet must be placed BEFORE the pending beat is played. Once either
  // thumb has tapped, the outcome is partly known — both on the click and
  // the push was a guaranteed together. Refused once any tap is in.
  if (state.taps.a !== null || state.taps.b !== null) return state;
  return {
    ...state,
    pushUsedThisRound: true,
    pushWindow: false, // one push per run: the window is gone for good
    nextIntervalMult: PUSH_INTERVAL_MULT, // the NEXT beat (the one being scheduled from here) arrives ~30% sooner
  };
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
  // LATE WINDOW (overflow): a beat is judged only once its full tolerance
  // window has closed (click + BEAT_TOLERANCE_MS). Judging at the click
  // itself made every late-but-on-beat tap (+1..+90ms) impossible — the
  // beat had already resolved as skipped/slip before the thumb landed,
  // so the advertised +/-90ms window was really -90..0.
  while (next.t >= next.beatAt + BEAT_TOLERANCE_MS && guard++ < 4) {
    const verdict = judgeBeat(next.beatAt, next.taps.a, next.taps.b);
    const record: BeatRecord = {
      index: next.beatIndex,
      verdict,
      a: next.taps.a === null ? null : Math.round(next.taps.a - next.beatAt),
      b: next.taps.b === null ? null : Math.round(next.taps.b - next.beatAt),
    };
    
    // Was the PENDING beat marked as the pushed one when it was scheduled? If so it scores at the pushed rule:
    // PUSH_STREAK_GAIN on a together, PUSH_SLIP_COST if not. A skipped pushed beat pays the same cost: a
    // double-or-nothing bet that lands nothing still loses the double — nobody tapping is the 'nothing', so the
    // penalty attaches rather than the free skip an unpushed beat would have had.
    const pushed = next.nextTogetherMult !== 1;
    let baseStreak: number;
    let slips = next.slips;
    if (verdict === 'together') {
      baseStreak = next.streak + (pushed ? next.nextTogetherMult : 1);
    } else {
      baseStreak = 0;
      // A skipped (nobody tapped) beat slips like any other miss: abstaining
      // is a way to lose, not a way to wait the run out.
      slips += pushed ? PUSH_SLIP_COST : 1;
    }
    const history = [...next.history, record];
    const won = baseStreak >= GOAL_STREAK;
    const lost = slips >= MAX_SLIPS;

    // The push window for the NEXT beat opens when the streak (after this beat) reaches 3 and no push has been
    // used this run; it stays open on every later beat until the push is spent or the streak falls below 3.
    const pushWindowOpens = !next.pushUsedThisRound && baseStreak >= 3;
    
    if (won || lost) {
      return {
        ...next,
        t: next.t,
        phase: 'result',
        taps: { a: null, b: null },
        streak: baseStreak,
        best: Math.max(next.best, baseStreak),
        slips,
        history,
        lastVerdict: verdict,
        won,
        pushWindow: false,
        pushUsedThisRound: next.pushUsedThisRound,
        nextIntervalMult: 1,
        nextTogetherMult: 1,
      };
    }
    
    // Schedule the NEXT beat. A push armed on THIS beat (sent while it was pending) shortens exactly that
    // interval by PUSH_INTERVAL_MULT and marks the scheduled beat as the pushed one: the effect applies to
    // exactly one beat, the next one after the push, and the markers reset to 1 once it has been scored.
    const pushArmed = next.nextIntervalMult !== 1;
    const act = actForBeat(next.beatIndex + 1);
    const nextInterval = beatMs(act.bpm) * next.nextIntervalMult;
    
    next = {
      ...next,
      beatIndex: next.beatIndex + 1,
      beatAt: next.beatAt + nextInterval,
      taps: { a: null, b: null },
      streak: baseStreak,
      best: Math.max(next.best, baseStreak),
      slips,
      history,
      lastVerdict: verdict,
      pushWindow: pushWindowOpens,
      pushUsedThisRound: next.pushUsedThisRound,
      nextIntervalMult: 1, // the push intent is consumed by scheduling the shortened interval
      nextTogetherMult: pushArmed ? PUSH_STREAK_GAIN : 1, // mark the pending beat as the pushed one
    };
  }
  return next;
}

/** Where the pulse is between clicks: 0 just after a click, 1 at the next click. Drives the contracting ring. */
export function phaseOf(state: PulseState): number {
  // A pending pushed beat runs on the shortened interval, so the ring must measure against it, not the act's
  // full beat: while the pushed beat is pending, nextTogetherMult is still the push marker.
  const ms = beatMs(actForBeat(state.beatIndex).bpm) * (state.nextTogetherMult !== 1 ? PUSH_INTERVAL_MULT : 1);
  const since = state.t - (state.beatAt - ms);
  return Math.max(0, Math.min(1, since / ms));
}

export function closingLine(state: PulseState): string {
  if (state.won) return `Twelve togethers at ${actForBeat(state.beatIndex).bpm} bpm. You were one pulse.`;
  if (state.best === 0) return `You never landed one together. The click is not the hard part — the two of you are.`;
  return `The best run was ${state.best} togethers before it slipped. Which one of you was early?`;
}
