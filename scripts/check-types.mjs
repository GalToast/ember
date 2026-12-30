#!/usr/bin/env node
/**
 * Baseline-gated type/svelte check for Ember.
 *
 * Runs `svelte-check` in machine-verbose mode and compares a multiset of stable
 * diagnostic signatures against `scripts/type-check-baseline.json`. Pre-existing
 * diagnostics are allowed; any NEW diagnostic (or a count increase for an
 * existing signature) fails the gate. Fixed baseline entries are reported but do
 * not fail; regenerate the baseline with `--update-baseline` when convenient.
 *
 * Signatures intentionally ignore line/column positions:
 *   relative-file | severity | code | normalized-message
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(scriptDir, '..');
const baselinePath = resolve(scriptDir, 'type-check-baseline.json');
const update = process.argv.includes('--update-baseline');
const injectProbe = process.argv.includes('--inject-probe');

// EMBER_SVELTE_CHECK_BIN: test seam for crash fixtures (tests/type-check-gate).
const svelteCheckBin = process.env.EMBER_SVELTE_CHECK_BIN
  || resolve(root, 'node_modules', 'svelte-check', 'bin', 'svelte-check');
const args = [
  svelteCheckBin,
  '--tsconfig', 'tsconfig.json',
  '--config', 'vite.config.ts',
  '--output', 'machine-verbose',
  '--threshold', 'error',
  '--fail-on-warnings', 'false',
];

const run = spawnSync(process.execPath, args, {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 32 * 1024 * 1024,
});

if (run.error) {
  console.error(`[check-types] unable to run svelte-check: ${run.error.message}`);
  process.exit(1);
}

const output = `${run.stdout || ''}${run.stderr ? `\n${run.stderr}` : ''}`;

function normalizeFilename(filename) {
  const absolute = resolve(root, String(filename || '').replace(/\\/g, sep));
  return relative(root, absolute).split(sep).join('/');
}

function normalizeMessage(message) {
  return String(message || '').replace(/\r\n?/g, '\n').replace(/\s+/g, ' ').trim();
}

const diagnostics = [];
for (const line of String(run.stdout || '').split(/\r?\n/)) {
  const start = line.indexOf('{');
  if (start < 0) continue;
  try {
    const entry = JSON.parse(line.slice(start));
    if (entry?.type === 'ERROR') diagnostics.push(entry);
  } catch {
    // Non-JSON lines are svelte-check startup/npm noise; ignored.
  }
}

// #88: a checker that crashes PARTWAY emits some diagnostics and exits
// non-zero; the old guard only failed when ZERO diagnostics parsed, so a
// crash after the baseline-known errors passed as a clean gate. Require
// svelte-check's own completion record (`<ts> COMPLETED n FILES e ERRORS
// ...`) and require its error count to match what we parsed.
const completed = String(run.stdout || '').match(/COMPLETED\s+(\d+)\s+FILES\s+(\d+)\s+ERRORS\s+(\d+)\s+WARNINGS/);
if (!completed) {
  console.error(`[check-types] svelte-check did not complete (exit ${run.status}, ${diagnostics.length} diagnostic(s) parsed, no COMPLETED record) — treating partial output as failure:`);
  console.error(output.trim().slice(-8000));
  process.exit(1);
}
if (Number(completed[2]) !== diagnostics.length) {
  console.error(`[check-types] svelte-check reported ${completed[2]} ERRORS but ${diagnostics.length} diagnostic(s) parsed — output was truncated or unparseable, refusing to gate on it.`);
  process.exit(1);
}
if (Number(completed[1]) === 0) {
  console.error('[check-types] svelte-check completed over 0 FILES — tsconfig/workspace resolution broke, refusing a vacuous pass.');
  process.exit(1);
}

// Regression-only: exercises the baseline comparison without mutating the shared tree.
if (injectProbe) {
  diagnostics.push({
    type: 'ERROR',
    filename: 'src/__type_check_injected_probe__.ts',
    code: 99999,
    message: 'Injected probe diagnostic for gate regression test',
  });
}

function signature(entry) {
  return [
    normalizeFilename(entry.filename),
    'ERROR',
    entry.code === undefined ? '' : String(entry.code),
    normalizeMessage(entry.message),
  ].join(' | ');
}

const current = new Map();
for (const entry of diagnostics) {
  const key = signature(entry);
  current.set(key, (current.get(key) || 0) + 1);
}

function sortedEntries(map) {
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
}

if (update && injectProbe) {
  console.error('[check-types] --update-baseline and --inject-probe cannot be combined.');
  process.exit(1);
}

if (update) {
  const baseline = {
    version: 1,
    signature: 'relative-file | ERROR | code | normalized-message',
    diagnostics: Object.fromEntries(sortedEntries(current)),
  };
  writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`, 'utf8');
  console.log(`[check-types] baseline updated: ${baselinePath} (${current.size} signatures, ${diagnostics.length} diagnostics)`);
  process.exit(0);
}

let baseline;
try {
  baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
} catch (err) {
  console.error(`[check-types] missing/invalid baseline ${baselinePath}: ${err.message}`);
  console.error('[check-types] run: npm run check:types:update');
  process.exit(1);
}

const approved = new Map(Object.entries(baseline.diagnostics || {}));
const newEntries = [];
let newCount = 0;
let fixedCount = 0;

for (const [key, count] of sortedEntries(current)) {
  const allowed = approved.get(key) || 0;
  if (count > allowed) {
    const extra = count - allowed;
    newCount += extra;
    newEntries.push({ key, count, allowed, extra });
  }
}

for (const [key, count] of approved) {
  const now = current.get(key) || 0;
  if (now < count) fixedCount += count - now;
}

console.log(`[check-types] errors=${diagnostics.length} signatures=${current.size} baseline=${[...approved.values()].reduce((a, b) => a + b, 0)} new=${newCount} fixed=${fixedCount}`);
if (fixedCount > 0) {
  console.log(`[check-types] ${fixedCount} baseline diagnostic(s) no longer present; run npm run check:types:update to clean the baseline.`);
}
if (newEntries.length > 0) {
  for (const item of newEntries) {
    console.error(`[check-types] NEW ${item.extra}x: ${item.key}`);
  }
  console.error('[check-types] FAIL: new type/svelte diagnostics are not in the baseline.');
  process.exit(1);
}

console.log('[check-types] PASS: no new type/svelte diagnostics.');
process.exit(0);
