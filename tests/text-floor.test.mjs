/**
 * Text-floor test — validates the pure findSub12px function
 * via synthetic CSS strings.
 *
 * Usage: node --experimental-strip-types --no-warnings tests/text-floor.test.mjs
 */

import { findSub12px } from '../scripts/text-floor-parser.mjs';

// -- Synthetic test strings — should PASS (no sub-12px declarations) --
const passes = [
  'font-size: 12px; color: red;',
  'font-size: 13px; font-weight: bold;',
  'font-size: 14px; line-height: 1.5;',
  'font-size: var(--token); color: blue;',
  'color: red; background: white;',
  'no font sizes here',
  'font-size: 15.5px;',
  'font-size: 12.1px;',
];

// -- Synthetic test strings — should FAIL (have sub-12px declarations) --
const fails = [
  'font-size: 11px;',
  'font-size: 10px;',
  'font-size: 9.5px;',
  'font-size: 1px; font-size: 5px;',
  'p { font-size: 11px; }',
];

let passed = 0;
let failed = 0;

// Test passes
for (const str of passes) {
  const result = findSub12px(str);
  if (result.length === 0) {
    passed++;
  } else {
    failed++;
    console.error(`FAIL: expected no sub-12px for "${str}" but got ${result.length} declarations: ${result.map(r => 'font-size: ' + r.value + 'px').join(', ')}`);
  }
}

// Test fails
for (const str of fails) {
  const result = findSub12px(str);
  if (result.length > 0) {
    passed++; // expected failure detected
  } else {
    failed++;
    console.error(`FAIL: expected sub-12px detection for "${str}" but got "ok"`);
  }
}

// Summary
const total = passes.length + fails.length;
console.log(`\nText-floor tests: ${passed}/${total} passed`);
if (failed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}