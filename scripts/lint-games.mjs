// Ember lint — structural integrity for games.json.
// Mirrors lint-decks.mjs regexes and adds game-specific rules from design §5.
// Run: node scripts/lint-games.mjs
// Exit 0 on PASS, exit 1 with file:line-ish diagnostics on failure.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { stripQuotedSpeech } from './lib/strip-quoted-speech.mjs';

const FILE = 'content/games.json';

// --- Helper: detect slash construction choices ---
// The design bans slash construction choices outside quoted speech,
// such as "inside you / to be inside them". We check for three patterns:
//   1. Whitespace-slash-whitespace (e.g. "a / b")
//   2. Slash-whitespace at start (e.g. "/ b")
//   3. Whitespace-slash (e.g. "a/")
function hasSlashConstruction(text) {
  if (typeof text !== 'string') return false;
  const unquoted = stripQuotedSpeech(text);
  // Pattern 1: whitespace + "/" + whitespace
  if (unquoted.includes(' / ') || unquoted.startsWith('/ ') || unquoted.endsWith(' /')) return true;
  // Pattern 2: "/" at start followed by non-slash character (simple check)
  if (unquoted.startsWith('/') && unquoted.length > 1 && unquoted[1] !== '/') return true;
  // Pattern 3: trailing whitespace + "/" (simple check)
  if (unquoted.endsWith('/')) return true;
  // Pattern 4: a slash with space on ONE side only ("kiss /hug", "kiss/ hug") - the
  // same banned construction, and it used to walk straight through the gate.
  if (/\s\/|\/\s/.test(unquoted)) return true;
  // Pattern 5: a tight slash construction - no spaces at all ("kiss/hug", "and/or").
  if (/[A-Za-z0-9)\]"]\/[A-Za-z0-9(\["']/.test(unquoted)) return true;
  return false;
}

// --- Regex gates (mirror lint-decks.mjs) ---

const BANNED = [/reconnect\w*/i, /repair(s|ing|ed)?\b/i, /heal(ed|ing|s)?\b/i, /communication exercise/i, /emotional intimacy/i, /therap\w*/i];
const SENSE_MY = /\bmy\b/i;
const SENSE_I = /^I /;
const ANATOMY = /\bcock\b|\bpussy\b|\bdick\b|\btits?\b|\bclit\b|\bwood\b/i;
const STILTED = /^Invite them to |^Invite a |^Invite an /;

// The valid ids are NOT listed here. This file imports src/lib/closer.ts further down and
// cross-checks the roster against it — that import throws for an id the app has no vocabulary for.
// A hardcoded set here was a SECOND source of truth: adding a game meant editing it twice, and
// forgetting this copy produced "id ... not a valid GameId" for a game the registry accepted.

// --- Report helpers ---

const fail = (f, id, msg) => { console.error(`FAIL ${f}${id ? ':' + id : ''}: ${msg}`); };
const ok = (msg) => console.log(`ok   ${msg}`);

// --- Parse ---

let raw;
try {
  raw = readFileSync(FILE, 'utf8');
} catch (e) {
  console.error(`FAIL: cannot read ${FILE}: ${e.message}`);
  process.exit(1);
};

let data;
try {
  data = JSON.parse(raw);
} catch (e) {
  console.error(`FAIL ${FILE}: invalid JSON: ${e.message}`);
  process.exit(1);
}

// --- Top-level structure ---

if (typeof data.version !== 'number' || data.version !== 1) {
  console.error(`FAIL ${FILE}: top-level "version" must be 1`);
  process.exit(1);
}

if (!Array.isArray(data.games) || data.games.length === 0) {
  console.error(`FAIL ${FILE}: "games" must be a non-empty array`);
  process.exit(1);
}

ok(`${data.games.length} game(s) found`);

// --- Track seen ids for uniqueness ---

const seenIds = new Set();

// --- Validate each game ---

