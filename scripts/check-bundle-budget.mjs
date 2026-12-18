#!/usr/bin/env node
/**
 * check-bundle-budget.mjs — PWA/perf baseline #24 (wave-0).
 *
 * Scans dist/assets, measures the entry chunk (index-*.js) and every other chunk,
 * and exits 1 when a configured threshold in scripts/bundle-budget.json is exceeded.
 *
 * Thresholds are a regression tripwire with small headroom over the measured 2026-12-18
 * build; raising one needs a commit that says why. Run after `npm run build`.
 *
 * Usage:
 *   node scripts/check-bundle-budget.mjs           # check + verdict table (exit 1 on exceed)
 *   node scripts/check-bundle-budget.mjs --report  # full per-file size table + verdict
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = path.join(ROOT, 'dist', 'assets');
const CONFIG = path.join(ROOT, 'scripts', 'bundle-budget.json');
const REPORT = process.argv.includes('--report');

const config = JSON.parse(readFileSync(CONFIG, 'utf8'));

const fmt = (n) => `${(n / 1024).toFixed(1)} kB`;

if (!existsSync(ASSETS)) {
  console.error('check-bundle-budget: dist/assets missing — run `npm run build` first');
  process.exit(1);
}

const files = readdirSync(ASSETS).map((f) => ({
  file: f,
  bytes: readFileSync(path.join(ASSETS, f)).length,
  isJs: f.endsWith('.js'),
  isCss: f.endsWith('.css'),
}));
const js = files.filter((f) => f.isJs).sort((a, b) => b.bytes - a.bytes);
const css = files.filter((f) => f.isCss).sort((a, b) => b.bytes - a.bytes);

if (js.length === 0) {
  console.error('check-bundle-budget: no .js chunks in dist/assets');
  process.exit(1);
}

const index = js.find((f) => /^index-.*\.js$/.test(f.file));
// The entry is whatever dist/index.html actually loads — fall back to the index-*.js.
let entryFile = index?.file ?? null;
try {
  const html = readFileSync(path.join(ROOT, 'dist', 'index.html'), 'utf8');
  entryFile = (html.match(/assets\/(index-[A-Za-z0-9_-]+\.js)/) ?? [])[1] ?? entryFile;
} catch { /* fall through */ }
const entry = js.find((f) => f.file === entryFile) ?? index;

const totalJs = js.reduce((a, f) => a + f.bytes, 0);
const totalCss = css.reduce((a, f) => a + f.bytes, 0);
const largest = js[0];

// ---- table ----
console.log('check-bundle-budget — dist/assets size table');
console.log('─'.repeat(72));
console.log(`  entry (initial) JS   ${entry?.file ?? '(not found)'}  ${fmt(entry?.bytes ?? 0)}`);
console.log(`  largest JS chunk     ${largest.file}  ${fmt(largest.bytes)}`);
console.log(`  total JS (${js.length} chunks)     ${fmt(totalJs)}`);
console.log(`  total CSS (${css.length} files)    ${fmt(totalCss)}`);
console.log('─'.repeat(72));
if (REPORT) {
  console.log('per-file (js desc, then css):');
  for (const f of [...js, ...css]) {
    console.log(`  ${f.file.padEnd(52)} ${fmt(f.bytes).padStart(10)}`);
  }
  console.log('─'.repeat(72));
} else {
  console.log('per-file detail: `node scripts/check-bundle-budget.mjs --report`');
}

// ---- thresholds ----
const fails = [];
const maxIndexJs = config.initialJsMaxBytes;
const maxLargest = config.largestChunkMaxBytes;
if (!Number.isFinite(maxIndexJs) || !Number.isFinite(maxLargest)) {
  console.error('check-bundle-budget: config missing initialJsMaxBytes / largestChunkMaxBytes');
  process.exit(1);
}
const indexOver = entry ? entry.bytes > maxIndexJs : false;
const largestOver = largest.bytes > maxLargest;
if (indexOver) {
  fails.push(`initial JS ${entry.bytes}B exceeds budget ${maxIndexJs}B (${entry.file})`);
}
if (largestOver) {
  fails.push(`largest chunk ${largest.bytes}B exceeds budget ${maxLargest}B (${largest.file})`);
}

console.log('');
console.log(`  initial JS budget    ${fmt(maxIndexJs)}   ${indexOver ? 'EXCEEDS' : 'ok'}`);
console.log(`  largest chunk budget ${fmt(maxLargest)}   ${largestOver ? 'EXCEEDS' : 'ok'}`);
console.log('');

if (!entry) {
  console.error('check-bundle-budget: FAIL — no index-*.js entry found in dist/assets');
  process.exit(1);
}

if (fails.length > 0) {
  for (const f of fails) console.error(`  FAIL ${f}`);
  console.error(`check-bundle-budget: FAIL (${fails.length} over budget)`);
  process.exit(1);
}
console.log('check-bundle-budget: PASS — all budgets within limits');
process.exit(0);
