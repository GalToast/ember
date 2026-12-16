#!/usr/bin/env node
/**
 * STATUS.md drift-guard tests (base-50 item 10).
 *
 * Deterministic: every check runs against fixture strings written inline, never
 * against live git. The one live-marker test (`live markers exist`) is tolerant
 * — it only asserts the doc HAS markers, not what they say, so CI on a fresh
 * checkout does not fail when the tree legitimately differs.
 *
 * Run: node --experimental-strip-types --no-warnings tests/status-md.test.mjs
 */
import { strict as assert } from 'node:assert';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMarkers, headAncestry, countsAgreement } from '../scripts/check-status.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

// --- fixtures: parseMarkers --------------------------------------------------

ok('parseMarkers extracts head', parseMarkers('<!-- status:head=abc1234 -->').head === 'abc1234');
ok('parseMarkers extracts counts', parseMarkers('<!-- status:counts={"a":1} -->').counts === '{"a":1}');
ok('parseMarkers ignores non-status comments', Object.keys(parseMarkers('<!-- foo -->')).length === 0);
ok('parseMarkers tolerates surrounding prose',
  parseMarkers('before\n<!-- status:head=zzzz -->\nafter').head === 'zzzz');
ok('parseMarkers returns empty object for a markerless doc',
  Object.keys(parseMarkers('no markers here')).length === 0);
ok('parseMarkers rejects duplicate head',
  (() => { try { parseMarkers('<!-- status:head=a --><!-- status:head=b -->'); return false; } catch { return true; } })());
ok('parseMarkers strips trailing whitespace before -->',
  parseMarkers('<!-- status:head=abc   -->').head === 'abc');

// --- fixtures: headAncestry --------------------------------------------------

// A marker with no head at all must fail.
const noHead = headAncestry({});
ok('headAncestry fails when marker missing', noHead.ok === false && /no status:head marker/.test(noHead.detail));

// --- fixtures: countsAgreement ------------------------------------------------

// Documented counts that match the measured registry must pass.
const matchReg = {
  decks: { total: 5, byDeck: { extreme: { cards: 3, adult: true }, spark: { cards: 2, adult: false } }, extremeArtSpec: 2 },
  artStaged: { present: true, webp: 2, byPrefix: { EXA: 2, EXB: 1 }, registry: { source: 'x', totals: { cards: 5, staged: 2, corpus: 3 }, stagedCards: 2 } },
  tests: { journey: 2, unit: 2, net: 1 },
};
const matchResult = countsAgreement({ counts: JSON.stringify(matchReg) }, matchReg);
ok('countsAgreement passes when documented == measured', matchResult.ok === true, matchResult.detail);

// A single differing field must fail with a named diff.
const driftReg = JSON.parse(JSON.stringify(matchReg));
driftReg.decks.total = 999;
const driftResult = countsAgreement({ counts: JSON.stringify(driftReg) }, matchReg);
ok('countsAgreement fails on a single field drift',
  driftResult.ok === false && /decks.total: documented=999/.test(driftResult.detail), driftResult.detail);

// Non-JSON marker must fail.
const badJson = countsAgreement({ counts: 'not json' }, matchReg);
ok('countsAgreement fails on non-JSON marker', badJson.ok === false && /not valid JSON/.test(badJson.detail));

// Missing marker must fail.
const noMarker = countsAgreement({}, matchReg);
ok('countsAgreement fails when marker missing', noMarker.ok === false && /no status:counts marker/.test(noMarker.detail));

// --- live-marker test (tolerant in CI) ---------------------------------------

const statusPath = path.join(ROOT, 'docs/STATUS.md');
ok('docs/STATUS.md exists on disk', existsSync(statusPath));
if (existsSync(statusPath)) {
  const text = readFileSync(statusPath, 'utf8');
  const markers = parseMarkers(text);
  ok('docs/STATUS.md carries at least one status marker', Object.keys(markers).length > 0, Object.keys(markers).join(','));
}

console.log(fails.length === 0 ? `\nSTATUS-MD TESTS PASS (${pass} checks)` : `\nSTATUS-MD TESTS FAIL (${fails.length})`);
process.exit(fails.length === 0 ? 0 : 1);