for (const [gi, g] of data.games.entries()) {
  const label = `${FILE}:${g.id ?? g.id === 0 ? g.id : gi}`;

  // id format + uniqueness + GameId membership
  if (typeof g.id !== 'string') {
    fail(FILE, null, 'missing or non-string id');
    process.exit(1);
  }
  // id validity is decided once, by the registry cross-check at the bottom of this file.
  if (seenIds.has(g.id)) {
    fail(FILE, g.id, 'duplicate id across games');
    process.exit(1);
  }
  seenIds.add(g.id);

  // name 1..40
  if (typeof g.name !== 'string' || g.name.length < 1 || g.name.length > 40) {
    fail(FILE, g.id, `name must be a string 1..40 chars (got ${g.name.length})`);
    process.exit(1);
  }
  ok(`${g.id}: name OK`);

  // group enum
  if (!['closeness', 'teamwork', 'togetherness'].includes(g.group)) {
    fail(FILE, g.id, `group must be one of 'closeness'|'teamwork'|'togetherness' (got ${g.group})`);
    process.exit(1);
  }
  ok(`${g.id}: group OK`);

  // players 1 | 2
  if (![1, 2].includes(g.players)) {
    fail(FILE, g.id, `players must be 1 or 2 (got ${g.players})`);
    process.exit(1);
  }
  ok(`${g.id}: players OK`);

  // seconds 10..1500 integer
  if (!Number.isInteger(g.seconds) || g.seconds < 10 || g.seconds > 1500) {
    fail(FILE, g.id, `seconds must be an integer 10..1500 (got ${g.seconds})`);
    process.exit(1);
  }
  ok(`${g.id}: seconds OK (${g.seconds})`);

  // intro and warm: strings 1..160, passing banned/sense/stilted gates
  for (const field of ['intro', 'warm']) {
    if (typeof g[field] !== 'string' || g[field].length < 1 || g[field].length > 160) {
      fail(FILE, g.id, `${field} must be a string 1..160 chars`);
      process.exit(1);
    }
    // BRACE placeholder: copy renders verbatim, {best line} shipped once
    if (/\{[^}]*\}/.test(g[field])) {
      fail(FILE, g.id, `${field} contains a {brace} placeholder`);
      process.exit(1);
    }
    // BANNED
    if (BANNED.some((r) => r.test(g[field]))) {
      fail(FILE, g.id, `${field} contains banned clinical word`);
      process.exit(1);
    }
    // ANATOMY
    if (ANATOMY.test(g[field])) {
      fail(FILE, g.id, `${field} contains gendered anatomy`);
      process.exit(1);
    }
    // SENSE_MY: /\bmy\b/i
    if (SENSE_MY.test(g[field])) {
      fail(FILE, g.id, `${field} contains first-person "my" outside quotes`);
      process.exit(1);
    }
    // SENSE_I: /^I /
    if (SENSE_I.test(g[field])) {
      fail(FILE, g.id, `${field} starts with "I " outside quotes`);
      process.exit(1);
    }
    // SENSE_SLASH: slash construction choice (handled via hasSlashConstruction)
    if (hasSlashConstruction(g[field])) {
      fail(FILE, g.id, `${field} contains slash construction choice`);
      process.exit(1);
    }
    // STILTED: /^Invite them to |^Invite a |^Invite an /
    if (STILTED.test(g[field])) {
      fail(FILE, g.id, `${field} has stilted "Invite them to..." prefix`);
      process.exit(1);
    }
    ok(`${g.id}: ${field} OK`);
  }

  // touch and needsReveal are booleans
  if (typeof g.touch !== 'boolean') {
    fail(FILE, g.id, `touch must be a boolean`);
    process.exit(1);
  }
  ok(`${g.id}: touch OK`);

  if (typeof g.needsReveal !== 'boolean') {
    fail(FILE, g.id, `needsReveal must be a boolean`);
    process.exit(1);
  }
  ok(`${g.id}: needsReveal OK`);

  // prompts validation (optional)
  if (g.prompts !== undefined) {
    if (!Array.isArray(g.prompts)) {
      fail(FILE, g.id, `prompts must be an array or absent`);
      process.exit(1);
    }
    for (const [pi, p] of g.prompts.entries()) {
      if (typeof p.at !== 'number' || p.at < 0 || p.at > g.seconds) {
        fail(FILE, g.id, `prompts[${pi}].at must be an integer 0..${g.seconds} (got ${p.at})`);
        process.exit(1);
      }
      if (typeof p.text !== 'string' || p.text.length < 1 || p.text.length > 160) {
        fail(FILE, g.id, `prompts[${pi}].text must be a string 1..160 chars`);
        process.exit(1);
      }
      // Same banned/sense/stilted gates on prompt text
      if (BANNED.some((r) => r.test(p.text))) {
        fail(FILE, g.id, `prompts[${pi}].text contains banned clinical word`);
        process.exit(1);
      }
      if (ANATOMY.test(p.text)) {
        fail(FILE, g.id, `prompts[${pi}].text contains gendered anatomy`);
        process.exit(1);
      }
      if (SENSE_MY.test(p.text)) {
        fail(FILE, g.id, `prompts[${pi}].text contains first-person "my"`);
        process.exit(1);
      }
      if (SENSE_I.test(p.text)) {
        fail(FILE, g.id, `prompts[${pi}].text starts with "I "`);
        process.exit(1);
      }
      if (hasSlashConstruction(p.text)) {
        fail(FILE, g.id, `prompts[${pi}].text contains slash construction`);
        process.exit(1);
      }
      if (STILTED.test(p.text)) {
        fail(FILE, g.id, `prompts[${pi}].text has stilted prefix`);
        process.exit(1);
      }
    }
    // at values must be strictly increasing
    const atValues = g.prompts.map((p) => p.at);
    for (let i = 1; i < atValues.length; i++) {
      if (atValues[i] <= atValues[i - 1]) {
        fail(FILE, g.id, `prompts[].at must be strictly increasing`);
        process.exit(1);
      }
    }
    ok(`${g.id}: prompts OK`);
  } else {
    ok(`${g.id}: no prompts`);
  }

  // suggests validation (optional, array of strings <=160 + gates)
  if (g.suggests !== undefined) {
    if (!Array.isArray(g.suggests)) {
      fail(FILE, g.id, `suggests must be an array or absent`);
      process.exit(1);
    }
    for (const [si, s] of g.suggests.entries()) {
      if (typeof s !== 'string' || s.length < 1 || s.length > 160) {
        fail(FILE, g.id, `suggests[${si}] must be a string 1..160 chars`);
        process.exit(1);
      }
      // Same gates
      if (BANNED.some((r) => r.test(s))) {
        fail(FILE, g.id, `suggests[${si}] contains banned clinical word`);
        process.exit(1);
      }
      if (ANATOMY.test(s)) {
        fail(FILE, g.id, `suggests[${si}] contains gendered anatomy`);
        process.exit(1);
      }
      if (SENSE_MY.test(s)) {
        fail(FILE, g.id, `suggests[${si}] contains first-person "my"`);
        process.exit(1);
      }
      if (SENSE_I.test(s)) {
        fail(FILE, g.id, `suggests[${si}] starts with "I "`);
        process.exit(1);
      }
      if (hasSlashConstruction(s)) {
        fail(FILE, g.id, `suggests[${si}] contains slash construction`);
        process.exit(1);
      }
      if (STILTED.test(s)) {
        fail(FILE, g.id, `suggests[${si}] has stilted prefix`);
        process.exit(1);
      }
    }
    ok(`${g.id}: suggests OK`);
  } else {
    ok(`${g.id}: no suggests`);
  }
}

