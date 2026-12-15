/**
 * refreshWaitingRooms (top50-v2 #5) — the foreground recheck behind the
 * async "your move" badge.
 *
 * Spine: while the app is backgrounded the partner moves; on regain the
 * stored turns must refresh from the store, a null-turn room must stay null
 * ("either of you"), one dead room must not block the rest, and concurrent
 * calls share one run.
 *
 * session.ts uses extensionless imports, so this test bundles it with esbuild
 * (the game.test.mjs pattern) and drives the same module instance.
 */
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-test-bundle-waiting');
const ENTRY = path.join(OUT, 'session.mjs');

let pass = 0;
let fail = 0;
const t = async (name, fn) => {
  try {
    await fn();
    pass++;
    console.log(`ok   ${name}`);
  } catch (e) {
    fail++;
    console.log(`FAIL ${name}\n     ${e.message}`);
  }
};

const makeStore = () => {
  const map = new Map();
  return {
    get: async (k) => (map.has(k) ? map.get(k) : null),
    set: async (k, v) => { map.set(k, v); },
    map,
  };
};

const fakeTransport = (turns) => ({
  create: async () => 'WXYZ',
  join: async () => { throw new Error('unused'); },
  send: async () => ({ seq: 0, head: 0 }),
  pull: async (code, seat, cursor) => {
    if (!(code in turns)) throw new Error(`no such room ${code}`);
    return {
      code, game: 'signal', seats: { a: 'dev-a', b: 'dev-b' },
      turn: turns[code], version: 1, head: cursor, revealedSeats: [], events: [],
    };
  },
  subscribe: () => () => {},
});

async function main() {
  await mkdir(OUT, { recursive: true });
  const entryFile = path.join(OUT, 'entry.ts');
  const { writeFileSync } = await import('node:fs');
  writeFileSync(entryFile, [
    `export { setStore, setTransport, refreshWaitingRooms, getIdentity } from ${JSON.stringify(path.join(ROOT, 'src/lib/net/session.ts'))};`,
    `export { summarise, saveIdentity, newIdentity } from ${JSON.stringify(path.join(ROOT, 'src/lib/net/identity.ts'))};`,
  ].join('\n'));
  await build({
    entryPoints: [entryFile],
    bundle: true, format: 'esm', platform: 'neutral', write: true,
    outfile: ENTRY, logLevel: 'silent', loader: { '.json': 'json' },
  });
  assert.ok(existsSync(ENTRY), 'bundle emitted');
  const S = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());

  const store = makeStore();
  S.setStore(store);
  const id0 = S.newIdentity('Tester');
  await S.saveIdentity(store, {
    ...id0,
    rooms: [
      { code: 'AAAA', seat: 'a', cursor: 3, turn: 'b', game: 'signal', lastAt: 1000, joinedAt: 1000 },
      { code: 'BBBB', seat: 'b', cursor: 0, turn: 'a', game: 'trade', lastAt: 1000, joinedAt: 1000 },
      { code: 'CCCC', seat: 'a', cursor: 0, turn: null, game: 'hot-cold', lastAt: 1000, joinedAt: 1000 },
      { code: 'DDDD', seat: 'a', cursor: 0, turn: 'a', game: 'blind-draw', lastAt: 1000, joinedAt: 1000 },
    ],
  });

  await t('refresh returns the count waiting on this seat', async () => {
    S.setTransport(fakeTransport({ AAAA: 'a', BBBB: 'b', CCCC: null }));
    const n = await S.refreshWaitingRooms();
    assert.equal(n, 2, `expected 2 waiting, got ${n}`);
  });

  await t('stored turns updated from the store', async () => {
    const id = await S.getIdentity();
    const byCode = Object.fromEntries(S.summarise(id).map((r) => [r.code, r.yourTurn]));
    assert.equal(byCode.AAAA, true);
    assert.equal(byCode.BBBB, true);
  });

  await t('null-turn room stays null (either-of-you is not corrupted)', async () => {
    const id = await S.getIdentity();
    assert.equal(id.rooms.find((r) => r.code === 'CCCC').turn, null);
  });

  await t('dead room is skipped, its stored turn untouched', async () => {
    const id = await S.getIdentity();
    assert.equal(id.rooms.find((r) => r.code === 'DDDD').turn, 'a');
  });

  await t('concurrent calls share one run (same count)', async () => {
    S.setTransport(fakeTransport({ AAAA: 'b', BBBB: 'a', CCCC: null }));
    const [a, b] = await Promise.all([S.refreshWaitingRooms(), S.refreshWaitingRooms()]);
    assert.equal(a, b);
    assert.equal(a, 0);
  });

  await t('turn flips back when the store says so', async () => {
    const id = await S.getIdentity();
    const byCode = Object.fromEntries(S.summarise(id).map((r) => [r.code, r.yourTurn]));
    assert.equal(byCode.AAAA, false);
    assert.equal(byCode.BBBB, false);
  });

  console.log(fail === 0 ? `\nWAITING-REFRESH PASS (${pass} checks)` : `\n${fail} FAILED of ${pass + fail}`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
