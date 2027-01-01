/**
 * Pulse, across two phones.
 *
 * Pure projection over the room event log, sharing Cascade's clock model: a start event whose store `at` is the
 * origin. Every phone computes the same click times, deadlines, and verdicts.
 *
 * A beat's tap counts when it is the first admissible tap for that seat and beat in sequence order and reached
 * the store by the deadline (click + tolerance + grace). Presence is any admissible tap, even an off-beat one.
 * The beat resolves at the deadline. Abandon rule matches Cascade.
 *
 * The click schedule is sequential from the origin, not a closed form: beat n's click = previous click +
 * beatMs(act(n)) * (n was pushed ? PUSH_INTERVAL_MULT : 1); beat 0 is never pushed. A push event
 * ({ kind: 'push', beat: N }) is admissible when sent by seat a or b, N >= 1, the push window was open on beat
 * N-1 (streak >= 3, no push used yet), and it reached the store by beat N's unpushed deadline — the deadline
 * the beat would have closed at full tempo, so a fast-schedule push can never retro-void itself. First
 * admissible push by seq wins; a second push (same or later beat) is ignored. A pushed beat scores
 * PUSH_STREAK_GAIN on a together, and PUSH_SLIP_COST on a slip or a skipped beat (a skipped pushed beat pays
 * the double's cost: nobody tapped, so the 'nothing' of double-or-nothing lands).
 */
import {
  BEAT_TOLERANCE_MS,
  GOAL_STREAK,
  MAX_SLIPS,
  PUSH_INTERVAL_MULT,
  PUSH_SLIP_COST,
  PUSH_STREAK_GAIN,
  actForBeat,
  beatMs,
  closingLine,
  judgeBeat,
  type BeatRecord,
  type PulseState,
  type Verdict,
} from '../../minigames/pulse.ts';
import type { GameEventType, RoomEvent, Seat } from '../room.ts';

export interface PulseSend {
  type: GameEventType;
  payload: unknown;
}

export function startSend(): PulseSend {
  return { type: 'move', payload: { kind: 'start' } };
}

/** Presence handshake (fix300 #91): both seats must be IN the room screen
 * (ready sent on mount) before a start is accepted — bothSeated only says
 * a seat was claimed sometime, so starting against a seated-but-absent
 * partner burned the whole run on abandon. */
export function readySend(): PulseSend {
  return { type: 'move', payload: { kind: 'ready' } };
}

export function tapSend(beat: number, tappedAt: number): PulseSend {
  return { type: 'move', payload: { beat, kind: 'tap', tappedAt } };
}

/** A double-or-nothing push on beat `beat`: that beat arrives PUSH_INTERVAL_MULT sooner and scores at the
 * pushed rule (PUSH_STREAK_GAIN on a together, PUSH_SLIP_COST on a slip or a skip). */
export function pushSend(beat: number): PulseSend {
  return { type: 'move', payload: { kind: 'push', beat } };
}

export const PULSE_RESOLVE_GRACE_MS = 300;
export const MAX_BEATS = 48;
/** Count-in before beat 0 (fix300 #91): the starter knew the origin the
 * instant they tapped Start; the partner learned it a network hop later
 * and had that much less of the first interval to prepare. */
export const PULSE_LEAD_IN_MS = 2000;
/** How far behind its store arrival a tappedAt claim may sit (fix300
 * #18): claims are clamped to [at-150, at+25] — honest latency up to
 * ~240ms still lands on-beat, but arrivals 600ms apart can no longer
 * both claim the click and score perfect. */
export const TAP_CLAIM_BACK_MS = 150;
export const TAP_CLAIM_FWD_MS = 25;
export function clampTapClaim(tappedAt: number, at: number): number {
  return Math.min(at + TAP_CLAIM_FWD_MS, Math.max(at - TAP_CLAIM_BACK_MS, tappedAt));
}

export interface PulseRoomView {
  phase: 'intro' | 'run' | 'result';
  beat: number;
  origin: number | null;
  clickAt: number | null;
  phaseOf: number;
  streak: number;
  best: number;
  slips: number;
  won: boolean;
  abandoned: boolean;
  absent: Seat | null;
  history: BeatRecord[];
  lastVerdict: Verdict | null;
  act: { n: 1 | 2 | 3; label: string; bpm: number };
  myTap: boolean;
  partnerTapped: boolean;
  taps: { a: boolean; b: boolean };
  beatLeftMs: number;
  needStart: boolean;
  ended: boolean;
  line: string;
  /** push window open on the pending beat: run phase, streak >= 3, and no push used this run */
  pushWindow: boolean;
  /** a push has been used this run (one push per run) */
  pushUsed: boolean;
  /** the pending beat is a pushed one: it arrived PUSH_INTERVAL_MULT sooner and scores at the pushed rule */
  pushed: boolean;
  /** beat whose on-beat window closed but whose arrival grace is still running: input has
   * already advanced to `beat`, yet a late-arriving on-beat tap for this beat still counts */
  closingBeat: number | null;
  closingClickAt: number | null;
  closingMyTap: boolean;
  /** presence handshake: who is in the room screen this run segment */
  ready: { a: boolean; b: boolean };
  bothReady: boolean;
}

