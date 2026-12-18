/**
 * Color-token-lint test — validates the pure parseColour function
 * via synthetic strings.
 *
 * Usage: node --experimental-strip-types --no-warnings tests/color-token-lint.test.mjs
 */

import { parseColour } from '../scripts/color-parser.mjs';

// -- Synthetic test strings --

// These should PASS (no raw colours)
const tokenPasses = [
  // Token reference via var()
  'color: var(--ember)',
  'background: var(--card-bg)',
  'border: 1px solid var(--ink)',
  // Plain colour keywords
  'color: red',
  'background: blue',
  'font-size: 14px',
  // RGB inside var()
  'background: rgba(var(--color), 0.5)',
  // No colour literals
  'display: flex',
  'margin: 0 auto',
];

// These should FAIL (raw hex or rgb/rgba)
const tokenFails = [
  // Raw hex #RGB and #RRGGBB
  '#ff0000',
  '#f00',
  '#abcdef',
  '#fff',
  'background: #ff0000',
  'color: #abc',
  // Raw rgb()/rgba()
  'rgb(255, 0, 0)',
  'rgba(255, 0, 0, 0.5)',
  'background: rgb(0, 128, 255)',
  'color: rgba(100, 100, 100, 0.8)',
];

let passed = 0;
let failed = 0;

// Test passes
for (const str of tokenPasses) {
  const result = parseColour(str);
  if (result === 'ok') {
    passed++;
  } else {
    failed++;
    console.error(`FAIL: expected 'ok' for "${str}" but got "${result}"`);
  }
}

// Test fails
for (const str of tokenFails) {
  const result = parseColour(str);
  if (result !== 'ok') {
    passed++; // still count as passed since we expected a fail
  } else {
    failed++;
    console.error(`FAIL: expected raw-colour detection for "${str}" but got "ok"`);
  }
}

// Summary
const total = tokenPasses.length + tokenFails.length;
console.log(`\nColor-token-lint tests: ${passed}/${total} passed`);
if (failed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}