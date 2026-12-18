#!/usr/bin/env node
/**
 * Chunk-size budget gate (top-25 #13): first paint and the lazy deck payloads
 * have no asserted ceiling, so a new eager import can regress them silently.
 *
 * Budgets (bytes, measured on dist/assets after a production build; the
 * 2026-12-15 build measured index 151,092 / extreme 590,205):
 *   index-*.js        <= 200,000  (entry + shared chunks: first paint)
 *   assets total .js  <= 2,200,000  (raised 2026-12-18 from 2,100,000: A Life +40 events ≈ +60KB, M1 shared CSS)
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
  totalJsBytesMax: 2_200_000,
  singleChunkBytesMax: 700_000,
};

export function measureChunks(dir = ASSETS) {
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
  const sizes = files
    .map((f) => ({ file: f, bytes: readFileSync(path.join(dir, f)).length }))
    .sort((a, b) => b.bytes - a.bytes);
  const index = sizes.find((s) => /^index-/.test(s.file));
  return {
    indexBytes: index?.bytes ?? 0,
    totalJsBytes: sizes.reduce((n, s) => n + s.bytes, 0),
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
  return fails;
}

const isMain = (() => {
  try { return import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href; } catch { return false; }
})();

if (isMain) {
  const m = measureChunks();
  const fails = checkBudgets(m);
  if (m) {
    console.log(`chunks: index ${m.indexBytes}B (budget ${BUDGETS.indexBytesMax}) · total JS ${m.totalJsBytes}B (budget ${BUDGETS.totalJsBytesMax}) · largest ${m.largest?.file} ${m.largest?.bytes}B (budget ${BUDGETS.singleChunkBytesMax})`);
    for (const s of m.files.slice(0, 3)) console.log(`  ${s.file} ${s.bytes}B`);
  }
  if (fails.length) {
    for (const f of fails) console.error(`FAIL chunk budget — ${f}`);
    process.exit(1);
  }
  console.log('chunk budgets OK');
}
