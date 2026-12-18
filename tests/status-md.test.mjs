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
import { readFileSync, existsSync, mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMarkers, headAncestry, countsAgreement, linksResolve, proseCountsAgreement } from '../scripts/check-status.mjs';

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

// --- fixtures: linksResolve + proseCountsAgreement ---------------------------

const fixtureRoot = mkdtempSync(path.join(tmpdir(), 'ember-status-md-'));
const fixtureReadme = path.join(fixtureRoot, 'README.md');
const fixtureBlueprint = path.join(fixtureRoot, 'docs/BLUEPRINT.md');
const fixtureStatus = path.join(fixtureRoot, 'docs/STATUS.md');
mkdirSync(path.join(fixtureRoot, 'docs/plans/nested'), { recursive: true });
writeFileSync(path.join(fixtureRoot, 'docs/guide.md'), '# Guide\n');
writeFileSync(path.join(fixtureRoot, 'docs/plans/nested/a.md'), '# A\n\n[back](../../../README.md) · [web](https://example.com) · [top](#a)\n');

const proseReg = {
  decks: {
    total: 1200,
    byDeck: {
      afterdark: { cards: 150, adult: true },
      closer: { cards: 100, adult: false },
      curious: { cards: 150, adult: true },
      extreme: { cards: 400, adult: true },
      inferno: { cards: 200, adult: true },
      mindfuck: { cards: 100, adult: true },
      slowburn: { cards: 50, adult: false },
      spark: { cards: 50, adult: false },
    },
  },
};

const goodReadme = `# Fixture

[guide](docs/guide.md) · [external](https://example.com)

## The decks

1,200 cards across eight decks (+ your own):

| Deck | Heat | Cards | What it is |
|---|---|---|---|
| Spark | warm | 50 | x |
| Closer | connect | 100 | x |
| Slow Burn | flirty | 50 | x |
| After Dark | 18+ | 150 | x |
| Curious | 18+ | 150 | x |
| Inferno | 18+ | 200 | x |
| Extreme | 18+ | 400 | x |
| Mindfuck | 18+ | 100 | x |
| **Our Deck** | yours | ∞ | x |

Historical note: the 600-card
  extreme deck (590 failures) stays wrapped.

## Next
`;
const goodBlueprint = `# Blueprint

| content | count | authority |
|---|---|---|
| cards | 1,200 (8 decks) | JSON |
`;
const goodStatus = `# Status

## State now

Counts are current.

## History

As of 2026: 1,400 cards across 7 decks; 600-card deck.
`;

const resetFixtures = () => {
  writeFileSync(fixtureReadme, goodReadme);
  writeFileSync(fixtureBlueprint, goodBlueprint);
  writeFileSync(fixtureStatus, goodStatus);
};
resetFixtures();

const linksOk = linksResolve(fixtureRoot);
ok('linksResolve passes on valid README + plans links', linksOk.ok === true, linksOk.detail);
writeFileSync(fixtureReadme, `${goodReadme}\n[gone](docs/missing.md)\n`);
const linksBad = linksResolve(fixtureRoot);
ok('linksResolve fails on a missing relative link',
  linksBad.ok === false && /docs\/missing\.md/.test(linksBad.detail), linksBad.detail);

const proseOk = proseCountsAgreement(proseReg, fixtureRoot);
ok('proseCountsAgreement passes on a truthful fixture', proseOk.ok === true, proseOk.detail);

resetFixtures();
writeFileSync(fixtureReadme, goodReadme.replace('| Extreme | 18+ | 400 |', '| Extreme | 18+ | 399 |'));
const wrongCount = proseCountsAgreement(proseReg, fixtureRoot);
ok('proseCountsAgreement fails on a wrong deck count',
  wrongCount.ok === false && /Extreme cards 399 != registry 400/.test(wrongCount.detail), wrongCount.detail);

resetFixtures();
writeFileSync(fixtureReadme, goodReadme.replace('| **Our Deck**', '| Mystery | 18+ | 10 | x |\n| **Our Deck**'));
const extraRow = proseCountsAgreement(proseReg, fixtureRoot);
ok('proseCountsAgreement fails on an unknown deck row',
  extraRow.ok === false && /unknown deck row "Mystery"/.test(extraRow.detail), extraRow.detail);

resetFixtures();
writeFileSync(fixtureReadme, goodReadme.replace('| Mindfuck | 18+ | 100 | x |\n', ''));
const missingDeck = proseCountsAgreement(proseReg, fixtureRoot);
ok('proseCountsAgreement fails on a missing deck row',
  missingDeck.ok === false && /missing "mindfuck"/.test(missingDeck.detail), missingDeck.detail);

resetFixtures();
writeFileSync(fixtureBlueprint, '# Blueprint\n\n| cards | 1,200 (7 decks) | JSON |\n');
const blueprintDrift = proseCountsAgreement(proseReg, fixtureRoot);
ok('proseCountsAgreement fails on BLUEPRINT cards-row drift',
  blueprintDrift.ok === false && /BLUEPRINT\.md/.test(blueprintDrift.detail), blueprintDrift.detail);

resetFixtures();
writeFileSync(fixtureReadme, `${goodReadme}\n1,400 cards remain.\n`);
const staleReadme = proseCountsAgreement(proseReg, fixtureRoot);
ok('proseCountsAgreement fails on stale README token',
  staleReadme.ok === false && /stale token "1,400 cards"/.test(staleReadme.detail), staleReadme.detail);

resetFixtures();
writeFileSync(fixtureStatus, '# Status\n\n## State now\n\nok.\n\n## History\n\n1,400 cards.\n\n## After\n\nseven decks today.\n');
const staleStatus = proseCountsAgreement(proseReg, fixtureRoot);
ok('proseCountsAgreement fails on stale current STATUS token',
  staleStatus.ok === false && /STATUS\.md \(current\): stale token "seven decks"/.test(staleStatus.detail), staleStatus.detail);

rmSync(fixtureRoot, { recursive: true, force: true });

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