const objectPayload = (p: unknown): Record<string, unknown> | null =>
  p && typeof p === 'object' ? (p as Record<string, unknown>) : null;

/** Exact key set (overflow): junk fields on a tap/push/start used to
 *  project as if the event were clean — the validator counted keys,
 *  but the projection is what both phones actually compute from. */
const exactKeys = (p: Record<string, unknown>, keys: string[]) =>
  Object.keys(p).length === keys.length && keys.every((k) => k in p);

function orderedEvents(events: RoomEvent[]): RoomEvent[] {
  // A reset starts a NEW run: pre-reset events must not project into it.
  const lastReset = events.reduce((m, e) => (e.type === 'reset' ? Math.max(m, e.seq) : m), -1);
  return events
    .filter((e) => e.type !== 'reset' && e.seq > lastReset)
    .slice()
    .sort((a, b) => a.seq - b.seq);
}

/** When the click for beat `beat` lands on the UNPUSHED schedule, measured from the start event's store stamp.
 * Reference closed form: with no pushes it equals the sequential schedule beat-for-beat. */
export function clickAtFor(origin: number, beat: number): number {
  let t = origin + PULSE_LEAD_IN_MS + beatMs(actForBeat(0).bpm);
  for (let i = 1; i <= beat; i++) t += beatMs(actForBeat(i).bpm);
  return t;
}

/** When beat `beat` can be judged on the unpushed schedule: the click plus on-beat tolerance and arrival grace. */
export function beatDeadlineFor(origin: number, beat: number): number {
  return clickAtFor(origin, beat) + BEAT_TOLERANCE_MS + PULSE_RESOLVE_GRACE_MS;
}

function tapFor(events: RoomEvent[], beat: number, seat: Seat, deadline: number, startSeq = -1): number | null {
  for (const e of events) {
    if (e.type !== 'move' || e.seat !== seat || e.seq <= startSeq) continue;
    const p = objectPayload(e.payload);
    if (!p || p.kind !== 'tap' || p.beat !== beat || !exactKeys(p, ['beat', 'kind', 'tappedAt'])) continue;
    const tappedAt = typeof p.tappedAt === 'number' && Number.isFinite(p.tappedAt) ? p.tappedAt : null;
    if (tappedAt === null) continue;
    if (!Number.isFinite(e.at) || e.at > deadline) continue;
    // Bounded claim: far-off claims are junk; near claims are CLAMPED to
    // the arrival window, so latency still counts but forgery cannot
    // move a tap more than TAP_CLAIM_BACK_MS (fix300 #18).
    if (tappedAt < e.at - 1000 || tappedAt > e.at + 1000) continue;
    return clampTapClaim(tappedAt, e.at);
  }
  return null;
}

/**
 * The first admissible push for beat `beat` in seq order, or null: the push window must have been open on beat
 * `beat - 1` (windowOpen), it must target this beat, and it must have reached the store by the UNPUSHED
 * deadline of the beat — the deadline the beat would have closed at full tempo. A push that misses that
 * moment can never make the beat fast, so admissibility is judged against the schedule the beat would have had
 * without it (and not retroactively against the faster deadline a landed push creates).
 */
function pushFor(events: RoomEvent[], beat: number, windowOpen: boolean, unpushedDeadline: number, startSeq = -1): boolean {
  // windowOpen = the window was open when the push could have been armed:
  // streak >= 3 entering the PREVIOUS beat (when the surface sends it) or
  // entering this beat. Judging only the entering streak voided an accepted
  // push whenever the pending beat slipped and reset the streak to 0.
  if (beat === 0) return false; // beat 0 is never pushed
  if (!windowOpen) return false;
  for (const e of events) {
    if (e.type !== 'move' || (e.seat !== 'a' && e.seat !== 'b') || e.seq <= startSeq) continue;
    const p = objectPayload(e.payload);
    if (!p || p.kind !== 'push' || p.beat !== beat || !exactKeys(p, ['kind', 'beat'])) continue;
    if (!Number.isFinite(e.at) || e.at > unpushedDeadline) continue;
    return true; // first admissible push by seq wins; later pushes are ignored
  }
  return false;
}

