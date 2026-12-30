/**
 * Shelf store tests (spec C:/tmp/tower-shelf-spec.md §2, §6 kill criteria).
 * Run: node --experimental-strip-types --no-warnings tests/shelf.test.mjs
 */
import {
  parseShelf,
  serializeShelf,
  upsertEntry,
  migrateNights,
  pruneShelf,
  emptyEntry,
  saveShelfToStorage,
  SHELF_CAP,
  FALL_PILE_CAP,
} from '../src/lib/shelf.ts';
import { get } from 'svelte/store';
import { storageHealth, resetStorageHealth } from '../src/lib/storage-health.ts';

let pass = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

// round-trip
{
  let s = { version: 1, entries: [emptyEntry('2026-12-16')] };
  s = upsertEntry(s, '2026-12-16', { heightReached: 9, collapses: 1, fallPile: [{ id: 'x', heat: 7 }], steady: { a: 2, b: 1 }, summit: true, played: true });
  const round = parseShelf(serializeShelf(s));
  ok('serialize->parse round-trip identical', JSON.stringify(round) === JSON.stringify(s));
}

// corrupt inputs -> fresh, never throws
{
  ok('garbage -> empty', parseShelf('not json{{').entries.length === 0);
  ok('null -> empty', parseShelf(null).entries.length === 0);
  ok('wrong version -> empty', parseShelf(JSON.stringify({ version: 2, entries: [emptyEntry('2026-01-01')] })).entries.length === 0);
  const mixed = parseShelf(JSON.stringify({ version: 1, entries: [emptyEntry('2026-01-01'), { bogus: true }] }));
  ok('invalid entries filtered, valid kept', mixed.entries.length === 1 && mixed.entries[0].date === '2026-01-01');
}

// upsert merge semantics (§2.3)
{
  let s = { version: 1, entries: [] };
  s = upsertEntry(s, '2026-12-16', { heightReached: 5, collapses: 1, steady: { a: 1, b: 0 } });
  s = upsertEntry(s, '2026-12-16', { heightReached: 3, collapses: 2, fallPile: [{ id: 'f1', heat: 8 }], steady: { a: 0, b: 2 }, cool: { a: 1, b: 0 }, summit: true, rebuilds: 4 });
  const e = s.entries[0];
  ok('heightReached = max', e.heightReached === 5);
  ok('collapses accumulate', e.collapses === 3);
  ok('fallPile concat in order', e.fallPile.length === 1 && e.fallPile[0].id === 'f1');
  ok('steady accumulates per seat', e.steady.a === 1 && e.steady.b === 2);
  ok('cool accumulates per seat', e.cool.a === 1 && e.cool.b === 0);
  ok('summit ORs true', e.summit === true);
  ok('rebuilds accumulate', e.rebuilds === 4);
  ok('played set true', e.played === true);
  // ordering: out-of-order inserts stay date-ascending
  s = upsertEntry(s, '2026-12-15', { heightReached: 2 });
  s = upsertEntry(s, '2026-12-17', { heightReached: 7 });
  ok('entries date-ascending after inserts', s.entries.map((x) => x.date).join() === '2026-12-15,2026-12-16,2026-12-17');
}

// cap + keepsake (§2.2): 30 entries -> SHELF_CAP kept, first entry survives
{
  let s = { version: 1, entries: [] };
  for (let i = 1; i <= 30; i++) {
    s = upsertEntry(s, `2026-01-${String(i).padStart(2, '0')}`, { heightReached: i });
  }
  ok('cap enforced at SHELF_CAP', s.entries.length === SHELF_CAP, String(s.entries.length));
  ok('first entry never dropped (keepsake)', s.entries[0].date === '2026-01-01');
  const day = (n) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10);
  const direct = pruneShelf(Array.from({ length: 30 }, (_, i) => emptyEntry(day(i))));
  ok('pruneShelf keeps head + newest tail', direct[0].date === day(0) && direct[direct.length - 1].date === day(29) && direct.length === SHELF_CAP);
}

