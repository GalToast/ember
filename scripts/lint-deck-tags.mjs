// Ember lint-deck-tags — validate and report tag coverage for deck JSON files.
//
// Two tag surfaces, both checked here:
//   1. DECK-LEVEL `deck.tags` (optional): array of unique /^[a-z0-9-]+$/ tokens — the
//      original shape; kept exactly as before (kebab check + duplicate check).
//   2. PER-CARD `card.tags` (optional per card, D5 strike-out data): each must be an
//      array of unique tokens drawn from the 16-tag vocabulary (docs/content-tags.md,
//      mirrored as TAG_VOCAB in src/lib/game.svelte.ts). Partial coverage is a FAIL:
//      a deck where some cards carry tags and others do not cannot ship (a ranked
//      consent feature must not silently treat an untagged card as "no tags").
//      `tags: []` is explicit reviewed-none (spark: 3 photos-video cards, 97 reviewed
//      none) and counts as covered — distinct from a missing field, which is
//      unreviewed. A deck with zero covered cards is advisory only (closer).
//      Tag coherence: hands-mouth-only + penetration/anal/toys is a FAIL (#100).
//
// Exit 1 on: malformed/duplicate deck-level tags, malformed/duplicate/unknown-vocab
// per-card tags, or partial per-card coverage. Advisory lines (0 tagged / no tags)
// never fail the run.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DECKS_DIR = process.env.EMBER_DECKS_DIR || 'content/decks';

// /^[a-z0-9-]+$/ — lowercase kebab tokens
const TAG_RE = /^[a-z0-9-]+$/;

// The 16 content-tag vocabulary (docs/content-tags.md §"Proposed taxonomy").
// Mirrors TAG_VOCAB in src/lib/game.svelte.ts (D5 draw consumer).
const TAG_VOCAB = new Set([
  'anal', 'blindfold', 'dirty-talk', 'hands-mouth-only', 'oral', 'outside-bedroom',
  'penetration', 'photos-video', 'power-play', 'restraint', 'role-play',
  'teasing-denial', 'toys', 'underwear-on', 'watched', 'watching',
]);

/**
 * Normalise a tag: trim, lower-case.
 * Returns null if the raw value is not a non-empty string.
 */
function normalizeTag(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  return raw.trim().toLowerCase();
}

/**
 * Validate a single deck's tags array (DECK-LEVEL, unchanged behaviour).
 * Returns an array of [errorMessages, validTagCount].
 */
function validateDeckTags(tags) {
  const errors = [];
  let validCount = 0;

  if (!Array.isArray(tags)) {
    errors.push('tags must be an array');
    return [errors, 0];
  }

  const seen = new Set();

  for (let i = 0; i < tags.length; i++) {
    const raw = tags[i];
    const tag = normalizeTag(raw);

    if (tag === null) {
      errors.push(`tags[${i}]: expected a non-empty string, got ${typeof raw} "${raw}"`);
      continue;
    }

    // Check format: lowercase kebab tokens /^[a-z0-9-]+$/
    if (!TAG_RE.test(tag)) {
      errors.push(`tags[${i}]: "${tag}" does not match /^[a-z0-9-]+$/`);
      continue;
    }

    // Check uniqueness
    if (seen.has(tag)) {
      errors.push(`duplicate tag "${tag}" in deck`);
      continue;
    }

    seen.add(tag);
    validCount++;
  }

  return [errors, validCount];
}

/**
 * Validate PER-CARD tags arrays (D5 strike-out data).
 * A card either omits `tags` or carries a non-empty array of unique vocab tokens.
 * Returns { errors, tagged, total }: tagged = cards with a valid non-empty tags array.
 * A card with a tags array that has an error is NOT counted as tagged (so a malformed
 * partial set is also reported as partial coverage).
 */
