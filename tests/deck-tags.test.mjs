// Unit test for scripts/lint-deck-tags.mjs
// Verifies: valid pass, dup fail, malformed fail, untagged deck advisory

import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DECKS_DIR = join(os.tmpdir(), 'ember-deck-test-fixtures');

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
    const result = execFileSync(process.execPath, ['scripts/lint-deck-tags.mjs'], {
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
assert(r2.exitCode !== 0, 'duplicate tags should exit non-zero');
assert((r2.stdout + r2.stderr).includes('duplicate tag'), 'should mention duplicate tag');
console.log('  PASS');

// ---- test 3: malformed tag fail ----
console.log('--- Test 3: malformed tag fail ---');
setup();
writeDeck('bad-deck.json', {
  name: 'Bad Tags',
  adult: true,
  tags: ['Kinky Stuff!', 'ok-tag'],
});
const r3 = runLint();
assert(r3.exitCode !== 0, 'malformed tag should exit non-zero');
assert(/does not match|invalid tag/.test(r3.stdout + r3.stderr), 'should mention invalid tag');
console.log('  PASS');

// ---- test 4: untagged deck advisory ----
console.log('--- Test 4: untagged deck advisory ---');
setup();
writeDeck('untagged-deck.json', {
  name: 'Untagged',
  adult: true,
});
const r4 = runLint();
assert(r4.exitCode === 0, 'untagged deck should exit 0 (advisory)');
assert(r4.stdout.includes('no tags array present'), 'should report no tags present');
console.log('  PASS');

console.log(`\nDECK-TAGS PASS (${passed} checks)`);
