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
 */
import { readdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { join, basename, extname } from 'node:path';
import { execSync } from 'node:child_process';

const DECKS_DIR = 'content/decks';
const SEED_REPORT = 'art-local/.seed-report.json';
const CORPUS_SRC = process.env.ART_CORPUS_SRC || 'C:/tmp/ember-art-full-recovery';
const OUT = 'docs/art-registry.json';

/** Same filename shapes scripts/seed-art.mjs recognises. */
function cardOf(file) {
  const base = basename(file, extname(file));
  const comfy = base.match(/^(?:batch\d+|heat9b\d+)_([A-Z]{3}-\d{3})_s\d+_\d+_$/);
  if (comfy) return comfy[1];
  const staged = base.match(/^([A-Z]{3}-\d{3})$/);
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

const corpusCards = new Set();
if (existsSync(CORPUS_SRC)) {
  for (const f of readdirSync(CORPUS_SRC)) {
    const id = cardOf(f);
    if (id) corpusCards.add(id);
  }
}

// Hardening (2026-12-30): index only deck-mapped IDs in `corpus`. Non-deck debris
// drifting into the transient /tmp recovery source (e.g. legacy EXN-* webps that
// came and went) is reported in totals.corpusNotInDecks, never indexed — so the
// contract test (tests/art-registry.test.mjs: "corpus ids are deck ids") stays
// green regardless of folder state. deckCorpus + corpusNotInDecks partition corpusCards.
const deckCorpus = [...corpusCards].filter((id) => shortIds.has(id)).sort();

let commit = null;
try { commit = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim(); } catch { /* no git */ }

const registry = {
  generatedFrom: { commit, corpusSrc: CORPUS_SRC },
  totals: {
    cards: allIds.size,
    staged: staged.length,
    corpus: deckCorpus.length,
    stagedNotInDecks: staged.filter((id) => !shortIds.has(id)),
    corpusNotInDecks: [...corpusCards].filter((id) => !shortIds.has(id)).sort(),
  },
  decks: Object.fromEntries(Object.entries(decks).sort(([a], [b]) => a.localeCompare(b))),
  staged,
  corpus: deckCorpus,
};

writeFileSync(OUT, JSON.stringify(registry, null, 1) + '\n');
console.log(`art-registry: ${registry.totals.cards} cards, ${staged.length} staged, ${corpusCards.size} corpus → ${OUT}`);
