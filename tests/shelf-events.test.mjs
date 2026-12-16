/**
 * Shelf P2 event mapping tests (spec §2.4): a scripted mini-session folded
 * through applyShelfEvent must land exact counts in tonight's entry.
 * Run: node --experimental-strip-types --no-warnings tests/shelf-events.test.mjs
 */
import { applyShelfEvent, todayKey } from '../src/lib/shelf-events.ts';
import { parseShelf } from '../src/lib/shelf.ts';

let pass = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

{
  const d = todayKey(new Date(2026, 11, 16, 23, 59));
  ok('todayKey formats local YYYY-MM-DD', d === '2026-12-16');
  ok('todayKey pads month/day', todayKey(new Date(2026, 0, 5)) === '2026-01-05');
}

// scripted session: placements, steady by a, cool by b, collapse, rebuild, summit
{
  const date = '2026-12-16';
  let s = parseShelf(null);
  const seq = [
    { t: 'placement', height: 18 },
    { t: 'placement', height: 19 },
    { t: 'steady', by: 'a' },
    { t: 'cool', by: 'b' },
    { t: 'placement', height: 19 },
    { t: 'collapse', fallen: [{ id: 'b1', heat: 8 }, { id: 'b2', heat: 3 }] },
    { t: 'rebuild' },
    { t: 'placement', height: 17 },
    { t: 'summit' },
  ];
  for (const ev of seq) s = applyShelfEvent(s, date, ev);
  const e = s.entries.find((x) => x.date === date);
  ok('entry created for tonight', !!e);
  ok('heightReached = max placement height', e.heightReached === 19);
  ok('steady counted for actor a only', e.steady.a === 1 && e.steady.b === 0);
  ok('cool counted for actor b only', e.cool.b === 1 && e.cool.a === 0);
  ok('collapses = 1', e.collapses === 1);
  ok('fallPile carries fallen blocks in order', e.fallPile.length === 2 && e.fallPile[0].id === 'b1' && e.fallPile[1].heat === 3);
  ok('rebuilds = 1', e.rebuilds === 1);
  ok('summit flagged', e.summit === true);
  ok('played true after any event', e.played === true);
}

// events on different dates stay separate; unknown event is a no-op
{
  let s = parseShelf(null);
  s = applyShelfEvent(s, '2026-12-15', { t: 'placement', height: 10 });
  s = applyShelfEvent(s, '2026-12-16', { t: 'placement', height: 12 });
  ok('dates stay separate entries', s.entries.length === 2 && s.entries[0].heightReached === 10 && s.entries[1].heightReached === 12);
  const before = JSON.stringify(s);
  ok('unknown event type is a no-op', JSON.stringify(applyShelfEvent(s, '2026-12-16', { t: 'bogus' })) === before);
}

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
