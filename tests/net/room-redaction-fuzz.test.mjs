/**
 * Room redaction fuzz — the wire-level privacy property over seeded random rooms.
 *
 * Decision #42 follow-up. The unit pins in room.test.mjs check single scenarios; this file drives
 * the redaction contract over random event sequences (seat claims, moves, secrets, reveals,
 * resets, state snapshots, rejected/forged appends, idempotent adopt):
 *
 *   - for every seat, viewFor(room, seat) replaces every OTHER seat's secret payload with
 *     REDACTED unless a reveal from that seat landed AFTER that secret in the current
 *     reset-round AND names that secret's round (a no-round reveal opens only no-round
 *     secrets — it used to wildcard-publish every round secret; a reveal never
 *     publishes the seat's future secrets), and the secret
 *     token never appears anywhere in the serialized view or in watch();
 *   - a seat's own secrets stay visible to it in full;
 *   - only the authoring seat may reveal itself (a partner cannot unlock the other seat's
 *     secrets), and only when it has a secret in the current round;
 *   - a reset clears reveals for good: pre-reset secrets stay tombstones even after a later
 *     reveal in the new round, and pre-reset `reveal` events (which carry the old secret's
 *     payload: Signal target, Hot & Cold point, Blind Draw stroke) are withheld from the
 *     other seat too — in the view, in watch(), and in any since(view, 0) catch-up scan;
 *   - views are copies: viewFor never mutates the room, log, or payloads;
 *   - append outcome contract: accepted events bump version/log by one, refused events leave
 *     the room object and bytes untouched;
 *   - adopt() accepts a REDACTED reveal tombstone as an authorization-neutral log envelope:
 *     it never adds to revealedSeats and never publishes a current-round secret;
 *   - hidden secrets keep only their envelope (seq/seat/type/at) so the UI can still say
 *     "they have chosen".
 *
 * Deterministic: mulberry32 seeded per run; a failure names the seed, step and invariant.
 * Run: node --experimental-strip-types --no-warnings tests/net/room-redaction-fuzz.test.mjs
 */