function introView(): PulseRoomView {
  return {
    phase: 'intro',
    beat: 0,
    origin: null,
    clickAt: null,
    phaseOf: 0,
    streak: 0,
    best: 0,
    slips: 0,
    won: false,
    abandoned: false,
    absent: null,
    history: [],
    lastVerdict: null,
    act: actForBeat(0),
    myTap: false,
    partnerTapped: false,
    taps: { a: false, b: false },
    beatLeftMs: 0,
    needStart: true,
    ended: false,
    line: '',
    pushWindow: false,
    pushUsed: false,
    pushed: false,
    closingBeat: null,
    closingClickAt: null,
    closingMyTap: false,
    ready: { a: false, b: false },
    bothReady: false,
  };
}

export function projectPulse(events: RoomEvent[], seat: Seat, now: number): PulseRoomView {
  const ordered = orderedEvents(events);
  const ready = { a: false, b: false };
  for (const e of ordered) {
    if (e.type !== 'move' || (e.seat !== 'a' && e.seat !== 'b')) continue;
    const p = objectPayload(e.payload);
    if (p?.kind === 'start') break; // handshake only counts before the start
    if (p?.kind === 'ready' && exactKeys(p, ['kind'])) ready[e.seat] = true;
  }

  let origin: number | null = null;
  let startSeq = -1;
  for (const e of ordered) {
    if (e.type !== 'move' || (e.seat !== 'a' && e.seat !== 'b')) continue;
    const p = objectPayload(e.payload);
    if (!p || p.kind !== 'start' || !exactKeys(p, ['kind'])) continue;
    if (!Number.isFinite(e.at)) continue;
    origin = e.at; // first start by seq wins; a later start cannot move the origin
    startSeq = e.seq;
    break;
  }
  if (origin === null) return { ...introView(), ready, bothReady: ready.a && ready.b };

  let streak = 0;
  let best = 0;
  let slips = 0;
  let history: BeatRecord[] = [];
  let lastVerdict: Verdict | null = null;
  let won = false;
  let abandoned = false;
  let absent: Seat | null = null;
  let ended = false;
  let pushUsed = false; // one push per run
  const missStreak: Record<Seat, number> = { a: 0, b: 0 };
  const otherTappedDuring: Record<Seat, boolean> = { a: false, b: false };

  let phase: 'run' | 'result' = 'run';
  let beat = 0;
  let clickAt: number | null = null;
  let deadline: number | null = null;
  let liveA: number | null = null;
  let liveB: number | null = null;
  let livePushed = false; // the pending beat is a pushed one
  let closingBeat: number | null = null;
  let closingClickAt: number | null = null;
  let closingTapA: number | null = null;
  let closingTapB: number | null = null;

  let prevClick = origin + PULSE_LEAD_IN_MS; // count-in, then beat intervals (see PULSE_LEAD_IN_MS)
  let prevEnteringStreak = 0; // streak entering beat n-1 — when a push on beat n is armed

  for (let n = 0; n < MAX_BEATS; n++) {
    const baseInterval = beatMs(actForBeat(n).bpm);
    // The unpushed schedule, beat for beat: this deadline is the moment beat n would close at full tempo, and
    // it is the yardstick for whether a push on beat n lands in time to make it fast.
    const unpushedClick = prevClick + baseInterval;
    const unpushedDeadline = unpushedClick + BEAT_TOLERANCE_MS + PULSE_RESOLVE_GRACE_MS;
    const enteringStreak = streak;
    const pushed = pushFor(
      ordered, n, (enteringStreak >= 3 || prevEnteringStreak >= 3) && !pushUsed, unpushedDeadline, startSeq,
    );
    if (pushed) pushUsed = true;
    // Beat n's click = previous click + beatMs * (n was pushed ? PUSH_INTERVAL_MULT : 1).
    const click = pushed ? prevClick + baseInterval * PUSH_INTERVAL_MULT : unpushedClick;
    const deadlineN = click + BEAT_TOLERANCE_MS + PULSE_RESOLVE_GRACE_MS;
    const tapA = tapFor(ordered, n, 'a', deadlineN, startSeq);
    const tapB = tapFor(ordered, n, 'b', deadlineN, startSeq);

    beat = n;
    clickAt = click;
    deadline = deadlineN;

    if (now < deadlineN) {
      // Input advances at click+tolerance, not at the resolve deadline
      // (click+tolerance+grace): at act 3 a pushed interval is 328ms, shorter
      // than the 390ms resolve delay, so waiting for the deadline left the
      // next click already past before its beat could even be tapped. The
      // closing beat keeps its arrival grace for scoring (a late on-beat tap
      // still counts, see validatePulseEvent) while the surface moves on.
      // At most one beat can be closing: the shortest interval (328ms)
      // still exceeds the grace (300ms).
      // Input advances past a closing beat only when that beat cannot
      // end the run (fix300 #88): a tap accepted for beat n+1 was
      // discarded when beat n's resolution ended the run — history
      // showed only beat n. When it could end, input stays on the
      // closing beat until its deadline (the next click's tolerance
      // window still leaves room to tap it after).
      const couldEnd =
        streak + (pushed ? PUSH_STREAK_GAIN : 1) >= GOAL_STREAK ||
        slips + (pushed ? PUSH_SLIP_COST : 1) >= MAX_SLIPS ||
        missStreak.a >= 1 || missStreak.b >= 1;
      if (now >= click + BEAT_TOLERANCE_MS && n + 1 < MAX_BEATS && !couldEnd) {
        closingBeat = n;
        closingClickAt = click;
        closingTapA = tapA;
        closingTapB = tapB;
        prevClick = click;
        prevEnteringStreak = enteringStreak;
        continue;
      }
      phase = 'run';
      liveA = tapA;
      liveB = tapB;
      livePushed = pushed;
      break;
    }

    for (const s of ['a', 'b'] as Seat[]) {
      const tapped = s === 'a' ? tapA !== null : tapB !== null;
      const otherTapped = s === 'a' ? tapB !== null : tapA !== null;
      if (tapped) {
        missStreak[s] = 0;
        otherTappedDuring[s] = false;
      } else {
        missStreak[s] += 1;
        if (otherTapped) otherTappedDuring[s] = true;
      }
    }
    const abandonSeat: Seat | null =
      missStreak.a >= 2 && otherTappedDuring.a ? 'a' : missStreak.b >= 2 && otherTappedDuring.b ? 'b' : null;

    if (abandonSeat) {
      abandoned = true;
      absent = abandonSeat;
      ended = true;
      phase = 'result';
      liveA = null;
      liveB = null;
      livePushed = false;
      break;
    }

    const verdict = judgeBeat(click, tapA, tapB);
    const record: BeatRecord = {
      index: n,
      verdict,
      a: tapA === null ? null : Math.round(tapA - click),
      b: tapB === null ? null : Math.round(tapB - click),
    };
    history = [...history, record];
    if (verdict === 'together') {
      // Score the beat after a push by the pushed rule: +2 instead of +1; the streak accumulates.
      streak += pushed ? PUSH_STREAK_GAIN : 1;
      best = Math.max(best, streak);
    } else {
      streak = 0;
      // A pushed beat that is not together costs PUSH_SLIP_COST — including a skipped one: a double-or-nothing
      // bet that nobody taps still loses the double, so the penalty attaches (mirrors the reducer exactly).
      if (pushed) slips += PUSH_SLIP_COST;
      else if (verdict === 'slip') slips += 1;
    }
    lastVerdict = verdict;
    won = streak >= GOAL_STREAK;
    const lost = slips >= MAX_SLIPS;
    ended = won || lost || n + 1 >= MAX_BEATS;
    liveA = null;
    liveB = null;
    livePushed = false;
    if (ended) {
      phase = 'result';
      break;
    }
    prevClick = click;
    prevEnteringStreak = enteringStreak;
  }

  const act = actForBeat(beat);
  // The ring measures against the pending beat's REAL interval: a pushed beat runs PUSH_INTERVAL_MULT shorter.
  const span = Math.max(1, beatMs(act.bpm) * (livePushed ? PUSH_INTERVAL_MULT : 1));
  const phaseOf =
    phase === 'run' && clickAt !== null ? Math.max(0, Math.min(1, (now - (clickAt - span)) / span)) : 0;
  const myLive = phase === 'run' ? (seat === 'a' ? liveA : liveB) : null;
  const otherLive = phase === 'run' ? (seat === 'a' ? liveB : liveA) : null;
  const runTaps = {
    a: phase === 'run' && liveA !== null,
    b: phase === 'run' && liveB !== null,
  };
  // A push armed on the NEXT beat (sent during this one) already spends the
  // run's one push: surface it as used so neither phone offers a second.
  const armedPush =
    phase === 'run' &&
    !pushUsed &&
    ordered.some((e) => {
      if (e.type !== 'move' || (e.seat !== 'a' && e.seat !== 'b') || e.seq <= startSeq) return false;
      const p = objectPayload(e.payload);
      return Boolean(p && p.kind === 'push' && p.beat === beat + 1 && exactKeys(p, ['kind', 'beat']));
    });
  const pushUsedView = pushUsed || armedPush;
  // While a beat is closing its verdict is unsettled, so the streak the
  // window would be judged on is not final: offer the push only once it
  // resolves (still during the pending beat — the deadline lands before
  // the pending click at every unpushed tempo, and the push targets the
  // beat after, so no opportunity is lost).
  const pushWindow =
    phase === 'run' && closingBeat === null && streak >= 3 && !pushUsedView &&
    !(runTaps.a && runTaps.b); // both taps in = outcome known; no betting after (#92)

  return {
    phase,
    beat,
    origin,
    clickAt,
    phaseOf,
    streak,
    best,
    slips,
    won,
    abandoned,
    absent,
    history,
    lastVerdict,
    act,
    myTap: myLive !== null,
    partnerTapped: otherLive !== null,
    taps: runTaps,
    beatLeftMs: phase === 'run' && deadline !== null ? Math.max(0, deadline - now) : 0,
    needStart: false,
    ended,
    line: closingLine({ won, best, beatIndex: beat } as PulseState),
    pushWindow,
    pushUsed: pushUsedView,
    pushed: livePushed,
    closingBeat: phase === 'run' ? closingBeat : null,
    closingClickAt: phase === 'run' ? closingClickAt : null,
    closingMyTap: phase === 'run' && (seat === 'a' ? closingTapA : closingTapB) !== null,
    ready,
    bothReady: ready.a && ready.b,
  };
}


