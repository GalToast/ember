#!/usr/bin/env node
/** check-suite-budgets.mjs
 * Reads docs/suite-runtime-budgets.json and exits 1 when any suite
 * exceeds its proposed budget (proposed_budget !== 2 * measured rounded up).
 * Exit 0 means all budget calculations are consistent.
 *
 * Usage: node scripts/check-suite-budgets.mjs
 *        node scripts/check-suite-budgets.mjs --check-ledger <path>
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// --check-ledger <path> was documented but never parsed: the checker always
// read the default ledger, so pointing it at another ledger silently
// validated the wrong file and reported green.
const argv = process.argv.slice(2);
let ledgerArg = null;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--check-ledger') {
    if (!argv[i + 1]) { console.error('FAIL: --check-ledger needs a path'); process.exit(2); }
    ledgerArg = argv[++i];
  } else {
    console.error(`FAIL: unknown argument ${argv[i]}`);
    process.exit(2);
  }
}
const LEDGER_PATH = ledgerArg
  ? path.resolve(ledgerArg)
  : process.env.LEDGER_PATH || path.join(ROOT, 'docs', 'suite-runtime-budgets.json');

function roundUp(x) { return Math.floor(x) === x ? x : Math.floor(x) + 1; }

function calculateBudget(measured) {
  return roundUp(2 * measured);
}

function main() {
  let raw;
  try {
    raw = readFileSync(LEDGER_PATH, 'utf8');
  } catch (e) {
    console.error(`FAIL: cannot read ledger ${LEDGER_PATH}: ${e.message}`);
    process.exit(1);
  }

  let json;
  try {
    json = JSON.parse(raw);
  } catch (e) {
    console.error(`FAIL: ${LEDGER_PATH} is not valid JSON: ${e.message}`);
    process.exit(1);
  }

  const suites = json?.suites;
  if (!Array.isArray(suites)) {
    console.error('FAIL: ledger has no suites array');
    process.exit(1);
  }

  let allGood = true;
  for (const s of suites) {
    const { name, measured_seconds, proposed_budget_seconds } = s;
    if (name == null || measured_seconds == null || proposed_budget_seconds == null) {
      console.error(`FAIL: suite entry missing required fields: ${JSON.stringify(s)}`);
      allGood = false;
      continue;
    }
    const expected = calculateBudget(measured_seconds);
    if (proposed_budget_seconds !== expected) {
      console.error(`FAIL: ${name} — proposed_budget=${proposed_budget_seconds} but expected=${expected} (2 * ${measured_seconds} rounded up)`);
      allGood = false;
    }
  }

  if (allGood) {
    console.log(`OK: all ${suites.length} suite budget calculations are consistent in ${LEDGER_PATH}`);
    process.exit(0);
  } else {
    console.error(`FAIL: some suite budget calculations are inconsistent`);
    process.exit(1);
  }
}

main();