// migration (§2.3): one zeroed entry per night, played false, deduped+sorted
{
  const mig = migrateNights([{ date: '2026-12-16' }, { date: '2026-12-14' }, { date: '2026-12-16' }]);
  ok('migration count == unique nights', mig.entries.length === 2);
  ok('migration sorted ascending', mig.entries[0].date === '2026-12-14');
  ok('migrated entries played:false, zeroed', mig.entries.every((e) => e.played === false && e.collapses === 0 && e.heightReached === 0));
  ok('migration caps at SHELF_CAP keeping first', migrateNights(Array.from({ length: 40 }, (_, i) => ({ date: `2026-03-${String(i + 1).padStart(2, '0')}` }))).entries.length === Math.min(SHELF_CAP, 40));
}

// 100-bug #92: shallow sanitizer — Infinity/steady:{}/string counts/dupes/unsorted
{
  const raw = '{"version":1,"entries":['
    + '{"date":"2026-01-02","heightReached":1e999,"collapses":"3","fallPile":[{"id":"x","heat":1e999},{"heat":5},null,{"id":"y","heat":"hot"}],"steady":{},"cool":{"a":"2","b":1},"summit":"yes","rebuilds":null,"played":true},'
    + '{"date":"2026-01-02","heightReached":4,"collapses":1,"fallPile":[],"steady":{"a":1,"b":0},"cool":{"a":0,"b":0},"summit":true,"rebuilds":2,"played":false},'
    + '{"date":"not-a-date","heightReached":9,"collapses":0,"fallPile":[],"steady":{"a":0,"b":0},"cool":{"a":0,"b":0},"summit":false,"rebuilds":0,"played":true}'
    + ']}';
  const parsed = parseShelf(raw);
  ok('#92 duplicate dates merged into one entry', parsed.entries.length === 1, JSON.stringify(parsed.entries));
  const e = parsed.entries[0];
  ok('#92 Infinity height sanitized finite', Number.isFinite(e.heightReached) && e.heightReached === 4, String(e.heightReached));
  ok('#92 string collapses not concatenated', e.collapses === 1, String(e.collapses));
  ok('#92 steady:{} becomes zeros, no NaN', e.steady.a === 1 && e.steady.b === 0);
  ok('#92 string seat count becomes 0', e.cool.a === 0 && e.cool.b === 1);
  ok('#92 fallPile junk dropped, heat clamped finite', e.fallPile.length === 2 && e.fallPile.every((b) => Number.isFinite(b.heat)));
  ok('#92 summit ORs across dupes, played ORs', e.summit === true && e.played === true);
  const again = upsertEntry(parsed, '2026-01-02', { collapses: 1, steady: { a: 1, b: 0 } });
  ok('#92 upsert after sanitize stays numeric', again.entries[0].collapses === 2 && again.entries[0].steady.a === 2);
  // unsorted over-cap shelf: prune must keep newest, not drop recent
  const many = Array.from({ length: 30 }, (_, i) => emptyEntry(`2026-02-${String(30 - i).padStart(2, '0')}`));
  const pruned = pruneShelf(many);
  ok('#92 unsorted prune keeps earliest + newest', pruned[0].date === '2026-02-01' && pruned[pruned.length - 1].date === '2026-02-30' && pruned.length === SHELF_CAP,
    pruned.map((x) => x.date).join());
  const parsedMany = parseShelf(JSON.stringify({ version: 1, entries: many }));
  ok('#92 parse sorts + prunes oldest tail', parsedMany.entries[parsedMany.entries.length - 1].date === '2026-02-30');
}

// 100-bug #35: fallPile bounded; save failure reported via storage-health
{
  let s = { version: 1, entries: [] };
  const pile = Array.from({ length: FALL_PILE_CAP + 40 }, (_, i) => ({ id: 'b' + i, heat: 5 }));
  s = upsertEntry(s, '2026-01-01', { fallPile: pile });
  s = upsertEntry(s, '2026-01-01', { fallPile: pile });
  ok('#35 fallPile capped on upsert', s.entries[0].fallPile.length === FALL_PILE_CAP, String(s.entries[0].fallPile.length));

  resetStorageHealth();
  globalThis.localStorage = { getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem: () => {} };
  ok('#35 saveShelfToStorage returns false on quota', saveShelfToStorage(s) === false);
  ok('#35 save failure flags storage-health under shelf key',
    get(storageHealth).failed === true && get(storageHealth).keys.includes('ember.shelf.v1'), JSON.stringify(get(storageHealth)));
  globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  ok('#35 save success returns true and clears its key', saveShelfToStorage(s) === true && get(storageHealth).failed === false);
  resetStorageHealth();
}

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
