/**
 * Base-deck art id shape (Blocker B0, 2026-12-20).
 *
 * The keeper-frame pipelines recognised only [A-Z]{3}-\d{3} (and, per site,
 * inferno-\d{3}); the base decks' lowercase ids — spark-001, closer-001,
 * slowburn-001, afterdark-001, curious-001, mindfuck-001 — fell through
 * seed/registry/staging/corpus/art-free-gate matchers, so keepers for those
 * decks could never be recognised.
 *
 * The scripts cannot be imported (seed-art runs top-level immediately and
 * would touch art-local/; the others exit in main()), so this test slices the
 * real matcher sources out of the files and evals them — the same
 * source-pinning trick art-loading.test.mjs uses for src/lib/art.ts. If a
 * matcher is renamed or removed, the source pin fails loudly instead of
 * testing a copy.
 */
import { readFileSync } from 'node:fs';
import { basename, extname } from 'node:path';

let failed = 0;
let checks = 0;
const ok = (name, cond, detail = '') => {
  checks++;
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

/** Cut a function declaration out of source by brace counting (bodies here
 *  contain only balanced braces — \d{3} quantifiers — so naive depth counting
 *  is safe). Returns the whole `function name(params) { ... }` text incl. any
 *  `export ` prefix (callers strip it when needed). */
function sliceFn(source, fnName) {
  const decl = source.indexOf(`function ${fnName}(`);
  if (decl < 0) return null;
  let i = source.indexOf('{', decl);
  let depth = 0;
  for (let j = i; j < source.length; j++) {
    if (source[j] === '{') depth++;
    else if (source[j] === '}') {
      depth--;
      if (depth === 0) return source.slice(decl, j + 1);
    }
  }
  return null;
}

/** Cut a one-line `const NAME = /.../;` or `const NAME = (x) => ...;` value. */
function sliceConst(source, name) {
  const line = source.split('\n').find((l) => l.includes(`const ${name} =`));
  if (!line) return null;
  const expr = line.slice(line.indexOf('=') + 1).trim().replace(/;$/, '');
  return new Function(`return (${expr})`)();
}

const evalFn = (decl, deps = {}) => {
  const names = Object.keys(deps);
  const fn = new Function(...names, `"use strict";\nreturn (${decl})`);
  return fn(...names.map((n) => deps[n]));
};

const seedSrc = read('../scripts/seed-art.mjs');
const registrySrc = read('../scripts/build-art-registry.mjs');
const queueSrc = read('../scripts/build-staging-queue.mjs');
const corpusSrc = read('../scripts/check-corpus.mjs');
const gateSrc = read('../scripts/assert-no-art.mjs');
const artTSSrc = read('../src/lib/art.ts');

// --- source pins: the matcher sources must carry the widened shape ---
for (const [label, src] of [
  ['scripts/seed-art.mjs', seedSrc],
  ['scripts/build-art-registry.mjs', registrySrc],
  ['scripts/build-staging-queue.mjs', queueSrc],
  ['scripts/check-corpus.mjs', corpusSrc],
  // 2026-12-25: assert-no-art.mjs now guards git tracking only; its STAGED/COMFY
  // matcher constants are retained below for these id-shape pins.
  ['src/lib/art.ts', artTSSrc],
]) {
  const missing = ['spark', 'closer', 'slowburn', 'afterdark', 'curious', 'mindfuck']
    .filter((w) => !src.includes(w));
  ok(`${label} widened (all six base decks named)`, missing.length === 0, missing.join(','));
  ok(`${label} keeps [A-Z]{3}-\\d{3}`, src.includes('[A-Z]{3}-\\d{3}'));
  ok(`${label} keeps inferno-\\d{3}`, src.includes('inferno-\\d{3}'));
}

// --- extract the real matchers ---
const seedCardOf = evalFn(sliceFn(seedSrc, 'cardOf'), { basename, extname });
const registryCardOf = evalFn(sliceFn(registrySrc, 'cardOf'), { basename, extname });
const queueCardId = evalFn(sliceFn(queueSrc, 'cardIdFromFilename').replace(/^export\s+/, ''));
const corpusCardId = evalFn(sliceFn(corpusSrc, 'cardIdFromFilename').replace(/^export\s+/, ''));
const suffixOf = sliceConst(queueSrc, 'suffixOf');
const RESOLVABLE_ART_ID = sliceConst(registrySrc, 'RESOLVABLE_ART_ID');
const STAGED = sliceConst(gateSrc, 'STAGED');
const COMFY = sliceConst(gateSrc, 'COMFY');

ok('seed-art.mjs cardOf extracted', typeof seedCardOf === 'function');
ok('build-art-registry.mjs cardOf extracted', typeof registryCardOf === 'function');
ok('build-staging-queue.mjs cardIdFromFilename extracted', typeof queueCardId === 'function');
ok('check-corpus.mjs cardIdFromFilename extracted', typeof corpusCardId === 'function');
ok('build-art-registry.mjs RESOLVABLE_ART_ID extracted', RESOLVABLE_ART_ID instanceof RegExp);
ok('build-staging-queue.mjs suffixOf extracted', typeof suffixOf === 'function');
ok('assert-no-art.mjs STAGED extracted', STAGED instanceof RegExp);
ok('assert-no-art.mjs COMFY extracted', COMFY instanceof RegExp);

const BASE = ['spark-001', 'closer-001', 'slowburn-001', 'afterdark-001', 'curious-001', 'mindfuck-001'];
const CLASSIC = ['EXN-001', 'EXA-001'];
const INFERNO = ['inferno-001', 'inferno-002'];
const FILENAME_MATCHERS = [
  ['seed-art.mjs cardOf', seedCardOf],
  ['build-art-registry.mjs cardOf', registryCardOf],
  ['build-staging-queue.mjs cardIdFromFilename', queueCardId],
  ['check-corpus.mjs cardIdFromFilename', corpusCardId],
];

for (const [label, fn] of FILENAME_MATCHERS) {
  for (const id of [...BASE, ...CLASSIC, ...INFERNO]) {
    ok(`${label}: staged ${id}.webp -> ${id}`, fn(`${id}.webp`) === id, `got ${fn(`${id}.webp`)}`);
    ok(`${label}: comfy batch1_${id}_s9100_00001_.png -> ${id}`,
      fn(`batch1_${id}_s9100_00001_.png`) === id, `got ${fn(`batch1_${id}_s9100_00001_.png`)}`);
  }
  for (const bad of ['spark-0001.webp', 'spark-abc.webp', 'spark-001-extra.webp',
    'exn-001.webp', 'SPARK-001.webp', 'inferno-0001.png']) {
    ok(`${label}: rejects ${bad}`, fn(bad) === null, `got ${fn(bad)}`);
  }
  ok(`${label}: rejects comfy spark-0001 (falsification)`,
    fn('batch1_spark-0001_s9100_00001_.png') === null,
    `got ${fn('batch1_spark-0001_s9100_00001_.png')}`);
}

// --- id-level matcher (registry resolvable gate) ---
for (const id of [...BASE, ...CLASSIC, ...INFERNO]) {
  ok(`RESOLVABLE_ART_ID accepts ${id}`, RESOLVABLE_ART_ID.test(id));
}
ok('RESOLVABLE_ART_ID rejects spark-0001', !RESOLVABLE_ART_ID.test('spark-0001'));
ok('RESOLVABLE_ART_ID rejects spark-abc', !RESOLVABLE_ART_ID.test('spark-abc'));
ok('RESOLVABLE_ART_ID rejects exn-001 (case)', !RESOLVABLE_ART_ID.test('exn-001'));

// --- suffixOf: only extreme- is a deck prefix; base ids are filenames verbatim ---
ok('suffixOf extreme-EXA-001 -> EXA-001', suffixOf('extreme-EXA-001') === 'EXA-001', `got ${suffixOf('extreme-EXA-001')}`);
ok('suffixOf spark-001 -> spark-001', suffixOf('spark-001') === 'spark-001', `got ${suffixOf('spark-001')}`);
ok('suffixOf inferno-001 -> inferno-001', suffixOf('inferno-001') === 'inferno-001', `got ${suffixOf('inferno-001')}`);
ok('suffixOf mindfuck-014 -> mindfuck-014', suffixOf('mindfuck-014') === 'mindfuck-014', `got ${suffixOf('mindfuck-014')}`);

// --- art-free gate (assert-no-art): paths, not bare names ---
for (const id of [...BASE, ...CLASSIC, ...INFERNO]) {
  ok(`gate STAGED flags assets/${id}.webp`, STAGED.test(`assets/${id}.webp`));
}
ok('gate STAGED flags Vite-hashed assets/spark-001-V5OM0VXh.webp',
  STAGED.test('assets/spark-001-V5OM0VXh.webp'));
ok('gate STAGED flags EXJ-003.png (classic unchanged)', STAGED.test('assets/EXJ-003.png'));
ok('gate STAGED does NOT flag assets/icon-512.png (T1 /i regression)',
  !STAGED.test('assets/icon-512.png'));
ok('gate STAGED does NOT flag spark-0001.webp', !STAGED.test('assets/spark-0001.webp'));
ok('gate STAGED does NOT flag spark-abc.webp', !STAGED.test('assets/spark-abc.webp'));
ok('gate COMFY flags batch1_spark-001_s9100_00001_.png',
  COMFY.test('assets/batch1_spark-001_s9100_00001_.png'));
ok('gate COMFY flags batch5_EXI-048_s7221_00001_.png (classic unchanged)',
  COMFY.test('assets/batch5_EXI-048_s7221_00001_.png'));
ok('gate COMFY does NOT flag batch1_spark-0001_s9100_00001_.png',
  !COMFY.test('assets/batch1_spark-0001_s9100_00001_.png'));

console.log(failed ? `\nART-ID BASE DECKS FAIL (${failed}/${checks})` : `\nART-ID BASE DECKS PASS (${checks} checks)`);
process.exit(failed ? 1 : 0);