import {
  createRoom,
  join,
  appendAt,
  adopt,
  viewFor,
  watch,
  since,
  REDACTED,
} from '../../src/lib/net/room.ts';
import { revealTarget } from '../../src/lib/net/games/signal-room.ts';
import { endRound } from '../../src/lib/net/games/hot-cold-room.ts';
import { judgeCopy } from '../../src/lib/net/games/blind-draw-room.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else {
    fail++;
    console.log(`  FAIL ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  }
};

const A = 'device-a';
const B = 'device-b';
const OTHER = { a: 'b', b: 'a' };
const SEATS = ['a', 'b'];

/** Deterministic PRNG (mulberry32): the same seed always replays the same room. */
function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

const seatedRoom = (code) => join(join(createRoom(code, 'fuzz'), 'a', A).room, 'b', B).room;
const sorted = (xs) => [...xs].sort();
const json = (x) => JSON.stringify(x);

// ---- pinned edges: the three claims the fuzz oracle depends on --------------------------------

// Only the authoring seat may reveal its own seat's secrets.
{
  let room = seatedRoom('RF01');
  room = appendAt(room, 'a', 'secret', { token: 'PIN-A-SECRET-1' }, 1, A).room;
  const before = json(room);
  const out = appendAt(room, 'b', 'reveal', { seat: 'a' }, 2, B);
  check('a partner cannot reveal the other seat', !out.ok, out);
  check('the refused cross-seat reveal leaves the room bytes untouched', json(room) === before);
  const vb = viewFor(room, 'b');
  check(
    'the partner view stays redacted after a refused cross-seat reveal',
    !json(vb).includes('PIN-A-SECRET-1') && vb.log[0].payload === REDACTED,
    vb.log[0].payload,
  );
}

// A reveal needs a secret in the current round; a reset makes the old round unrevealable.
{
  let room = seatedRoom('RF02');
  room = appendAt(room, 'a', 'secret', { token: 'PIN-PRE-RESET' }, 1, A).room;
  const rev = appendAt(room, 'a', 'reveal', { seat: 'a' }, 2, A);
  check('the author may reveal its own current-round secret', rev.ok, rev);
  if (rev.ok) {
    room = rev.room;
    check('a valid reveal publishes the secret to the partner', json(viewFor(room, 'b')).includes('PIN-PRE-RESET'));
    check('the real log keeps the payload after the view is redacted', room.log[0].payload.token === 'PIN-PRE-RESET');
  }
  room = appendAt(room, 'b', 'reset', {}, 3, B).room;
  const stale = appendAt(room, 'a', 'reveal', { seat: 'a' }, 4, A);
  check('a reveal with no secret in the current round is refused', !stale.ok && /no secret/.test(stale.reason ?? ''), stale);
  check('the reset re-redacts the revealed pre-reset secret', json(viewFor(room, 'b')).includes(REDACTED) && !json(viewFor(room, 'b')).includes('PIN-PRE-RESET'));
  room = appendAt(room, 'a', 'secret', { token: 'PIN-POST-RESET' }, 5, A).room;
  const fresh = appendAt(room, 'a', 'reveal', { seat: 'a' }, 6, A);
  check('a new-round secret can be revealed after a reset', fresh.ok, fresh);
  if (fresh.ok) {
    room = fresh.room;
    const vb = viewFor(room, 'b');
    const dump = json(vb);
    check('the new-round reveal publishes the new secret', dump.includes('PIN-POST-RESET') && vb.log[3].payload?.token === 'PIN-POST-RESET', vb.log[3]);
    check('the new-round reveal does NOT resurrect the pre-reset secret', !dump.includes('PIN-PRE-RESET') && vb.log[0].payload === REDACTED, vb.log[0]);
    check('the author still sees its own pre-reset secret', viewFor(room, 'a').log[0].payload.token === 'PIN-PRE-RESET');
  }
}

// Real reveal payloads carry the secret: Signal {seat, round, target}, Hot & Cold {seat, round, point},
// Blind Draw {seat, round, stroke}. A pre-reset reveal must not hand the old payload back to the partner.
{
  let room = seatedRoom('RF03');
  const target = { heat: 7, spice: 4, crunch: 2 };
  room = appendAt(room, 'a', 'secret', { round: 0, target }, 1, A).room;
  const rev = revealTarget('a', 0, target);
  const out = appendAt(room, 'a', rev.type, rev.payload, 2, A);
  check('a signal reveal publishes the target to the partner', out.ok && json(viewFor(out.room, 'b')).includes('"heat":7'), out);
  room = out.room;
  const partnerNow = viewFor(room, 'b');
  check(
    'current-round reveal payload is visible to the partner',
    partnerNow.log[1].payload?.target?.heat === 7 && json(since(partnerNow, 0)).includes('"heat":7'),
    partnerNow.log[1].payload,
  );
  room = appendAt(room, 'b', 'reset', {}, 3, B).room;
  const after = viewFor(room, 'b');
  const afterDump = json(after);
  check('after reset the old secret is redacted for the partner', after.log[0].payload === REDACTED, after.log[0].payload);
  check('after reset the old reveal payload is redacted for the partner', after.log[1].payload === REDACTED, after.log[1].payload);
  check('after reset the partner view has no old token', !afterDump.includes('"heat":7'));
  check('after reset the partner catch-up scan has no old token', !json(since(after, 0)).includes('"heat":7'));
  const auth = viewFor(room, 'a');
  check(
    'the author keeps its own secret and reveal payload after reset',
    auth.log[0].payload?.target?.heat === 7 && auth.log[1].payload?.target?.heat === 7,
    auth.log.map((e) => e.payload),
  );
  const target2 = { heat: 1, spice: 9, crunch: 5 };
  room = appendAt(room, 'a', 'secret', { round: 1, target: target2 }, 4, A).room;
  const rev2 = revealTarget('a', 1, target2);
  const out2 = appendAt(room, 'a', rev2.type, rev2.payload, 5, A);
  check('new-round reveal is accepted after reset', out2.ok, out2);
  if (out2.ok) {
    room = out2.room;
    const vb2 = viewFor(room, 'b');
    const dump2 = json(vb2);
    check('new-round reveal publishes the new payload after reset', dump2.includes('"spice":9') && vb2.log[4].payload?.target?.spice === 9, vb2.log[4].payload);
    check('new-round reveal does NOT resurrect the pre-reset payload', !dump2.includes('"heat":7') && vb2.log[0].payload === REDACTED && vb2.log[1].payload === REDACTED);
    const catch2 = json(since(vb2, 0));
    check('catch-up after reset has only the new payload', !catch2.includes('"heat":7') && catch2.includes('"spice":9'));
  }
}

// Hot & Cold: endRound's reveal {seat, round, point} carries the hider's spot.
{
  let room = seatedRoom('RF04');
  const point = { x: 0.123456, y: 0.654321 };
  room = appendAt(room, 'a', 'secret', { round: 0, point }, 1, A).room;
  const rev = endRound(0, point);
  const out = appendAt(room, 'a', rev.type, rev.payload, 2, A);
  check('a hot-cold endRound reveals the spot to the partner', out.ok && viewFor(out.room, 'b').log[1].payload?.point?.x === 0.123456, out);
  room = out.ok ? out.room : room;
  room = appendAt(room, 'b', 'reset', {}, 3, B).room;
  const vb = viewFor(room, 'b');
  check(
    'hot-cold reset withholds the old reveal payload from the partner',
    vb.log[1].payload === REDACTED && !json(since(vb, 0)).includes('0.123456'),
    vb.log[1].payload,
  );
  check('hot-cold author still sees its own reveal payload after reset', viewFor(room, 'a').log[1].payload?.point?.x === 0.123456);
}

// Blind Draw: judgeCopy's reveal {seat, round, stroke} carries the drawer's stroke.
{
  let room = seatedRoom('RF05');
  const stroke = [{ x: 0.111, y: 0.222 }, { x: 0.333, y: 0.444 }];
  room = appendAt(room, 'a', 'secret', { round: 0, stroke }, 1, A).room;
  const judged = judgeCopy(0, 'close', stroke);
  let ok = true;
  for (const x of judged) {
    const o = appendAt(room, 'a', x.type, x.payload, 2, A);
    if (!o.ok) ok = false;
    else room = o.room;
  }
  check('blind-draw judgeCopy publishes the stroke to the partner', ok && json(viewFor(room, 'b')).includes('0.111'), judged);
  room = appendAt(room, 'b', 'reset', {}, 3, B).room;
  const vb = viewFor(room, 'b');
  check(
    'blind-draw reset withholds the old reveal payload from the partner',
    vb.log[2].payload === REDACTED && !json(since(vb, 0)).includes('0.111'),
    vb.log[2].payload,
  );
  check('blind-draw author still sees its own reveal payload after reset', json(viewFor(room, 'a').log[2].payload).includes('0.111'));
}

// Forged tombstone in adopt(): a REDACTED reveal must never authorize publication of a live secret.
{
  let room = seatedRoom('RF06');
  room = appendAt(room, 'a', 'secret', { token: 'PIN-FORGED-TOMBSTONE' }, 1, A).room;
  const forged = adopt(room, [{ seq: room.log.length, seat: 'a', type: 'reveal', payload: REDACTED, at: 2 }], A);
  check('a forged tombstoned reveal is adopted as an envelope event', forged.ok, forged);
  const merged = forged.ok ? forged.room : room;
  check('a forged tombstoned reveal does not mark the seat revealed', merged.revealedSeats.length === 0, merged.revealedSeats);
  check('a forged tombstoned reveal keeps the current-round secret hidden from the partner', !json(viewFor(merged, 'b')).includes('PIN-FORGED-TOMBSTONE'));
  check('a forged tombstoned reveal stays REDACTED in the partner view', viewFor(merged, 'b').log[1].payload === REDACTED, viewFor(merged, 'b').log[1].payload);
  check('catch-up since(view,0) after a forged tombstone carries no secret', !json(since(viewFor(merged, 'b'), 0)).includes('PIN-FORGED-TOMBSTONE'));
  check('watch() after a forged tombstone carries no secret', !json(watch(merged, 'b', 0)).includes('PIN-FORGED-TOMBSTONE'));
  const live = adopt(merged, [{ seq: merged.log.length, seat: 'a', type: 'reveal', payload: { seat: 'a' }, at: 3 }], A);
  check('a live reveal after a forged tombstone still publishes the secret', live.ok && json(viewFor(live.room, 'b')).includes('PIN-FORGED-TOMBSTONE'), live);
}

// ---- fuzz: seeded random rooms ----------------------------------------------------------------
const SEEDS = 30;
const STEPS = 40;
const coverage = {
  secrets: 0,
  hidden: 0,
  own: 0,
  revealed: 0,
  resets: 0,
  reveals: 0,
  revealsAfterResetWithOldSecret: 0,
  revealPayloads: 0,
  revealPayloadVisible: 0,
  revealPayloadHidden: 0,
  joins: 0,
  forged: 0,
  adopts: 0,
};

for (let seed = 1; seed <= SEEDS; seed++) {
  const rnd = prng(seed * 7919 + 13);
  let room = seatedRoom('FZ' + String(seed).padStart(2, '0'));
  const v = { outcome: [], model: [], leak: [], own: [], revealed: [], shape: [], mutation: [] };
  // Independent model of the room's privacy state, built only from accepted events.
  const tokens = []; // { index, seat, token }
  const tokenByIndex = new Map();
  const revealTokens = []; // { index, seat, token } — payload-carrying reveals only
  const revealTokenByIndex = new Map();
  const revealed = new Set(); // seats validly revealed in the current round (revealedSeats model)
  const revealRecords = []; // { index, seat, round } of accepted reveals, for per-secret visibility
  const secretVisible = (rec) =>
    rec.index > roundBoundary &&
    revealRecords.some((r) => r.seat === rec.seat && r.index > rec.index && r.index > roundBoundary && r.round === rec.round);
  let roundBoundary = -1; // index of the last reset marker; secrets with index > this are current-round
  let tokenCounter = 0;
  let roundNumber = 0;

  const newToken = (seat) => {
    tokenCounter++;
    return `SEC-${seed}-${seat}-${String(tokenCounter).padStart(3, '0')}`;
  };

  for (let step = 0; step < STEPS; step++) {
    const beforeRoom = room;
    const beforeJson = json(room);
    const beforeLen = room.log.length;
    const beforeVer = room.version;
    const r = rnd();
    let accepted = false;
    let out = null;

    if (r < 0.05) {
      // seat claims / reclaim attempts never change a fully seated room
      const seat = SEATS[Math.floor(rnd() * 2)];
      const kind = rnd();
      if (kind < 0.4) {
        const res = join(room, seat, seat === 'a' ? A : B);
        if (!res.ok || res.room !== room) v.outcome.push(`step ${step}: reclaim own seat should be a no-op ok`);
        coverage.joins++;
      } else {
        const res = join(room, seat, rnd() < 0.5 ? 'device-intruder' : seat === 'a' ? B : A);
        if (res.ok) v.outcome.push(`step ${step}: an unauthorised join for seat ${seat} was accepted`);
        coverage.joins++;
      }
    } else if (r < 0.28) {
      // public move
      const seat = SEATS[Math.floor(rnd() * 2)];
      out = appendAt(room, seat, 'move', { move: `PUB-${seed}-${step}` }, step, seat === 'a' ? A : B);
      if (!out.ok) v.outcome.push(`step ${step}: move by ${seat} was refused: ${out.reason}`);
      else accepted = true;
    } else if (r < 0.55) {
      // secret with a unique, nested token
      const seat = SEATS[Math.floor(rnd() * 2)];
      const token = newToken(seat);
      out = appendAt(room, seat, 'secret', { round: roundNumber, token, nested: { token } }, step, seat === 'a' ? A : B);
      if (!out.ok) v.outcome.push(`step ${step}: secret by ${seat} was refused: ${out.reason}`);
      else {
        accepted = true;
        const index = out.room.log.length - 1;
        const rec = { index, seat, token, round: roundNumber };
        tokens.push(rec);
        tokenByIndex.set(index, rec);
        coverage.secrets++;
      }
    } else if (r < 0.70) {
      // a reveal by the seat that emitted the secret (the only legal reveal).
      // 70% carry the real reveal shape and copy the round's secret token into the payload.
      const seat = SEATS[Math.floor(rnd() * 2)];
      const latest = [...tokens].reverse().find((t) => t.seat === seat && t.index > roundBoundary);
      const hasCurrent = Boolean(latest);
      const payload = hasCurrent && rnd() < 0.7
        ? { seat, round: roundNumber, target: { token: latest.token, nested: { token: latest.token } } }
        : { seat };
      out = appendAt(room, seat, 'reveal', payload, step, seat === 'a' ? A : B);
      if (out.ok !== hasCurrent) {
        v.outcome.push(`step ${step}: reveal by ${seat} expected ok=${hasCurrent}, got ok=${out.ok}${out.ok ? '' : ` (${out.reason})`}`);
      }
      if (out.ok) {
        accepted = true;
        revealed.add(seat);
        revealRecords.push({ index: out.room.log.length - 1, seat, round: typeof payload.round === 'number' ? payload.round : null });
        coverage.reveals++;
        if (payload.target) {
          const index = out.room.log.length - 1;
          const rec = { index, seat, token: latest.token };
          revealTokens.push(rec);
          revealTokenByIndex.set(index, rec);
          coverage.revealPayloads++;
        }
        if (tokens.some((t) => t.seat === seat && t.index <= roundBoundary)) coverage.revealsAfterResetWithOldSecret++;
      }
    } else if (r < 0.80) {
      // a reveal sent by the OTHER seat targeting the authoring seat must be refused
      const sender = SEATS[Math.floor(rnd() * 2)];
      const target = OTHER[sender];
      const hasSecret = tokens.some((t) => t.seat === target);
      out = appendAt(room, sender, 'reveal', { seat: target }, step, sender === 'a' ? A : B);
      if (hasSecret && out.ok) {
        v.outcome.push(`step ${step}: seat ${sender} revealed seat ${target} (cross-seat reveal accepted)`);
        // keep simulating from the server's actual state so later invariants still get checked
        accepted = true;
        revealed.add(target);
        revealRecords.push({ index: out.room.log.length - 1, seat: target, round: null });
      } else if (!out.ok) {
        if (out.room !== undefined) v.outcome.push(`step ${step}: refused outcome must not carry a room`);
      }
      if (!out.ok && hasSecret) coverage.forged++;
    } else if (r < 0.90) {
      // reset: clears reveals, starts a new round boundary
      const seat = SEATS[Math.floor(rnd() * 2)];
      out = appendAt(room, seat, 'reset', {}, step, seat === 'a' ? A : B);
      if (!out.ok) v.outcome.push(`step ${step}: reset by ${seat} was refused: ${out.reason}`);
      else {
        accepted = true;
        revealed.clear();
        roundBoundary = out.room.log.length - 1;
        roundNumber++;
        coverage.resets++;
        if (out.room.revealedSeats.length !== 0 || out.room.turn !== null) {
          v.model.push(`step ${step}: reset did not clear revealedSeats/turn`);
        }
      }
    } else if (r < 0.95) {
      // authoritative state snapshot (does not change turn/turn stays null)
      const seat = SEATS[Math.floor(rnd() * 2)];
      out = appendAt(room, seat, 'state', { note: `STATE-${seed}-${step}` }, step, seat === 'a' ? A : B);
      if (!out.ok) v.outcome.push(`step ${step}: state by ${seat} was refused: ${out.reason}`);
      else accepted = true;
    } else if (r < 0.98) {
      // forged append: sender does not hold the claimed seat
      const seat = SEATS[Math.floor(rnd() * 2)];
      out = appendAt(room, seat, 'move', { move: `FORGED-${seed}-${step}` }, step, seat === 'a' ? B : A);
      if (out.ok) v.outcome.push(`step ${step}: forged move for seat ${seat} was accepted`);
      coverage.forged++;
    } else if (room.log.length > 0) {
      // idempotent replay: re-adopting an existing event changes nothing
      const ev = room.log[Math.floor(rnd() * room.log.length)];
      const res = adopt(room, [ev], ev.seat === 'a' ? A : B);
      if (!res.ok || res.room.log.length !== beforeLen || res.room.version !== beforeVer) {
        v.outcome.push(`step ${step}: adopting an already-known seq should be a no-op`);
      }
      coverage.adopts++;
    }

    if (accepted && out && out.ok) {
      if (out.room.log.length !== beforeLen + 1 || out.room.version !== beforeVer + 1) {
        v.outcome.push(`step ${step}: accepted event did not bump log/version by exactly one`);
      }
      room = out.room;
    } else if (!accepted) {
      if (room !== beforeRoom) v.outcome.push(`step ${step}: refused/no-op path replaced the room object`);
      if (json(room) !== beforeJson) v.outcome.push(`step ${step}: refused/no-op path mutated the room`);
    }

    // the independent revealed-seat model must match the room
    if (sorted(room.revealedSeats).join() !== sorted(revealed).join()) {
      v.model.push(`step ${step}: room.revealedSeats=${json(room.revealedSeats)} model=${json(sorted(revealed))}`);
    }

    deepFreeze(room);
    const snapshot = json(room);

    for (const seat of SEATS) {
      const view = viewFor(room, seat);
      if (view === room) v.shape.push(`step ${step}: viewFor returned the same room object for ${seat}`);
      if (view.log === room.log) v.shape.push(`step ${step}: viewFor reused the room log array for ${seat}`);
      if (view.log.length !== room.log.length) v.shape.push(`step ${step}: view log length changed for ${seat}`);
      if (view.code !== room.code || view.game !== room.game || view.version !== room.version) {
        v.shape.push(`step ${step}: view header fields changed for ${seat}`);
      }
      if (json(view.seats) !== json(room.seats)) v.shape.push(`step ${step}: view seats changed for ${seat}`);
      const dump = json(view);

      for (let i = 0; i < room.log.length; i++) {
        const ev = room.log[i];
        const ve = view.log[i];
        if (!ve || ve.seq !== ev.seq || ve.seat !== ev.seat || ve.type !== ev.type || ve.at !== ev.at) {
          v.shape.push(`step ${step}: envelope mismatch at ${i} for ${seat}`);
          continue;
        }
        if (ev.type === 'reveal') {
          const own = ev.seat === seat;
          const rp = revealTokenByIndex.get(i);
          if (own) {
            if (json(ve.payload) !== json(ev.payload)) v.shape.push(`step ${step}: seat ${seat} lost its own reveal payload at ${i}`);
          } else if (i <= roundBoundary) {
            // a pre-reset reveal carries a secret the reset made unrevealable: tombstone for the partner
            if (ve.payload !== REDACTED) v.leak.push(`step ${step}: seat ${seat} got pre-reset reveal payload for ${ev.seat} at ${i}`);
            if (rp) {
              coverage.revealPayloadHidden++;
              if (dump.includes(rp.token)) v.leak.push(`step ${step}: LEAK — seat ${seat} view contains pre-reset reveal token at ${i}`);
            }
          } else {
            // current-round reveal: the payoff moment, published in full
            if (json(ve.payload) !== json(ev.payload)) v.shape.push(`step ${step}: seat ${seat} cannot see current-round reveal payload of ${ev.seat} at ${i}`);
            if (rp) {
              coverage.revealPayloadVisible++;
              if (!dump.includes(rp.token)) v.revealed.push(`step ${step}: seat ${seat} missing current-round reveal token of ${ev.seat} at ${i}`);
            }
          }
          continue;
        }
        if (ev.type !== 'secret') {
          if (json(ve.payload) !== json(ev.payload)) v.shape.push(`step ${step}: non-secret payload changed at ${i} for ${seat}`);
          continue;
        }
        const rec = tokenByIndex.get(i);
        if (!rec) {
          v.shape.push(`step ${step}: model has no token for secret at ${i}`);
          continue;
        }
        const own = ev.seat === seat;
        const visibleToOther = secretVisible(rec);
        if (own) {
          coverage.own++;
          if (json(ve.payload) !== json(ev.payload)) v.own.push(`step ${step}: seat ${seat} lost its own payload at ${i}`);
          if (!json(ve).includes(rec.token)) v.own.push(`step ${step}: seat ${seat} lost its own token at ${i}`);
        } else if (visibleToOther) {
          coverage.revealed++;
          if (json(ve.payload) !== json(ev.payload)) v.revealed.push(`step ${step}: seat ${seat} cannot see revealed payload of ${ev.seat} at ${i}`);
          if (!dump.includes(rec.token)) v.revealed.push(`step ${step}: seat ${seat} missing revealed token of ${ev.seat} at ${i}`);
        } else {
          coverage.hidden++;
          if (ve.payload !== REDACTED) v.leak.push(`step ${step}: seat ${seat} got non-tombstone payload for ${ev.seat} at ${i}`);
          if (dump.includes(rec.token)) v.leak.push(`step ${step}: LEAK — seat ${seat} view contains ${ev.seat}'s unrevealed token at ${i}`);
        }
      }

      // whole-view + catch-up scan: no hidden other-seat token anywhere on the wire for this seat
      const catchupDump = json(since(view, 0));
      for (const rec of tokens) {
        if (rec.seat === seat) continue;
        const hidden = !secretVisible(rec);
        if (hidden && dump.includes(rec.token)) v.leak.push(`step ${step}: LEAK — seat ${seat} view contains hidden token at ${rec.index}`);
        if (hidden && catchupDump.includes(rec.token)) v.leak.push(`step ${step}: LEAK — since(${seat}, 0) contains hidden token at ${rec.index}`);
      }
      for (const rp of revealTokens) {
        if (rp.seat === seat || rp.index > roundBoundary) continue;
        if (dump.includes(rp.token)) v.leak.push(`step ${step}: LEAK — seat ${seat} view contains pre-reset reveal token at ${rp.index}`);
        if (catchupDump.includes(rp.token)) v.leak.push(`step ${step}: LEAK — since(${seat}, 0) contains pre-reset reveal token at ${rp.index}`);
      }

      // watch() applies the same redaction: the unread summary must never carry a hidden payload
      const w = watch(room, seat, step % (room.log.length + 1));
      const wdump = json(w);
      for (const rec of tokens) {
        if (rec.seat === seat) continue;
        const hidden = !secretVisible(rec);
        if (hidden && wdump.includes(rec.token)) v.leak.push(`step ${step}: LEAK — watch(${seat}) contains hidden token at ${rec.index}`);
      }
      for (const rp of revealTokens) {
        if (rp.seat === seat || rp.index > roundBoundary) continue;
        if (wdump.includes(rp.token)) v.leak.push(`step ${step}: LEAK — watch(${seat}) contains pre-reset reveal token at ${rp.index}`);
      }

      if (json(viewFor(room, seat)) !== dump) v.shape.push(`step ${step}: viewFor not deterministic for ${seat}`);
    }

    if (json(room) !== snapshot) v.mutation.push(`step ${step}: viewFor/watch mutated the room or its payloads`);
    if (v.outcome.length > 25) break; // keep the seed fast once the protocol is clearly broken
  }

  check(`seed ${seed}: redaction never leaks an unrevealed cross-seat secret`, v.leak.length === 0, v.leak.slice(0, 3));
  check(`seed ${seed}: own secrets stay visible in full`, v.own.length === 0, v.own.slice(0, 3));
  check(`seed ${seed}: revealed current-round secrets are published`, v.revealed.length === 0, v.revealed.slice(0, 3));
  check(`seed ${seed}: view shape and envelope survive redaction`, v.shape.length === 0, v.shape.slice(0, 3));
  check(`seed ${seed}: viewFor/watch never mutate the room`, v.mutation.length === 0, v.mutation.slice(0, 3));
  check(`seed ${seed}: append/reveal/reset outcome contract holds`, v.outcome.length === 0 && v.model.length === 0, (v.outcome.length ? v.outcome : v.model).slice(0, 3));
}

