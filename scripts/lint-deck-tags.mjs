// Ember lint-deck-tags — validate and report tag coverage for deck JSON files.
// Validates format when present: array of unique /^[a-z0-9-]+$/ tokens.
// Prints per-deck tag coverage count.
// Exit 1 only on malformed/duplicate tags (advisory coverage, not required-yet).
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DECKS_DIR = process.env.EMBER_DECKS_DIR || 'content/decks';

// /^[a-z0-9-]+$/ — lowercase kebab tokens
const TAG_RE = /^[a-z0-9-]+$/;

/**
 * Normalise a tag: trim, lower-case.
 * Returns null if the raw value is not a non-empty string.
 */
function normalizeTag(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  return raw.trim().toLowerCase();
}

/**
 * Validate a single deck's tags array.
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

  if (!deck.tags || !Array.isArray(deck.tags)) {
    console.log(`ok ${f}(${deckId}): no tags array present (coverage: 0)`);
    continue;
  }

  const [errors, validCount] = validateDeckTags(deck.tags);

  if (errors.length > 0) {
    console.error(`FAIL ${f}(${deckId}): tag errors:`);
    for (const e of errors) {
      console.error(`  - ${e}`);
    }
    anyError = true;
  } else {
    console.log(`ok ${f}(${deckId}): ${validCount} valid unique tag(s)`);
  }
}

if (anyError) {
  console.error('\nLINT FAILED: tag malformed or duplicate');
  process.exit(1);
}
console.log('\nLINT PASSED: all deck tags valid');
process.exit(0);