function validateCardTags(cards) {
  const errors = [];
  let tagged = 0;
  if (!Array.isArray(cards)) return { errors, tagged, total: 0 };

  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    if (!c || typeof c !== 'object') continue;
    if (!Object.prototype.hasOwnProperty.call(c, 'tags')) continue;
    const id = typeof c.id === 'string' && c.id ? c.id : `cards[${i}]`;
    const t = c.tags;

    if (!Array.isArray(t)) {
      errors.push(`${id}: tags must be an array`);
      continue;
    }
    if (t.length === 0) {
      // Explicit reviewed-none: covered, no strikeable content.
      tagged++;
      continue;
    }
    if (t.includes('hands-mouth-only') && t.some((x) => ['penetration', 'anal', 'toys'].includes(x))) {
      errors.push(`${id}: contradictory tags: hands-mouth-only with penetration/anal/toys`);
      continue;
    }

    const seen = new Set();
    let ok = true;
    for (let j = 0; j < t.length; j++) {
      const tag = normalizeTag(t[j]);
      if (tag === null) {
        errors.push(`${id}: tags[${j}] expected a non-empty string, got ${typeof t[j]}`);
        ok = false;
        continue;
      }
      if (!TAG_RE.test(tag)) {
        errors.push(`${id}: tag "${tag}" does not match /^[a-z0-9-]+$/`);
        ok = false;
        continue;
      }
      if (!TAG_VOCAB.has(tag)) {
        errors.push(`${id}: tag "${tag}" is not in the 16-tag vocabulary`);
        ok = false;
        continue;
      }
      if (seen.has(tag)) {
        errors.push(`${id}: duplicate tag "${tag}"`);
        ok = false;
        continue;
      }
      seen.add(tag);
    }
    if (ok) tagged++;
  }

  return { errors, tagged, total: cards.length };
}

const DECK_DIR = process.env.EMBER_DECKS_DIR || 'content/decks';
const files = existsSync(DECK_DIR) ? readdirSync(DECK_DIR).filter((f) => f.endsWith('.json')) : [];

if (files.length === 0) {
  console.error(`FAIL: no deck files found in ${DECK_DIR}`);
  process.exit(1);
}

let anyError = false;
for (const f of files.sort()) {
  const deckId = f.replace('.json', '');
  let deck;
  try {
    deck = JSON.parse(readFileSync(join(DECK_DIR, f), 'utf8'));
  } catch (e) {
    console.error(`FAIL ${f}(${deckId}): invalid JSON: ${e.message}`);
    anyError = true;
    continue;
  }

  // ---- deck-level tags (original shape, unchanged semantics) ----
  if (!deck.tags || !Array.isArray(deck.tags)) {
    console.log(`ok ${f}(${deckId}): no tags array present (coverage: 0)`);
  } else {
    const [errors, validCount] = validateDeckTags(deck.tags);
    if (errors.length > 0) {
      console.error(`FAIL ${f}(${deckId}): tag errors:`);
      for (const e of errors) console.error(`  - ${e}`);
      anyError = true;
    } else {
      console.log(`ok ${f}(${deckId}): ${validCount} valid unique tag(s)`);
    }
  }

  // ---- per-card tags (D5 strike-out data) ----
  const ct = validateCardTags(deck.cards);
  if (ct.errors.length > 0) {
    console.error(`FAIL ${f}(${deckId}): per-card tag errors:`);
    for (const e of ct.errors) console.error(`  - ${e}`);
    anyError = true;
  }
  if (ct.total > 0) {
    if (ct.tagged === 0) {
      // advisory: deck not tagged yet (only extreme is, as of 2026-12-15)
      console.log(`ok ${f}(${deckId}): per-card tags absent (0/${ct.total} cards tagged)`);
    } else if (ct.tagged < ct.total) {
      console.error(`FAIL ${f}(${deckId}): partial per-card tag coverage — ${ct.tagged}/${ct.total} cards tagged`);
      anyError = true;
    } else {
      console.log(`ok ${f}(${deckId}): per-card tags ${ct.tagged}/${ct.total} cards tagged`);
    }
  }
}

if (anyError) {
  console.error('\nLINT FAILED: tag malformed, duplicate, unknown-vocab or partial coverage');
  process.exit(1);
}
console.log('\nLINT PASSED: all deck tags valid');
