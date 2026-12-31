#!/usr/bin/env node
/**
 * lint-art-spec — validate the 1,820 card art_spec strings (overflow:
 * "art_spec unvalidated: 283 no @keyframes, 70 no viewBox, 1,481 no
 * no-text clause"; the lint:art gate pointed at a nonexistent dir and
 * checked none of this).
 *
 * Hard contract, every card:
 *   - art_spec present, a non-empty string, no placeholder markers
 *   - a scene clause gen-art-prompts can extract (sceneFromArtSpec non-null)
 *   - no duplicate spec across the corpus (a spec is written for its card)
 *
 * Legacy completeness gaps are RATCHETED, not mass-rewritten: appending a
 * boilerplate "@keyframes" clause to 283 specs would fabricate motion the
 * author never described, and the raster pipeline already suppresses text
 * via gen-art-prompts' NEGATIVE set. So the measured gap counts below must
 * match EXACTLY — a new incomplete spec fails, and fixing one forces the
 * baseline down in the same commit. Counts measured 2026-12-31 at 205feba
 * (viewBox gap had already fallen 70 -> 20, no-text 1481 -> 1480).
 *
 * Usage: node scripts/lint-art-spec.mjs [--decks-dir DIR]
 * Exports auditSpecs(cards) for the unit test.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sceneFromArtSpec } from './gen-art-prompts.mjs';

export const SPEC_GAP_BASELINE = { noKeyframes: 283, noViewBox: 20, noNoTextClause: 1480 };

const PLACEHOLDER = /\b(TBD|TODO|XXX|lorem ipsum)\b|\{[^}]*\}/i;
const NO_TEXT = /no (readable )?(words|text|lettering)|no-text/i;

export function auditSpecs(cards) {
  const errors = [];
  const gaps = { noKeyframes: 0, noViewBox: 0, noNoTextClause: 0 };
  const seen = new Map();
  for (const c of cards) {
    const spec = c?.art_spec;
    if (typeof spec !== 'string' || spec.trim() === '') {
      errors.push(`${c?.id ?? '?'}: art_spec missing or empty`);
      continue;
    }
    if (PLACEHOLDER.test(spec)) errors.push(`${c.id}: placeholder marker in art_spec`);
    if (!sceneFromArtSpec(spec)) errors.push(`${c.id}: no extractable scene clause in art_spec`);
    if (seen.has(spec)) errors.push(`${c.id}: duplicate art_spec (also ${seen.get(spec)})`);
    else seen.set(spec, c.id);
    if (!spec.includes('@keyframes')) gaps.noKeyframes++;
    if (!/viewBox/.test(spec)) gaps.noViewBox++;
    if (!NO_TEXT.test(spec)) gaps.noNoTextClause++;
  }
  return { errors, gaps, total: cards.length };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argi = process.argv.indexOf('--decks-dir');
  const decksDir = argi >= 0 ? process.argv[argi + 1] : 'content/decks';
  if (!decksDir || !existsSync(decksDir)) {
    console.error(`lint-art-spec: ${decksDir} does not exist — nothing was checked; refusing to pass`);
    process.exit(1);
  }
  const cards = [];
  for (const f of readdirSync(decksDir).filter((n) => n.endsWith('.json')).sort()) {
    const deck = JSON.parse(readFileSync(path.join(decksDir, f), 'utf8'));
    cards.push(...(deck.cards || []));
  }
  if (cards.length === 0) {
    console.error(`lint-art-spec: no cards in ${decksDir} — refusing to pass`);
    process.exit(1);
  }
  const { errors, gaps, total } = auditSpecs(cards);
  // Exact-match ratchet only on the real corpus; fixture dirs in tests use
  // auditSpecs directly and skip the baseline.
  if (path.resolve(decksDir) === path.resolve('content/decks')) {
    for (const [k, want] of Object.entries(SPEC_GAP_BASELINE)) {
      if (gaps[k] !== want) {
        errors.push(
          `spec gap ${k}=${gaps[k]} != baseline ${want} — ` +
          (gaps[k] > want ? 'a new incomplete art_spec landed' : 'gap shrank; lower SPEC_GAP_BASELINE in scripts/lint-art-spec.mjs'),
        );
      }
    }
  }
  for (const e of errors.slice(0, 40)) console.error(`FAIL ${e}`);
  if (errors.length) {
    console.error(`lint-art-spec: FAIL — ${errors.length} problem(s) across ${total} specs`);
    process.exit(1);
  }
  console.log(
    `lint-art-spec: PASS — ${total} specs validated; legacy gaps ratcheted ` +
    `(no @keyframes ${gaps.noKeyframes}, no viewBox ${gaps.noViewBox}, no no-text clause ${gaps.noNoTextClause})`,
  );
}
