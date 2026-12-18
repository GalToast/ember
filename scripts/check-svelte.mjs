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
const checker = path.join(root, 'node_modules', 'svelte-check', 'bin', 'svelte-check');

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
  const kind = next.startsWith('Error:') ? 'errors' : (next.startsWith('Warning:') || next.startsWith('Warn:')) ? 'warnings' : null;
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

// Verify svelte-check ran successfully and produced expected summary output.
// Zero diagnostics is a valid result (clean code), not a parse failure.
if (run.status !== 0 || !/svelte-check found \d+ errors? and \d+ warnings?/.test(output)) {
  console.error('svelte-check failed or produced unexpected output:');
  console.error(output.slice(-500));
  process.exit(1);
}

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
// 2026-12-18 (pi-main): a zero-file scan is a BROKEN scan, not a clean one - another lane ran
// this from /tmp and got '0 errors across 0 files' with a success exit. Refuse it.
// Guard: if no per-file diagnostics were parsed, only accept when svelte-check itself reported a clean 0/0 summary.
const cleanZero = /svelte-check found 0 errors? and 0 warnings?/.test(output);
if (Object.keys(counts).length === 0 && !cleanZero) {
  console.error('svelte-check scanned ZERO files - run it from the repo root; refusing to report success.');
  process.exit(1);
}
if (newEntries.length) {
  console.error('NEW component diagnostics:');
  for (const [file, c] of newEntries) console.error(`  ${file}: ${c.errors} error(s), ${c.warnings} warning(s)`);
  process.exit(strict ? 1 : 0);
}
console.log('svelte-check: no new diagnostics beyond baseline');
process.exit(0);