/** Store-side check: first start wins; tap only the pending beat/seat; push only the next beat in an open window. */
export function validatePulseEvent(events: RoomEvent[], candidate: RoomEvent): boolean {
  if (candidate.type !== 'move' || (candidate.seat !== 'a' && candidate.seat !== 'b')) return false;
  const p = objectPayload(candidate.payload);
  if (!p) return false;
  const view = projectPulse(events, candidate.seat, candidate.at);
  if (p.kind === 'ready') return exactKeys(p, ['kind']) && view.phase === 'intro' && !view.ready[candidate.seat];
  if (p.kind === 'start') return exactKeys(p, ['kind']) && view.phase === 'intro' && view.needStart && view.bothReady;
  if (view.phase !== 'run') return false;
  if (p.kind === 'tap') {
    if (!exactKeys(p, ['beat', 'kind', 'tappedAt']) || typeof p.tappedAt !== 'number') return false;
    // The pending beat, or the closing beat whose arrival grace is still
    // running (input advanced at click+tolerance; its late on-beat tap
    // must still land or the grace would be a lie).
    const closing = p.beat === view.closingBeat && view.closingClickAt !== null;
    if (closing ? view.closingMyTap : p.beat !== view.beat || view.myTap) return false;
    const ordered = orderedEvents([...events, candidate]);
    const start = ordered.find((e) => e.type === 'move' && objectPayload(e.payload)?.kind === 'start');
    const clickAt = closing ? view.closingClickAt : view.clickAt;
    if (!start || clickAt === null) return false;
    const deadline = clickAt + BEAT_TOLERANCE_MS + PULSE_RESOLVE_GRACE_MS;
    return tapFor(ordered, p.beat as number, candidate.seat, deadline, start.seq) ===
      clampTapClaim(p.tappedAt, candidate.at);
  }
  if (p.kind === 'push') {
    if (!exactKeys(p, ['kind', 'beat']) || p.beat !== view.beat + 1 || !view.pushWindow || view.pushUsed) return false;
    // One push per run, enforced at the store: a second push for the same
    // target beat (either seat, all window long) is refused, not logged.
    // view.pushUsed already reflects an armed push; this is belt and braces
    // against a push event the projection has not applied yet.
    const ordered = orderedEvents(events);
    const start = ordered.find((e) => e.type === 'move' && objectPayload(e.payload)?.kind === 'start');
    const dup = ordered.some((e) => {
      if (e.type !== 'move' || (e.seat !== 'a' && e.seat !== 'b')) return false;
      if (start && e.seq <= start.seq) return false;
      const q = objectPayload(e.payload);
      return Boolean(q && q.kind === 'push' && q.beat === p.beat && exactKeys(q, ['kind', 'beat']));
    });
    return !dup;
  }
  return false;
}
