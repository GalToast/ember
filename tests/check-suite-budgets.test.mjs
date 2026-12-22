/** check-suite-budgets.test.mjs
 * Simple unit test for check-suite-budgets.mjs
 * Verifies the checker exits 0 on the current consistent ledger,
 * and exits 1 when the ledger has inconsistent budget data.
 */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); // repo root, not tests/

function runChecker(ledgerPath) {
  const result = spawnSync(process.execPath, [
    path.join(ROOT, 'scripts', 'check-suite-budgets.mjs'),
  ], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, LEDGER_PATH: ledgerPath } });
  return result.status;
}

const ledgerPath = path.join(ROOT, 'docs', 'suite-runtime-budgets.json');
const badLedgerPath = path.join(ROOT, 'docs', 'suite-runtime-budgets.bad.json');

// Test 1: exits 0 on consistent ledger
const exitCode0 = runChecker(ledgerPath);
console.log(`Test 1 - exit 0 on consistent ledger: ${exitCode0 === 0 ? 'PASS' : 'FAIL'} (exitCode=${exitCode0})`);
if (exitCode0 !== 0) process.exit(1);

// Test 2: exits 1 on inconsistent ledger
const badLedger = {
  suites: [
    { name: 'test-suite', measured_seconds: 5, proposed_budget_seconds: 99 },
  ],
};
fs.writeFileSync(badLedgerPath, JSON.stringify(badLedger, null, 2));
const exitCode1 = runChecker(badLedgerPath);
const test2Pass = exitCode1 === 1;
console.log(`Test 2 - exit 1 on inconsistent ledger: ${test2Pass ? 'PASS' : 'FAIL'} (exitCode=${exitCode1})`);
fs.unlinkSync(badLedgerPath);

if (!test2Pass) process.exit(1);

console.log('\nAll unit tests passed!');