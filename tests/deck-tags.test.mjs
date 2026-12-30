// Unit test for scripts/lint-deck-tags.mjs
// Verifies: valid pass, dup fail, malformed fail, untagged deck advisory
// ESM module using import assertions

import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { rmSync, writeFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

// Portable paths (2026-12-15): hardcoded '/c/Program Files/nodejs/node' +
// main-tree cwd + 'c:/tmp/...' only worked on one Windows box and ENOENT'd
// everywhere else (local + CI). Use process.execPath, repo root from this
// file, and the OS temp dir.
const ROOT = resolve(import.meta.dirname, '..');
// Unique per process: a fixed tmp name made concurrent test runs (two
// agents/CI jobs on one box) delete each other's fixtures mid-test —
// observed 2026-12-30 as "valid deck" failing on another run's dup-deck.
const DECKS_DIR = mkdtempSync(resolve(tmpdir(), 'ember-deck-test-fixtures-'));

let passed = 0;
let failed = 0;

function setup() {
  rmSync(DECKS_DIR, { recursive: true, force: true });
  mkdirSync(DECKS_DIR, { recursive: true });
}

function writeDeck(filename, deck) {
  writeFileSync(resolve(DECKS_DIR, filename), JSON.stringify(deck, null, 2));
}

function runLint() {
  try {
    const result = execFileSync(process.execPath, [resolve(ROOT, 'scripts/lint-deck-tags.mjs')], {
      cwd: ROOT,
      env: { ...process.env, EMBER_DECKS_DIR: DECKS_DIR },
      encoding: 'utf8',
      timeout: 30000,
    });
    return { exitCode: 0, stdout: result, stderr: '' };
  } catch (e) {
    return { exitCode: e.status || 1, stdout: e.stdout || '', stderr: e.stderr || e.message || '' };
  }
}

function assert(condition, msg) {
  if (!condition) {
    failed++;
    throw new Error('FAIL: ' + msg);
  }
  passed++;
}

// ---- test 1: valid pass ----
console.log('--- Test 1: valid pass ---');
setup();
writeDeck('valid-deck.json', {
  name: 'Valid Tags',
  adult: true,
  tags: ['kinky', 'fun', 'game-night'],
});
const r1 = runLint();
assert(r1.exitCode === 0, 'valid deck should exit 0. stdout: ' + r1.stdout.substring(0, 200) + '. stderr: ' + r1.stderr.substring(0, 200));
assert(r1.stdout.includes('3 valid unique tag(s)'), 'should report 3 valid tags');
console.log('  PASS');

// ---- test 2: duplicate tag fail ----
console.log('--- Test 2: duplicate tag fail ---');
setup();
writeDeck('dup-deck.json', {
  name: 'Dup Tags',
  adult: true,
  tags: ['kinky', 'fun', 'kinky'],
});
const r2 = runLint();
assert(r2.exitCode === 1, 'duplicate tags should exit 1. exitCode: ' + r2.exitCode + '. stdout: ' + r2.stdout.substring(0, 200));
console.log('  PASS');

// ---- test 3: malformed tag fail ----
console.log('--- Test 3: malformed tag fail ---');
setup();
writeDeck('malformed-deck.json', {
  name: 'Malformed Tags',
  adult: true,
  tags: ['KINKEE', 'has space', 'has_underscore'],
});
const r3 = runLint();
assert(r3.exitCode === 1, 'malformed tags should exit 1. exitCode: ' + r3.exitCode + '. stdout: ' + r3.stdout.substring(0, 200));
console.log('  PASS');

// ---- test 4: untagged deck advisory (no error) ----
console.log('--- Test 4: untagged deck advisory ---');
setup();
writeDeck('untagged-deck.json', {
  name: 'No Tags',
  adult: true,
  cards: [{ id: 'test-1', type: 'truth', level: 1, text: 'hello' }],
});
const r4 = runLint();
assert(r4.exitCode === 0, 'untagged deck should exit 0. exitCode: ' + r4.exitCode);
assert(r4.stdout.includes('no tags array present'), 'should report no tags array. stdout: ' + r4.stdout.substring(0, 200));
assert(r4.stdout.includes('coverage: 0') || r4.stdout.includes('0 valid'), 'should report 0 valid tags');
console.log('  PASS');

// ---- test 5: mixed invalid ----
console.log('--- Test 5: mixed invalid tags ---');
setup();
writeDeck('mixed-deck.json', {
  name: 'Mixed Tags',
  adult: true,
  tags: ['valid-tag', 'also-valid', 'InvalidTag', 'has space'],
});
const r5 = runLint();
assert(r5.exitCode === 1, 'mixed invalid should exit 1. exitCode: ' + r5.exitCode + '. stdout: ' + r5.stdout.substring(0, 200));
console.log('  PASS');

// ---- test 6: per-card tags valid (vocab tokens) ----
console.log('--- Test 6: per-card tags valid ---');
setup();
writeDeck('card-tagged.json', {
  name: 'Card Tagged',
  adult: true,
  cards: [
    { id: 'c1', type: 'dare', level: 8, text: 'a', tags: ['oral', 'toys'] },
    { id: 'c2', type: 'dare', level: 8, text: 'b', tags: ['penetration'] },
  ],
});
const r6 = runLint();
assert(r6.exitCode === 0, 'per-card valid tags should exit 0. exitCode: ' + r6.exitCode + '. stdout: ' + r6.stdout.substring(0, 300) + ' stderr: ' + r6.stderr.substring(0, 300));
assert(r6.stdout.includes('2/2 cards tagged'), 'should report 2/2 cards tagged. stdout: ' + r6.stdout.substring(0, 300));
console.log('  PASS');

// ---- test 7: per-card unknown vocab token ----
console.log('--- Test 7: per-card unknown vocab ---');
setup();
writeDeck('card-unknown.json', {
  name: 'Card Unknown',
  adult: true,
  cards: [{ id: 'c1', type: 'dare', level: 8, text: 'a', tags: ['oral', 'hugging'] }],
});
const r7 = runLint();
const o7 = r7.stdout + r7.stderr;
assert(r7.exitCode === 1, 'unknown per-card tag should exit 1. exitCode: ' + r7.exitCode + '. out: ' + o7.substring(0, 300));
assert(o7.includes('not in the 16-tag vocabulary'), 'should name the vocab rule. out: ' + o7.substring(0, 300));
console.log('  PASS');

// ---- test 8: per-card duplicate tag ----
console.log('--- Test 8: per-card duplicate ---');
setup();
writeDeck('card-dup.json', {
  name: 'Card Dup',
  adult: true,
  cards: [{ id: 'c1', type: 'dare', level: 8, text: 'a', tags: ['oral', 'oral'] }],
});
const r8 = runLint();
const o8 = r8.stdout + r8.stderr;
assert(r8.exitCode === 1, 'duplicate per-card tag should exit 1. exitCode: ' + r8.exitCode + '. out: ' + o8.substring(0, 300));
assert(o8.includes('duplicate tag'), 'should say duplicate tag. out: ' + o8.substring(0, 300));
console.log('  PASS');

// ---- test 9: partial per-card coverage FAIL ----
console.log('--- Test 9: partial per-card coverage ---');
setup();
writeDeck('card-partial.json', {
  name: 'Card Partial',
  adult: true,
  cards: [
    { id: 'c1', type: 'dare', level: 8, text: 'a', tags: ['oral'] },
    { id: 'c2', type: 'dare', level: 8, text: 'b' },
  ],
});
const r9 = runLint();
const o9 = r9.stdout + r9.stderr;
assert(r9.exitCode === 1, 'partial per-card coverage should exit 1. exitCode: ' + r9.exitCode + '. out: ' + o9.substring(0, 300));
assert(o9.includes('partial per-card tag coverage'), 'should say partial coverage. out: ' + o9.substring(0, 300));
console.log('  PASS');

// ---- test 10: per-card empty tags array ----
console.log('--- Test 10: per-card empty array ---');
setup();
writeDeck('card-empty.json', {
  name: 'Card Empty',
  adult: true,
  cards: [{ id: 'c1', type: 'dare', level: 8, text: 'a', tags: [] }],
});
const r10 = runLint();
const o10 = r10.stdout + r10.stderr;
assert(r10.exitCode === 0, 'empty per-card tags array is reviewed-none and should exit 0. exitCode: ' + r10.exitCode + '. out: ' + o10.substring(0, 300));
assert(o10.includes('per-card tags 1/1'), 'reviewed-none counts as covered. out: ' + o10.substring(0, 300));
console.log('  PASS');

// ---- test 10b: contradictory tag pair FAIL ----
console.log('--- Test 10b: contradictory tags ---');
setup();
writeDeck('card-contradictory.json', {
  name: 'Card Contradictory',
  adult: true,
  cards: [{ id: 'c1', type: 'dare', level: 8, text: 'a', tags: ['hands-mouth-only', 'penetration'] }],
});
const r10b = runLint();
const o10b = r10b.stdout + r10b.stderr;
assert(r10b.exitCode === 1, 'hands-mouth-only + penetration should exit 1. exitCode: ' + r10b.exitCode + '. out: ' + o10b.substring(0, 300));
assert(o10b.includes('contradictory tags'), 'should say contradictory tags. out: ' + o10b.substring(0, 300));
console.log('  PASS');

// ---- test 11: untagged cards advisory (no error) ----
console.log('--- Test 11: per-card untagged advisory ---');
setup();
writeDeck('card-untagged.json', {
  name: 'Card Untagged',
  adult: true,
  cards: [{ id: 'c1', type: 'dare', level: 8, text: 'a' }],
});
const r11 = runLint();
assert(r11.exitCode === 0, 'untagged cards should exit 0. exitCode: ' + r11.exitCode + '. out: ' + (r11.stdout + r11.stderr).substring(0, 300));
assert(r11.stdout.includes('per-card tags absent'), 'should say per-card tags absent. out: ' + r11.stdout.substring(0, 300));
console.log('  PASS');

console.log(`\n===== Results: ${passed} passed, ${failed} failed =====`);
if (failed > 0) process.exit(1);