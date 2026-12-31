#!/usr/bin/env node
/**
 * build-art-registry.mjs — canonical card-art counts, generated from disk.
 *
 * Why: three lanes measured three different universes in one evening
 * (184 / 214 / 345 — 2026-12-12, see docs/ember-next-50-20261212.md C8/E8).
 * Counts quoted anywhere should come from this file, regenerated per wave,
 * never hand-derived.
 *
 * Inputs (all optional except decks):
 *   content/decks/*.json            every deck id + card ids (source of truth for totals)
 *   art-local/.seed-report.json     staged keeper webps from the last seed-art run
 *   $ART_CORPUS_SRC (default C:/tmp/ember-art-full-recovery)  corpus filenames
 * Output: docs/art-registry.json (deterministic, sorted keys).
 *
 * SHRINK GUARD: art-local/ and the corpus are gitignored dev-box inputs. In a
 * checkout without them (CI, review worktree) the staged/corpus sets compute
 * as empty, and this script used to overwrite the committed registry's 1609
 * staged ids with [] and exit 0. A regeneration that would SHRINK staged or
 * corpus versus the existing registry now refuses (exit 1, file untouched)
 * unless --allow-shrink is passed for a deliberate, reviewed removal.
 */
import { readdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { join, basename, extname } from 'node:path';
import { execSync } from 'node:child_process';

const DECKS_DIR = 'content/decks';
const SEED_REPORT = 'art-local/.seed-report.json';
const CORPUS_SRC = process.env.ART_CORPUS_SRC || 'C:/tmp/ember-art-full-recovery';
const OUT = 'docs/art-registry.json';

/** Keep in sync with src/lib/art.ts: staged filenames indexed by the app resolver.
 *  Shapes: [A-Z]{3}-\d{3} (EXA-001), inferno-\d{3}, or a lowercase base-deck id
 *  (spark|closer|slowburn|afterdark|curious|mindfuck)-\d{3} (spark-001). */
const RESOLVABLE_ART_ID = /^(?:[A-Z]{3}-\d{3}|inferno-\d{3}|(?:spark|closer|slowburn|afterdark|curious|mindfuck)-\d{3})$/;

/** Same filename shapes scripts/seed-art.mjs recognises. */
function cardOf(file) {
  const base = basename(file, extname(file));
  const comfy = base.match(/^(?:batch\d+|heat9b\d+)_([A-Z]{3}-\d{3}|inferno-\d{3}|(?:spark|closer|slowburn|afterdark|curious|mindfuck)-\d{3})_s\d+_\d+_$/);
  if (comfy) return comfy[1];
  const staged = base.match(/^([A-Z]{3}-\d{3}|inferno-\d{3}|(?:spark|closer|slowburn|afterdark|curious|mindfuck)-\d{3})$/);
  if (staged) return staged[1];
  return null;
}

const decks = {};
const allIds = new Set();
/** Art filenames use the SHORT id (EXA-001); deck records prefix it (extreme-EXA-001).
 *  Normalise deck ids to the short form for art joins; totals still count full ids. */
const shortId = (id) => id.replace(/^extreme-/, '');
const shortIds = new Set();
for (const f of readdirSync(DECKS_DIR).filter((f) => f.endsWith('.json')).sort()) {
  const deck = JSON.parse(readFileSync(join(DECKS_DIR, f), 'utf8'));
  const ids = (deck.cards || []).map((c) => c.id).filter(Boolean);
  decks[deck.id || f.replace(/\.json$/, '')] = { cards: ids.length, ids: [...ids].sort() };
  for (const id of ids) { allIds.add(id); shortIds.add(shortId(id)); }
}

let staged = [];
if (existsSync(SEED_REPORT)) {
  const report = JSON.parse(readFileSync(SEED_REPORT, 'utf8'));
  staged = (report.written || []).map((w) => w.card).filter(Boolean);
}
// Disk is truth when it disagrees with the report: EXK-042 was staged without a
// report entry (194 reported vs 195 on disk, caught 2026-12-15). Union both.
const ART_DIR = 'art-local';
if (existsSync(ART_DIR)) {
  for (const f of readdirSync(ART_DIR)) {
    if (f.endsWith('.webp')) staged.push(f.replace(/\.webp$/, ''));
  }
}
staged = [...new Set(staged)].sort();

/**
 * Count deck cards whose staged filename is reachable through the app lookup.
 * Extreme deck ids carry an `extreme-` prefix while their files use the short
 * id; inferno ids and filenames are both `inferno-NNN`.
 */
const stagedSet = new Set(staged);
const resolvable = [...allIds].filter((id) => {
  const key = stagedSet.has(id) ? id : id.replace(/^extreme-/, '');
  return RESOLVABLE_ART_ID.test(key) && stagedSet.has(key);
}).length;

const corpusCards = new Set();
if (existsSync(CORPUS_SRC)) {
  for (const f of readdirSync(CORPUS_SRC)) {
    const id = cardOf(f);
    if (id) corpusCards.add(id);
  }
}

let commit = null;
try { commit = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim(); } catch { /* no git */ }

const registry = {
  generatedFrom: { commit, corpusSrc: CORPUS_SRC },
  totals: {
    cards: allIds.size,
    staged: staged.length,
    resolvable,
    corpus: corpusCards.size,
    stagedNotInDecks: staged.filter((id) => !shortIds.has(id)),
    corpusNotInDecks: [...corpusCards].filter((id) => !shortIds.has(id)).sort(),
  },
  decks: Object.fromEntries(Object.entries(decks).sort(([a], [b]) => a.localeCompare(b))),
  staged,
  corpus: [...corpusCards].sort(),
};

// Shrink guard (see header): never let absent gitignored inputs clobber the
// committed staged/corpus sets down. Compare against the registry on disk,
// not against totals the caller remembers.
if (!process.argv.includes('--allow-shrink') && existsSync(OUT)) {
  let prior = null;
  try { prior = JSON.parse(readFileSync(OUT, 'utf8')); } catch { /* unreadable prior: write fresh */ }
  const priorStaged = Array.isArray(prior?.staged) ? prior.staged.length : (prior?.totals?.staged ?? 0);
  const priorCorpus = Array.isArray(prior?.corpus) ? prior.corpus.length : (prior?.totals?.corpus ?? 0);
  const shrinks = [];
  if (staged.length < priorStaged) shrinks.push(`staged ${priorStaged} -> ${staged.length}`);
  if (corpusCards.size < priorCorpus) shrinks.push(`corpus ${priorCorpus} -> ${corpusCards.size}`);
  // Identity, not just length (overflow): a same-length set that swaps real
  // ids for orphans (ZZZ-999) passed the length-only guard and silently
  // dropped staged frames from the registry. Any prior id that disappears
  // is a shrink, whatever the new total says.
  const lost = (priorIds, nextSet) => (Array.isArray(priorIds) ? priorIds.filter((id) => !nextSet.has(id)) : []);
  const lostStaged = lost(prior?.staged, stagedSet);
  const lostCorpus = lost(prior?.corpus, corpusCards);
  if (lostStaged.length) shrinks.push(`staged loses ${lostStaged.length} prior id(s): ${lostStaged.slice(0, 10).join(', ')}`);
  if (lostCorpus.length) shrinks.push(`corpus loses ${lostCorpus.length} prior id(s): ${lostCorpus.slice(0, 10).join(', ')}`);
  if (shrinks.length) {
    console.error(`art-registry: REFUSING to shrink (${shrinks.join(', ')}) — art-local/corpus inputs are probably absent in this checkout. Registry left untouched. Pass --allow-shrink only for a deliberate reviewed removal.`);
    process.exit(1);
  }
}

writeFileSync(OUT, JSON.stringify(registry, null, 1) + '\n');
console.log(`art-registry: ${registry.totals.cards} cards, ${staged.length} staged, ${resolvable} resolvable, ${corpusCards.size} corpus → ${OUT}`);
