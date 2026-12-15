/**
 * Transport net-health (next-50 B4 slice 2).
 *
 * A failed pull used to throw into each room component's bare catch — the
 * couple just saw a stale board forever, indistinguishable from "partner
 * hasn't moved". RoomClient now records lastError (and catchUp returns []
 * instead of throwing), clearing on the next successful pull. send() already
 * returned {ok:false, reason} honestly; it now records there too.
 *
 * Run: npm run test:rooms (or node --experimental-strip-types tests/net/transport-health.test.mjs)
 */
import { RoomClient } from '../../src/lib/net/transport.ts';

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

let pullCalls = 0;
const flaky = {
  async create() { return 'ABCD'; },
  async join() { throw new Error('unused'); },
  async send() { throw new Error('store unreachable'); },
  async pull(code) {
    pullCalls++;
    if (pullCalls === 1) throw new Error('store unreachable');
    return { code, game: 'signal', seats: {}, turn: 'a', version: 1, head: 0, revealedSeats: [], events: [] };
  },
  subscribe() { return () => {}; },
};

const client = new RoomClient(flaky, 'ABCD', 'a', 'device-1');
ok('no error before any pull', client.lastError === null, String(client.lastError));

const first = await client.catchUp();
ok('failed pull returns no events (does not throw)', Array.isArray(first) && first.length === 0);
ok('failure is recorded', typeof client.lastError === 'string' && /unreachable/.test(client.lastError), String(client.lastError));

const second = await client.catchUp();
ok('successful pull clears the error', client.lastError === null, String(client.lastError));
ok('successful pull still returns events array', Array.isArray(second));

const sent = await client.send('chat', { text: 'hi' });
ok('failed send still returns ok:false honestly', sent.ok === false && /unreachable/.test(sent.reason), JSON.stringify(sent));
ok('failed send is recorded too', typeof client.lastError === 'string', String(client.lastError));

console.log(failed ? `\nTRANSPORT HEALTH FAIL (${failed})` : '\nTRANSPORT HEALTH PASS');
process.exit(failed ? 1 : 0);
