/**
 * Run every tests/*.journey.mjs against a local preview; stop on first failure.
 *
 *   node scripts/run-journeys.mjs                    all suites
 *   node scripts/run-journeys.mjs --only=matrix      suites whose filename contains "matrix"
 *   node scripts/run-journeys.mjs --list             print the selection and exit (no browser)
 *   node scripts/run-journeys.mjs --list --only=a11y
 *
 * `--only` exists because a full pass is ~4 minutes and debugging one suite meant paying for all 19.
 *
 * A filter that matches NOTHING is an error, not a pass. This is the failure mode that made three other
 * gates in this repo fake-green (a script reading a hardcoded directory, a lint scoped by a constant that
 * never carried the value): "0 suites ran" must never print as "ALL ... PASS". Exit 2 says so explicitly.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const args = process.argv.slice(2);
const onlyArg = args.find((a) => a.startsWith('--only='));
const only = onlyArg ? onlyArg.slice('--only='.length) : '';
const listOnly = args.includes('--list');

const all = readdirSync('tests')
  .filter((f) => f.endsWith('.journey.mjs'))
  .sort();
const files = only ? all.filter((f) => f.includes(only)) : all;

if (only && files.length === 0) {
  console.error(`no journey suite matches --only=${only}`);
  console.error(`available: ${all.join(', ')}`);
  process.exit(2);
}

if (listOnly) {
  for (const f of files) console.log(f);
  console.log(`${files.length} of ${all.length} suite(s) selected${only ? ` (--only=${only})` : ''}`);
  process.exit(0);
}

let failed = 0;
for (const f of files) {
  const r = spawnSync('node', [`tests/${f}`], { stdio: 'inherit', timeout: 300000 });
  if (r.status !== 0) {
    console.error(`JOURNEY FAILED: ${f}`);
    failed++;
    break;
  }
}
console.log(
  failed
    ? `\n${failed} of ${files.length} selected journey suite(s) FAILED`
    : `\nALL ${files.length}${only ? ` SELECTED (--only=${only})` : ''} JOURNEY SUITES PASS`,
);
process.exit(failed ? 1 : 0);