// ---- corpus coverage: the fuzz must not pass vacuously ---------------------------------------
check('corpus exercised hidden cross-seat secrets', coverage.hidden > 100, coverage);
check('corpus exercised own-secret visibility', coverage.own > 100, coverage);
check('corpus exercised revealed current-round secrets', coverage.revealed > 20, coverage);
check('corpus exercised resets', coverage.resets > 10, coverage);
check('corpus exercised reveals after a reset with an older secret present', coverage.revealsAfterResetWithOldSecret > 0, coverage);
check('corpus exercised forged and cross-seat refusals', coverage.forged > 5, coverage);
check('corpus exercised idempotent adopt replays', coverage.adopts > 0, coverage);
check('corpus exercised payload-carrying reveals', coverage.revealPayloads > 15, coverage);
check('corpus exercised visible current-round reveal payloads', coverage.revealPayloadVisible > 20, coverage);
check('corpus exercised hidden pre-reset reveal payloads', coverage.revealPayloadHidden > 20, coverage);

console.log(
  `\nfuzz corpus: ${SEEDS} seeds x ${STEPS} steps — secrets=${coverage.secrets}, hidden=${coverage.hidden}, own=${coverage.own}, revealed=${coverage.revealed}, resets=${coverage.resets}, reveals=${coverage.reveals}, postResetOld=${coverage.revealsAfterResetWithOldSecret}, revealPayloads=${coverage.revealPayloads}, revealVisible=${coverage.revealPayloadVisible}, revealHidden=${coverage.revealPayloadHidden}, forged=${coverage.forged}, adopts=${coverage.adopts}`,
);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
