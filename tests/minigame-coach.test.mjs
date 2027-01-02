// Unit tests for src/lib/minigame-coach.ts (one-time coach lines, safe storage).
// Run: node --experimental-strip-types --no-warnings tests/minigame-coach.test.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { COACH_LINES, getCoachLine, hasCoachLine } from '../src/lib/minigame-coach.ts';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fail++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

const keys = ['stack', 'trade', 'life', 'signal', 'hotcold', 'cascade', 'minddraw', 'compliment-rally', 'the-read'];
ok('all 9 games have a coach line', keys.every((k) => typeof COACH_LINES[k] === 'string' && COACH_LINES[k].length > 10), Object.keys(COACH_LINES).join(','));

// Every mounted <CoachLine gameId="..."> must resolve to a COACH_LINES entry, or it renders nothing.
const gamesDir = new URL('../src/components/minigames/', import.meta.url);
const mountedIds = [];
for (const f of readdirSync(gamesDir).filter((name) => name.endsWith('.svelte'))) {
  const src = readFileSync(new URL(f, gamesDir), 'utf8');
  for (const m of src.matchAll(/<CoachLine\s+gameId="([^"]+)"/g)) mountedIds.push(m[1]);
}
ok('every mounted CoachLine gameId has a coach line', mountedIds.length === 9 && mountedIds.every((id) => typeof COACH_LINES[id] === 'string' && COACH_LINES[id].length > 10), mountedIds.join(','));

let store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
  clear: () => { store.clear(); },
  key: (i) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};

ok('hasCoachLine false before first visit', hasCoachLine('stack') === false);
const first = getCoachLine('stack');
ok('getCoachLine returns copy on first visit', first === COACH_LINES.stack, String(first));
ok('first visit marks seen under ember.coach.<game>.v1', hasCoachLine('stack') && store.get('ember.coach.stack.v1') === '1');
ok('second visit returns null (one-time)', getCoachLine('stack') === null, String(getCoachLine('stack')));
ok('other games are independent', getCoachLine('trade') === COACH_LINES.trade && hasCoachLine('trade') && !hasCoachLine('cascade'));
ok('unknown game returns null without throwing', getCoachLine('nope') === null);

const saved = globalThis.localStorage;
delete globalThis.localStorage;
ok('no localStorage: returns line without throwing', getCoachLine('life') === COACH_LINES.life);
ok('no localStorage: hasCoachLine false', hasCoachLine('life') === false);
globalThis.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
ok('throwing storage: still shows line once per mount', getCoachLine('cascade') === COACH_LINES.cascade);
globalThis.localStorage = saved;

console.log(`\n${fail === 0 ? 'MINIGAME-COACH TESTS PASS' : 'MINIGAME-COACH TESTS FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
