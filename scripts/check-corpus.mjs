#!/usr/bin/env node
/**
 * check-corpus.mjs — staged-art parity guard (post-incident, #8691).
 *
 * Three artifacts claim to describe the staged set and they drift:
 *   corpus dir   (C:/tmp/ember-art-full-recovery — seed-art's source)
 *   art-local/   (seeded webp the APK build glides in)
 *   docs/art-registry.json totals.staged (generated, goes stale)
 * This check fails loud when they disagree, and specifically when the corpus
 * is EMPTY (the junction-wipe signature: worktree-remove traversing an
 * art-local junction deleted the target once, silently).
 *
 * Identity, not counts (overflow): the registry's staged/corpus ID SETS are
 * compared item-by-item against art-local/corpus on disk, and image files
 * whose names parse to no card id are reported — a same-size set of wrong
 * files (ZZZ-*.webp) used to PASS because only totals were compared and
 * unrecognized images were silently ignored.
 *
 * Usage:
 *   node scripts/check-corpus.mjs [--corpus DIR] [--art-local DIR]
 *        [--registry PATH] [--warn-only]
 * Defaults: corpus=$EMBER_ART_SRC or C:/tmp/ember-art-full-recovery,
 * art-local=art-local/, registry=docs/art-registry.json.
 * Exit 1 on any mismatch (or corpus empty/missing) unless --warn-only.
 * Regen the registry with: node scripts/build-art-registry.mjs
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const argv = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};
const warnOnly = argv.includes('--warn-only');
const corpusDir = arg('corpus', process.env.EMBER_ART_SRC || 'C:/tmp/ember-art-full-recovery');
const artLocalDir = arg('art-local', 'art-local');
const registryPath = arg('registry', 'docs/art-registry.json');

// Keeper recognition mirrors seed-art.mjs exactly (keep in lockstep).
export function cardIdFromFilename(name) {
  const base = name.replace(/\.[^.]+$/, '');
  const comfy = base.match(/^(?:batch\d+|heat9b\d+)_([A-Z]{3}-\d{3}|inferno-\d{3}|(?:spark|closer|slowburn|afterdark|curious|mindfuck)-\d{3})_s\d+_\d+_$/);
  if (comfy) return comfy[1];
  const staged = base.match(/^([A-Z]{3}-\d{3}|inferno-\d{3}|(?:spark|closer|slowburn|afterdark|curious|mindfuck)-\d{3})$/);
  if (staged) return staged[1];
  return null;
}

const IMAGE = /\.(webp|png|jpe?g|avif)$/i;

function scanDir(dir) {
  if (!existsSync(dir)) return null;
  const ids = new Set();
  const unrecognized = [];
  const duplicates = [];
  for (const f of readdirSync(dir)) {
    const cid = cardIdFromFilename(f);
    if (cid) {
      if (ids.has(cid)) duplicates.push(f);
      ids.add(cid);
    } else if (IMAGE.test(f)) {
      unrecognized.push(f);
    }
  }
  return { ids, unrecognized, duplicates };
}

const diff = (a, b) => [...a].filter((id) => !b.has(id)).sort();
const sample = (ids) => `${ids.slice(0, 10).join(', ')}${ids.length > 10 ? ', …' : ''}`;

function main() {
  const problems = [];
  const corpusScan = scanDir(corpusDir);
  const artScan = scanDir(artLocalDir);
  const corpus = corpusScan?.ids ?? null;
  const artLocal = artScan?.ids ?? null;
  let registry = null;
  try {
    registry = JSON.parse(readFileSync(registryPath, 'utf8'));
  } catch { /* missing registry is itself a finding when totals are expected */ }
  const registryStaged = registry?.totals?.staged ?? null;

  console.log(`check-corpus: corpus=${corpus ? corpus.size : 'MISSING'} (${corpusDir})`);
  console.log(`check-corpus: art-local=${artLocal ? artLocal.size : 'MISSING'} (${artLocalDir})`);
  console.log(`check-corpus: registry staged=${registryStaged ?? 'unreadable'} (${registryPath})`);

  if (!corpus || corpus.size === 0) problems.push(`corpus empty/missing at ${corpusDir} — junction-wipe signature`);
  if (!artLocal) problems.push(`art-local missing at ${artLocalDir}`);
  if (corpus && artLocal) {
    const onlyCorpus = [...corpus].filter((id) => !artLocal.has(id));
    const onlyArt = [...artLocal].filter((id) => !corpus.has(id));
    if (onlyCorpus.length) problems.push(`in corpus but not seeded (${onlyCorpus.length}): ${onlyCorpus.slice(0, 10).join(', ')}`);
    if (onlyArt.length) problems.push(`seeded but not in corpus (${onlyArt.length}): ${onlyArt.slice(0, 10).join(', ')}`);
  }
  for (const [label, scan] of [['corpus', corpusScan], ['art-local', artScan]]) {
    if (scan?.unrecognized.length) {
      problems.push(`${label} has ${scan.unrecognized.length} unrecognized image file(s) (no card id in name): ${sample(scan.unrecognized)}`);
    }
  }
  if (artScan?.duplicates.length) {
    problems.push(`art-local has duplicate card ids: ${sample(artScan.duplicates)}`);
  }
  if (registryStaged === null) problems.push(`registry unreadable at ${registryPath}`);
  else {
    // Registry internal consistency + identity vs disk, item-by-item.
    const stagedList = registry.staged;
    const corpusList = registry.corpus;
    if (!Array.isArray(stagedList)) problems.push('registry has no staged id list — identity cannot be verified, regen: node scripts/build-art-registry.mjs');
    else {
      if (registryStaged !== stagedList.length) problems.push(`registry totals.staged=${registryStaged} != staged list length ${stagedList.length}`);
      if (new Set(stagedList).size !== stagedList.length) problems.push('registry staged list contains duplicate ids');
      const stagedSet = new Set(stagedList);
      if (artLocal) {
        const onlyRegistry = diff(stagedSet, artLocal);
        const onlyDisk = diff(artLocal, stagedSet);
        if (onlyRegistry.length) problems.push(`registry staged but not in art-local (${onlyRegistry.length}): ${sample(onlyRegistry)} — regen: node scripts/build-art-registry.mjs`);
        if (onlyDisk.length) problems.push(`in art-local but not registry staged (${onlyDisk.length}): ${sample(onlyDisk)} — regen: node scripts/build-art-registry.mjs`);
      }
    }
    if (Array.isArray(corpusList)) {
      if (registry.totals?.corpus !== corpusList.length) problems.push(`registry totals.corpus=${registry.totals?.corpus} != corpus list length ${corpusList.length}`);
      if (new Set(corpusList).size !== corpusList.length) problems.push('registry corpus list contains duplicate ids');
      if (corpus) {
        const corpusSet = new Set(corpusList);
        const onlyRegistry = diff(corpusSet, corpus);
        const onlyDisk = diff(corpus, corpusSet);
        if (onlyRegistry.length) problems.push(`registry corpus but not on disk (${onlyRegistry.length}): ${sample(onlyRegistry)} — regen: node scripts/build-art-registry.mjs`);
        if (onlyDisk.length) problems.push(`corpus on disk but not in registry (${onlyDisk.length}): ${sample(onlyDisk)} — regen: node scripts/build-art-registry.mjs`);
      }
    }
  }

  if (problems.length === 0) {
    console.log('check-corpus: PASS — corpus, art-local, registry agree');
    return;
  }
  for (const p of problems) console.log(`check-corpus: ${warnOnly ? 'WARN' : 'FAIL'} ${p}`);
  if (!warnOnly) process.exit(1);
}

try { main(); } catch (e) { console.error('check-corpus: FAILED', e.message); process.exit(1); }
