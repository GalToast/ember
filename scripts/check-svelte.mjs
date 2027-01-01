#!/usr/bin/env node
// Advisory component type gate for #348.
//
// svelte-check 4.7.8 is already a declared devDependency. The repository has a
// real inherited component-error baseline; making it blocking before those
// errors are fixed would break deploy for work unrelated to a given change.
// This gate therefore warns on the baseline and fails (in --strict mode, or
// reports NEW in advisory mode) when a component gains a diagnostic.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const strict = args.includes('--strict');
const update = args.includes('--update-baseline');
const baselineArg = args[args.indexOf('--baseline') + 1];
const baselinePath = baselineArg && !baselineArg.startsWith('--')
  ? path.resolve(root, baselineArg)
  : path.join(root, 'scripts', 'svelte-check-baseline.json');
const checker = process.env.EMBER_SVELTE_CHECK_BIN || path.join(root, 'node_modules', 'svelte-check', 'bin', 'svelte-check');

if (!existsSync(checker)) {
  console.error('svelte-check is not installed; no install was attempted (C: disk gate)');
  process.exit(1);
}

const run = spawnSync(process.execPath, [checker, '--tsconfig', 'tsconfig.json', '--output', 'human'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 32 * 1024 * 1024,
});
if (run.error) {
  console.error(`svelte-check launch failed: ${run.error.message}`);
  process.exit(1);
}
const stripAnsi = (s) => s.replace(/\x1B\[[0-9;]*[mK]/g, '');
const output = stripAnsi(`${run.stdout || ''}${run.stderr || ''}`);
const lines = output.split(/\r?\n/);
const counts = {};
for (let i = 0; i < lines.length; i += 1) {
  const match = lines[i].trim().match(/^(.*?):(\d+):(\d+)$/);
  if (!match) continue;
  const next = stripAnsi(lines[i + 1] || '').trim();
  // svelte-check 4.7.8 human output prefixes are "Warn:" / "Error:" (older versions
  // emitted "Warning:"). Accept both; the 2026-12-19 warning-burnout left trees with
  // zero Error: lines, which silently parsed as "0 files" and tripped the guard below.
  const kind = next.startsWith('Error:') ? 'errors'
    : (next.startsWith('Warning:') || next.startsWith('Warn:')) ? 'warnings' : null;
  if (!kind) continue;
  const file = path.relative(root, match[1]).replace(/\\/g, '/');
  counts[file] ||= { errors: 0, warnings: 0 };
  counts[file][kind] += 1;
}
const totals = Object.values(counts).reduce((acc, c) => {
  acc.errors += c.errors;
  acc.warnings += c.warnings;
  return acc;
}, { errors: 0, warnings: 0 });

// Crash detection: svelte-check exits 0 (clean) or 1 (diagnostics found) and
// always ends with a summary line. Anything else — signal, other exit code,
// missing summary, or summary totals that don't match what we parsed — is a
// checker crash / parser break, NOT a result. It must fail in every mode:
// previously a crash after partial output parsed as "no new diagnostics"
// and passed --strict, and --update-baseline would record the partial scan.
const summary = output.match(/svelte-check found (\d+) errors? and (\d+) warnings?(?: in (\d+) files?)?/);
const crash = (why) => {
  console.error(`svelte-check CRASHED or output unparseable (${why}, exit ${run.status}${run.signal ? ` signal ${run.signal}` : ''}) — refusing to report a verdict.`);
  console.error(output.slice(-2000));
  process.exit(1);
};
if (run.signal || (run.status !== 0 && run.status !== 1)) crash('unexpected exit');
if (!summary) crash('no summary line');
const sumErrors = Number(summary[1]);
const sumWarnings = Number(summary[2]);
const sumFiles = summary[3] === undefined ? 0 : Number(summary[3]); // files WITH problems; omitted when clean
if (sumErrors !== totals.errors || sumWarnings !== totals.warnings) {
  crash(`summary says ${sumErrors} errors/${sumWarnings} warnings, parser counted ${totals.errors}/${totals.warnings}`);
}
if (sumFiles !== Object.keys(counts).length) crash(`summary says ${sumFiles} files with problems, parser counted ${Object.keys(counts).length}`);

if (update) {
  writeFileSync(baselinePath, `${JSON.stringify({ version: 1, counts, totals }, null, 2)}\n`, 'utf8');
  console.log(`svelte-check baseline: ${totals.errors} errors / ${totals.warnings} warnings across ${Object.keys(counts).length} files`);
  process.exit(0);
}

if (!existsSync(baselinePath)) {
  console.error(`missing ${baselinePath}; run node scripts/check-svelte.mjs --update-baseline`);
  process.exit(1);
}
let baseline;
try {
  baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
} catch (error) {
  console.error(`unreadable baseline: ${error.message}`);
  process.exit(1);
}
if (baseline?.version !== 1 || !baseline.counts) {
  console.error('invalid svelte-check baseline version');
  process.exit(1);
}

const newEntries = Object.entries(counts).filter(([file, c]) => {
  const prior = baseline.counts[file] || { errors: 0, warnings: 0 };
  return c.errors > prior.errors || c.warnings > prior.warnings;
});
console.log(`svelte-check advisory: ${totals.errors} errors / ${totals.warnings} warnings across ${Object.keys(counts).length} files`);
// A clean tree (0 diagnostics) is a PASS, not a broken scan — the old
// zero-diagnostic-file guard made fixing the last warnings a permanent red.
// Broken scans are caught above via the summary line (files scanned > 0).
if (newEntries.length) {
  console.error('NEW component diagnostics:');
  for (const [file, c] of newEntries) console.error(`  ${file}: ${c.errors} error(s), ${c.warnings} warning(s)`);
  process.exit(strict ? 1 : 0);
}
console.log('svelte-check: no new diagnostics beyond baseline');
process.exit(0);
