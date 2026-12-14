/**
 * Recap math tests (pause "tonight so far" + finale).
 *
 * Spine: the arc and the counters are the only numbers a couple sees at the
 * end of a night, so they must be right for 0, 1 and N cards, and must never
 * print NaN from a persisted night written by an older build.
 */

import { heatArc, recapStats, keptRow } from '../src/lib/recap.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) {
    pass++;
    console.log(`  ok  ${name}`);
  } else {
    fail++;
    console.log(`FAIL  ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  }
};

// ── heatArc ──────────────────────────────────────────────────────
check('empty night has no arc', heatArc([]) === null);
check('unresolved ids (0) do not become floor points', heatArc([0, 0]) === null);
check('non-finite levels are dropped', heatArc([NaN, Infinity, 3])?.points.length === 1);

const one = heatArc([4]);
check('one card yields one point', one?.points.length === 1, one?.points.length);
check('one card path is a move only', one?.path.startsWith('M') && !one?.path.includes('L'), one?.path);
check('one point is centered', Math.abs((one?.points[0].x ?? 0) - 140) < 0.01, one?.points[0].x);

const arc = heatArc([2, 6, 10]);
check('three cards yield three points', arc?.points.length === 3);
check('x is monotonic left to right', arc.points.every((p, i) => i === 0 || p.x > arc.points[i - 1].x), arc?.points.map((p) => p.x));
check('higher heat draws higher on screen (smaller y)', arc.points[2].y < arc.points[0].y, arc?.points.map((p) => p.y));
check('max/min report the drawn range', arc?.max === 10 && arc?.min === 2, [arc?.max, arc?.min]);
check('path has a segment per gap', (arc?.path.match(/L/g) ?? []).length === 2, arc?.path);

const flat = heatArc([5, 5, 5]);
check('flat night is a flat line', flat.points.every((p) => p.y === flat.points[0].y));
check('geometry is deterministic', heatArc([2, 6, 10]).path === heatArc([2, 6, 10]).path);

// ── recapStats ──────────────────────────────────────────────────
const s = recapStats({ count: 4, skips: 2, tokens: { a: 1, b: 3 }, turn: 'b' });
check('stats pass through', s.cards === 4 && s.skips === 2 && s.tokens.a === 1 && s.tokens.b === 3 && s.turn === 'b', s);

const junk = recapStats({ count: NaN, skips: -3, tokens: { a: undefined, b: Infinity } });
check('old persisted night never yields NaN', Number.isFinite(junk.cards) && junk.cards === 0, junk);
check('negative skips clamp to zero', junk.skips === 0, junk.skips);
check('missing tokens default to zero', junk.tokens.a === 0 && junk.tokens.b === 0, junk.tokens);
check('unknown turn falls back to a', junk.turn === 'a', junk.turn);
// review condition 1: no seat history exists on the night record, so the split is
// honestly null (the UI prints combined counts) rather than fabricated.
check('per-seat split is null until the night records seat history', s.split === null, String(s.split));
check('empty night is the zero recap', JSON.stringify(recapStats({})) === JSON.stringify({ cards: 0, skips: 0, tokens: { a: 0, b: 0 }, turn: 'a', split: null }), recapStats({}));

// ── keptRow ─────────────────────────────────────────────────────
const labels = { 'a-1': 'first card', 'a-2': 'second card', 'a-3': 'third card' };
const row = keptRow(['a-1', 'a-2', 'a-1', 'a-3'], (id) => labels[id] ?? null);
check('kept row dedupes in draw order', row.map((c) => c.id).join() === 'a-1,a-2,a-3', row);
check('kept row resolves labels', row[0].label === 'first card', row[0]);
check('unresolved ids are dropped, not shown raw', keptRow(['zz-9'], () => null).length === 0);
check('kept row caps to the newest', keptRow(['a-1', 'a-2', 'a-3'], (id) => labels[id], 2).map((c) => c.id).join() === 'a-2,a-3');
check('empty row is empty', keptRow([], () => 'x').length === 0);

console.log(fail === 0 ? `\nRECAP SELF-TEST PASS (${pass} checks)` : `\n${fail} FAILED of ${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);
