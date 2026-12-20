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

function idsIn(dir) {
  if (!existsSync(dir)) return null;
  const ids = new Set();
  for (const f of readdirSync(dir)) {
    const cid = cardIdFromFilename(f);
    if (cid) ids.add(cid);
  }
  return ids;
}

function main() {
  const problems = [];
  const corpus = idsIn(corpusDir);
  const artLocal = idsIn(artLocalDir);
  let registryStaged = null;
  try {
    registryStaged = JSON.parse(readFileSync(registryPath, 'utf8'))?.totals?.staged ?? null;
  } catch { /* missing registry is itself a finding when totals are expected */ }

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
  if (registryStaged !== null && corpus && registryStaged !== corpus.size) {
    problems.push(`registry staged=${registryStaged} != corpus=${corpus.size} — regen: node scripts/build-art-registry.mjs`);
  }
  if (registryStaged === null) problems.push(`registry unreadable at ${registryPath}`);

  if (problems.length === 0) {
    console.log('check-corpus: PASS — corpus, art-local, registry agree');
    return;
  }
  for (const p of problems) console.log(`check-corpus: ${warnOnly ? 'WARN' : 'FAIL'} ${p}`);
  if (!warnOnly) process.exit(1);
}

try { main(); } catch (e) { console.error('check-corpus: FAILED', e.message); process.exit(1); }
