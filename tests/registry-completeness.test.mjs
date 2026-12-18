/**
 * Registry completeness test — static text parsing, no .svelte imports.
 *
 * Verifies:
 *   1. Every minigame in content/games.json is mapped in registry.ts
 *   2. The reducer file path referenced in registry.ts exists
 *   3. At least one of tests/<id>.test.mjs / tests/<mapped>.test.mjs exists
 *   4. No registry entry exists for an id NOT in games.json minigames
 *   5. All 7 minigames (life/blind-draw/signal/cascade/trade/hot-cold/stack)
 *      have corresponding test files with actual names
 *
 * Usage: node --experimental-strip-types --no-warnings tests/registry-completeness.test.mjs
 */

import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Resolve from this file, never a worker worktree path (deploy CI checkout is elsewhere).
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// --- 1. Read games.json minigames ---

const gamesData = JSON.parse(readFileSync(ROOT + '/content/games.json', 'utf-8'));
const minigames = gamesData.games.filter((g) => g.kind === 'minigame');
const minigameIds = new Set(minigames.map((g) => g.id));

// --- 2. Read registry.ts as text and parse mappings ---

const registryText = readFileSync(ROOT + '/src/lib/minigames/registry.ts', 'utf-8');

// Extract mappings: id -> reducer path
// Parse the MINIGAMES object: id: { component: ..., reducer: 'path' }
// Handles both quoted (blind-draw) and unquoted (cascade) ids
const registryMapping = {};

// Pattern for quoted ids like 'blind-draw': { reducer: 'path' }
const mapRegex1 = /'([\w-]+)'\s*:\s*\{[^}]*reducer\s*:\s*['"]([^'"]+)['"]/g;
// Pattern for unquoted ids like cascade: { reducer: 'path' }
const mapRegex2 = /([\w-]+)\s*:\s*\{[^}]*reducer\s*:\s*['"]([^'"]+)['"]/g;

let match;
while ((match = mapRegex1.exec(registryText)) !== null) {
  const id = match[1];
  const reducerPath = match[2];
  registryMapping[id] = reducerPath;
}
while ((match = mapRegex2.exec(registryText)) !== null) {
  const id = match[1];
  const reducerPath = match[2];
  registryMapping[id] = reducerPath;
}

// --- 3. Check: every minigame id is mapped in registry ---

const unmappedIds = [];
for (const id of minigameIds) {
  if (!registryMapping[id]) {
    unmappedIds.push(id);
  }
}
if (unmappedIds.length > 0) {
  console.error('FAIL: minigame ids not mapped in registry.ts:', unmappedIds.join(', '));
  process.exit(1);
}
console.log('PASS: all ' + minigameIds.size + ' minigame ids are mapped in registry.ts');

// --- 4. Check: reducer file paths referenced exist ---

const missingReducers = [];
for (const [id, reducerPath] of Object.entries(registryMapping)) {
  const fullPath = ROOT + '/' + reducerPath;
  if (!existsSync(fullPath)) {
    missingReducers.push({ id, reducerPath, fullPath });
  }
}
if (missingReducers.length > 0) {
  console.error('FAIL: missing reducer file paths:');
  for (const m of missingReducers) {
    console.error('  - ' + m.id + ': ' + m.reducerPath + ' (not found)');
  }
  process.exit(1);
}
console.log('PASS: all reducer file paths exist');

// --- 5. Check: at least one test file exists per minigame ---

const missingTests = [];
for (const id of minigameIds) {
  const testFile = ROOT + '/tests/' + id + '.test.mjs';
  const journeyFile = ROOT + '/tests/' + id + '.journey.mjs';

  let hasTest = false;
  if (existsSync(testFile)) hasTest = true;
  if (existsSync(journeyFile)) hasTest = true;

  if (!hasTest) {
    missingTests.push({ id, suggestedTest: id + '.test.mjs' });
  }
}
if (missingTests.length > 0) {
  console.error('FAIL: missing test files for:');
  for (const m of missingTests) {
    console.error('  - ' + m.id + ' (expected ' + m.suggestedTest + ')');
  }
  process.exit(1);
}
console.log('PASS: all ' + minigameIds.size + ' minigames have test files');

// --- 6. Check: no registry entry for id NOT in games.json minigames ---

const extraRegistryIds = [];
for (const id of Object.keys(registryMapping)) {
  if (!minigameIds.has(id)) {
    extraRegistryIds.push(id);
  }
}
if (extraRegistryIds.length > 0) {
  console.error('FAIL: registry entries for ids NOT in games.json minigames:', extraRegistryIds.join(', '));
  process.exit(1);
}
console.log('PASS: no registry entries for ids outside games.json minigames');

// --- 7. Verify all 8 minigames with their actual test names ---

const expectedMinigames = ['life', 'blind-draw', 'signal', 'cascade', 'trade', 'hot-cold', 'stack', 'compliment-rally'];
const actualMinigames = Array.from(minigameIds).sort();

let testNamesOk = true;
for (const id of expectedMinigames) {
  const testFile = ROOT + '/tests/' + id + '.test.mjs';
  const journeyFile = ROOT + '/tests/' + id + '.journey.mjs';
  if (!existsSync(testFile)) {
    console.error('FAIL: expected ' + id + '.test.mjs not found');
    testNamesOk = false;
  }
  // journey files are required for all minigames except compliment-rally (promoted from prompt, no journey yet)
  if (id !== 'compliment-rally' && !existsSync(journeyFile)) {
    console.error('FAIL: expected ' + id + '.journey.mjs not found');
    testNamesOk = false;
  }
}
if (testNamesOk) {
  console.log('PASS: all 8 minigames have .test.mjs (7 also have .journey.mjs)');
} else {
  process.exit(1);
}

// Summary
console.log('\nRegistry completeness: ALL CHECKS PASSED');
process.exit(0);