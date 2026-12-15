// Unit test for scripts/lint-deck-tags.mjs
// Verifies: valid pass, dup fail, malformed fail, untagged deck advisory
// ESM module using import assertions

import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

// Portable paths (2026-12-15): hardcoded '/c/Program Files/nodejs/node' +
// main-tree cwd + 'c:/tmp/...' only worked on one Windows box and ENOENT'd
// everywhere else (local + CI). Use process.execPath, repo root from this
// file, and the OS temp dir.
const ROOT = resolve(import.meta.dirname, '..');
const DECKS_DIR = resolve(tmpdir(), 'ember-deck-test-fixtures');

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

console.log(`\n===== Results: ${passed} passed, ${failed} failed =====`);
if (failed > 0) process.exit(1);