// --- No duplicate intro text across games ---

const introTexts = new Set();
for (const g of data.games) {
  const key = g.intro.toLowerCase().replace(/\s+/g, ' ').trim();
  if (introTexts.has(key)) {
    console.error(`FAIL ${FILE}: duplicate intro text across games: "${key}"`);
    process.exit(1);
  }
  introTexts.add(key);
}
ok('no duplicate intro text');

// --- Cross-check against the app's registry ---
//
// src/lib/closer.ts DERIVES its registry from this file, so the two can only disagree
// in one way: a game id the app has no vocabulary for. That check lives in closer.ts
// (it throws on import, with the fix in the message). Loading the module here turns
// that into a clean lint failure instead of an app that boots onto a broken roster.

let registry;
try {
  registry = await import('../src/lib/closer.ts');
} catch (err) {
  console.error(`FAIL  registry: src/lib/closer.ts refused this roster`);
  console.error(`      ${err.message}`);
  process.exit(1);
}
const regIds = registry.GAME_LIST.map((g) => g.id);
const jsonIds = data.games.map((g) => g.id);
if (regIds.length !== jsonIds.length) {
  console.error(`FAIL  registry: ${FILE} lists ${jsonIds.length} games, the app's registry has ${regIds.length}`);
  process.exit(1);
}
ok(`registry agrees: ${regIds.length} games`);

// --- Final result ---

console.log(`\nLINT PASSED: ${FILE} is valid`);
process.exit(0);