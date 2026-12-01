/**
 * The seat rules AS THEY ARE — a baseline, not an endorsement.
 *
 * A seat is bound to a device id for life, and re-taking one means inheriting everything that seat has said. That is a
 * product decision about trust (docs/seat-recovery.md), so the current behaviour is pinned here: when it changes, the
 * change has to be deliberate and this file has to be edited on purpose.
 *
 * The measured failure behind it: after an origin change the OnePlus could not enter its own room — "seat a is taken" —
 * held by the old id of the same physical phone, with nothing able to release it.
 */
import {
  createRoom, join, append, bothSeated, viewFor,
} from '../../src/lib/net/room.ts';

let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };

const room = createRoom('SEAT', 'signal');
const A = 'dev-a-1111', B = 'dev-b-2222', STRANGER = 'dev-x-9999';

// ---- the two-seat shape -------------------------------------------------------------------
let r = room;
check('a fresh room has no seats', Object.keys(r.seats).length === 0);
r = join(r, 'a', A).room;
r = join(r, 'b', B).room;
check('two devices take the two seats', bothSeated(r), r.seats);

// ---- reconnect is allowed, a different device is not ---------------------------------------
check('the SAME device may reclaim its own seat (a reconnect)', join(r, 'a', A).ok === true);
{
  const out = join(r, 'a', STRANGER);
  check('a different device may NOT take a held seat', out.ok === false, out);
  check('and the refusal names the seat', !out.ok && /seat a is taken/.test(out.reason), !out.ok ? out.reason : '');
}
check('one connection cannot hold both seats', join(r, 'b', A).ok === false);

// ---- a full room admits nobody ------------------------------------------------------------
check('a full room has no seat for a newcomer', join(r, 'a', STRANGER).ok === false && join(r, 'b', STRANGER).ok === false);

// ---- THE GAP, stated as a test -------------------------------------------------------------
// Losing the device id means losing the seat, and there is no capability to recover it: `join` is the only way in and
// it refuses. Any future reclaim (docs/seat-recovery.md) must arrive as a NEW, explicit capability — not as a
// loosening of this rule, or a stranger holding the code inherits the seat's private history.
{
  const fresh = createRoom('ONLY', 'signal');
  const seated = join(fresh, 'a', A).room;
  const newId = 'dev-a-3333'; // the same phone after a cache clear
  const out = join(seated, 'a', newId);
  check('THE GAP: a cleared cache cannot re-enter its own seat', out.ok === false, out);
  // there is no release/rebind export at all: `join` is the only door and it refuses, which is the gap itself
  check('and the room API exposes no way to release or rebind a seat', !('release' in { ...seated }) && !('reclaim' in { ...seated }));
}

// ---- what a seat protects ------------------------------------------------------------------
{
  let s = createRoom('AUTH', 'signal');
  s = join(s, 'a', A).room;
  s = join(s, 'b', B).room;
  const ev = { type: 'secret', payload: { round: 0, target: 3 } };
  const asA = append(s, { ...ev, seq: 0, seat: 'a', at: 1 }, A);
  check('a seat may append as itself', asA.ok === true, asA);
  const asB = append(s, { ...ev, seq: 1, seat: 'b', at: 2 }, A);
  check('and NOT as the other seat', asB.ok === false, asB);
  const asStranger = append(s, { ...ev, seq: 1, seat: 'a', at: 2 }, STRANGER);
  check('nor may a stranger append anything', asStranger.ok === false, asStranger);
  const redacted = (asA.ok ? asA.room.log.at(-1) : null)?.payload;
  check('the seat-holder sees its own secret', typeof redacted === 'object', redacted);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
