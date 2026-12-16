#!/usr/bin/env node
/**
 * Chunk-size budget gate (top-25 #13): first paint and the lazy deck payloads
 * have no asserted ceiling, so a new eager import can regress them silently.
 *
 * Budgets (bytes, measured on dist/assets after a production build; the
 * 2026-12-15 build measured index 151,092 / extreme 590,205):
 *   index-*.js        <= 200,000  (entry + shared chunks: first paint)
 *   assets total .js  <= 2,100,000
 *   any single chunk  <= 700,000  (extreme deck JSON is the known big one)
 *
 * Raise a budget only with a commit that says why (in the commit message);
 * the numbers are a regression tripwire, not a target.
 * Run automatically from postbuild; standalone: node scripts/check-chunks.mjs
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = path.join(ROOT, 'dist/assets');

export const BUDGETS = {
  indexBytesMax: 200_000,
  // Ratcheted 2026-12-16 (next-50 #38): measured total JS 1,336,884B +
  // ~16% headroom (was 2.1M — a cap so loose it could never fire).
  totalJsBytesMax: 1_550_000,
  singleChunkBytesMax: 700_000,
  // CSS ratchet same date: measured 151,306B total CSS + ~32% headroom.
  // First CSS budget — CSS previously had no ceiling at all.
  totalCssBytesMax: 200_000,
};

export function measureChunks(dir = ASSETS) {
  if (!existsSync(dir)) return null;
  const cssBytes = readdirSync(dir)
    .filter((f) => f.endsWith('.css'))
    .reduce((n, f) => n + readFileSync(path.join(dir, f)).length, 0);
  const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
  const sizes = files
    .map((f) => ({ file: f, bytes: readFileSync(path.join(dir, f)).length }))
    .sort((a, b) => b.bytes - a.bytes);
  const index = sizes.find((s) => /^index-/.test(s.file));
  return {
    indexBytes: index?.bytes ?? 0,
    totalJsBytes: sizes.reduce((n, s) => n + s.bytes, 0),
    totalCssBytes: cssBytes,
    largest: sizes[0] ?? null,
    files: sizes,
  };
}

export function checkBudgets(measured, budgets = BUDGETS) {
  const fails = [];
  if (!measured) return ['dist/assets missing — run npm run build first'];
  if (measured.indexBytes > budgets.indexBytesMax) {
    fails.push(`index chunk ${measured.indexBytes}B exceeds budget ${budgets.indexBytesMax}B (first-paint regression)`);
  }
  if (measured.totalJsBytes > budgets.totalJsBytesMax) {
    fails.push(`total JS ${measured.totalJsBytes}B exceeds budget ${budgets.totalJsBytesMax}B`);
  }
  if (measured.largest && measured.largest.bytes > budgets.singleChunkBytesMax) {
    fails.push(`largest chunk ${measured.largest.file} ${measured.largest.bytes}B exceeds budget ${budgets.singleChunkBytesMax}B`);
  }
  if (budgets.totalCssBytesMax != null && (measured.totalCssBytes ?? 0) > budgets.totalCssBytesMax) {
    fails.push(`total CSS ${measured.totalCssBytes}B exceeds budget ${budgets.totalCssBytesMax}B`);
  }
  return fails;
}

const isMain = (() => {
  try { return import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href; } catch { return false; }
})();

if (isMain) {
  const m = measureChunks();
  const fails = checkBudgets(m);
  if (m) {
    console.log(`chunks: index ${m.indexBytes}B (budget ${BUDGETS.indexBytesMax}) · total JS ${m.totalJsBytes}B (budget ${BUDGETS.totalJsBytesMax}) · total CSS ${m.totalCssBytes ?? 0}B (budget ${BUDGETS.totalCssBytesMax}) · largest ${m.largest?.file} ${m.largest?.bytes}B (budget ${BUDGETS.singleChunkBytesMax})`);
    for (const s of m.files.slice(0, 3)) console.log(`  ${s.file} ${s.bytes}B`);
  }
  if (fails.length) {
    for (const f of fails) console.error(`FAIL chunk budget — ${f}`);
    process.exit(1);
  }
  console.log('chunk budgets OK');
}
