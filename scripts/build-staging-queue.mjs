#!/usr/bin/env node
/**
 * build-staging-queue.mjs — exact unstaged-card queue for the art pipeline.
 *
 * Feedstock, not prompts: for every card in a deck with no keeper frame in the
 * corpus, emit one JSONL row {id, deck, type, level, text, art_spec}. The GPU
 * lane authors per-model prompts + renders from these rows (model dialect is
 * theirs — see C:/tmp/fanout2-S5.md for the prompt-pack pattern); this script
 * guarantees the queue is EXACT: unstaged = deck cards − corpus keepers, with
 * the staged intersection counted and cross-checked, so the render queue can
 * never silently drift from the deck again (the 195-flatlined shape).
 *
 * Keeper recognition mirrors scripts/seed-art.mjs:
 *   <CARD>.png|webp|jpg            e.g. EXJ-003.png, spark-001.png
 *   batch<N>_<CARD>_s<SEED>_<idx>.png
 * Deck ids are deck-prefixed ("extreme-EXA-001"); corpus names carry the bare
 * suffix ("EXA-001"). Both forms match.
 *
 * Usage:
 *   node scripts/build-staging-queue.mjs [--deck extreme] [--corpus DIR]
 *        [--deck-file PATH] [--out PATH] [--dry-run]
 * Defaults: deck=extreme, corpus=C:/tmp/ember-art-full-recovery,
 * deck-file=content/decks/<deck>.json, out=C:/tmp/staging-queue-<deck>.jsonl
 * Exit 1: deck file missing, corpus missing/empty, or zero unstaged (nothing
 * to queue is a success state for a finished deck — reported, exit 0).
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const argv = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};
const dryRun = argv.includes('--dry-run');
const deckName = arg('deck', 'extreme');
const corpusDir = arg('corpus', process.env.EMBER_ART_SRC || 'C:/tmp/ember-art-full-recovery');
const deckFile = arg('deck-file', join('content/decks', `${deckName}.json`));
const out = arg('out', `C:/tmp/staging-queue-${deckName}.jsonl`);

export function cardIdFromFilename(name) {
  // Mirrors seed-art.mjs recognition exactly (keep in lockstep with it):
  //   batch5_EXJ-003_s7247_00001_ / heat9b09_EXI-046_s9030_00001_ -> EXJ-003
  //   EXJ-003 -> EXJ-003 ; spark-001 -> spark-001
  const base = name.replace(/\.[^.]+$/, '');
  const comfy = base.match(/^(?:batch\d+|heat9b\d+)_([A-Z]{3}-\d{3}|inferno-\d{3}|(?:spark|closer|slowburn|afterdark|curious|mindfuck)-\d{3})_s\d+_\d+_$/);
  if (comfy) return comfy[1];
  const staged = base.match(/^([A-Z]{3}-\d{3}|inferno-\d{3}|(?:spark|closer|slowburn|afterdark|curious|mindfuck)-\d{3})$/);
  if (staged) return staged[1];
  return null;
}
// Deck records prefix ONLY the extreme deck ("extreme-EXA-001"); every other deck
// (inferno, spark, closer, slowburn, afterdark, curious, mindfuck) uses the filename
// id as-is, lowercase and all — so strip just the extreme- prefix and keep the case.
const suffixOf = (id) => id.replace(/^extreme-/, '');

function main() {
  if (!existsSync(deckFile)) { console.error(`build-staging-queue: deck file not found: ${deckFile}`); process.exit(1); }
  if (!existsSync(corpusDir)) { console.error(`build-staging-queue: corpus not found: ${corpusDir}`); process.exit(1); }
  const parsed = JSON.parse(readFileSync(deckFile, 'utf8'));
  const cards = parsed.cards || parsed;
  if (!Array.isArray(cards) || cards.length === 0) { console.error('build-staging-queue: deck has no cards'); process.exit(1); }

  const corpus = readdirSync(corpusDir);
  const keepers = new Map(); // suffix -> [filenames]
  for (const f of corpus) {
    const cid = cardIdFromFilename(f);
    if (!cid) continue;
    if (!keepers.has(cid)) keepers.set(cid, []);
    keepers.get(cid).push(f);
  }

  const staged = [], unstaged = [];
  for (const c of cards) {
    (keepers.has(suffixOf(c.id)) ? staged : unstaged).push(c);
  }
  const dupList = [...keepers.entries()]
    .filter(([sfx, fs]) => fs.length > 1 && cards.some((c) => suffixOf(c.id) === sfx))
    .map(([sfx, fs]) => `${sfx}: ${fs.join(', ')}`);

  const rows = unstaged.map((c) => ({
    id: c.id, deck: c.deck ?? deckName, type: c.type, level: c.level,
    text: c.text, art_spec: c.art_spec ?? null,
  }));
  if (!dryRun) writeFileSync(out, rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''));

  const byLevel = {}, byType = {};
  for (const r of rows) {
    byLevel[r.level] = (byLevel[r.level] || 0) + 1;
    byType[r.type] = (byType[r.type] || 0) + 1;
  }
  console.log(`build-staging-queue: deck=${deckName} cards=${cards.length} staged=${staged.length} unstaged=${unstaged.length}`);
  console.log(`  by level: ${Object.entries(byLevel).sort().map(([k, v]) => `L${k}=${v}`).join(' ')}`);
  console.log(`  by type:  ${Object.entries(byType).map(([k, v]) => `${k}=${v}`).join(' ')}`);
  if (dupList.length) console.log(`  WARNING duplicate keepers for ${dupList.length} card(s): ${dupList.slice(0, 3).join(' | ')}`);
  console.log(`  ${dryRun ? '[dry-run] ' : ''}queue -> ${out}`);
  if (unstaged.length) process.exit(0);
  console.log('build-staging-queue: nothing unstaged — deck fully staged.');
}

try { main(); } catch (e) { console.error('build-staging-queue: FAILED', e.message); process.exit(1); }
