/**
 * Card recipe conformance gate (pipeline v1).
 *
 * The art pipeline emits one RECIPE per card describing which pose, camera, motion envelope and
 * heat tokens a scene uses; the engine will consume recipes, not bespoke per-card code. That only
 * holds together if the recipes are contract-checked before the engine ever sees them, so this
 * validates four things a human would otherwise eyeball 600 times:
 *
 *   1. SHAPE        — required keys, types, numeric ranges.
 *   2. EXISTENCE    — every card_id must name a real card in content/decks; no orphans, no dupes.
 *   3. HEAT RULES   — the pipeline's own heat-scaling table, made executable:
 *                       heat 1-3  -> no anatomy at all (openness 0,0 and cum false)
 *                       heat 4-6  -> implied, still no cum
 *                       heat 7-8  -> detail allowed, still no cum
 *                       heat 9-10 -> cum permitted where the card calls for it
 *                     (cum above 10, or cum below heat 9, is a FAIL rather than a style opinion)
 *   4. COVERAGE     — how many cards have no recipe yet, per deck, so "600 of 600" is a number
 *                     rather than a hope.
 *
 * Usage:
 *   node scripts/lint-recipes.mjs                      # content/recipes/*.json vs content/decks
 *   node scripts/lint-recipes.mjs --dir DIR --decks DIR
 *   node scripts/lint-recipes.mjs --file one.json
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';

const POSES = new Set([
  'all_fours', 'kneeling_oral', 'reclining_pin', 'missionary', 'prone_back', 'riding',
  'spooning', 'standing_behind', 'spread_front', 'closeup_oral', 'closeup_fingers', 'closeup_wand',
]);

const REQUIRED = ['card_id', 'pose', 'camera', 'props', 'motion', 'anatomy', 'heat_tokens', 'verified_frames'];

const argOf = (flag, dflt) => {
  const i = process.argv.indexOf(flag);
  return i === -1 ? dflt : process.argv[i + 1];
};

const recipesDir = argOf('--dir', 'content/recipes');
const decksDir = argOf('--decks', 'content/decks');
const singleFile = argOf('--file', '');

function loadCards(dir) {
  const map = new Map();
  if (!existsSync(dir)) return map;
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const j = JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
    const cards = Array.isArray(j) ? j : j.cards || [];
    const deckId = Array.isArray(j) ? f.replace(/\.json$/, '') : j.id || f.replace(/\.json$/, '');
    for (const c of cards) map.set(c.id, { level: c.level, deck: deckId });
  }
  return map;
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function checkRecipe(r, cards) {
  const errs = [];
  const warns = [];

  for (const k of REQUIRED) if (!(k in r)) errs.push(`missing "${k}"`);
  if (errs.length) return { errs, warns };

  if (typeof r.card_id !== 'string' || !r.card_id) errs.push('card_id must be a non-empty string');
  const card = cards.get(r.card_id);
  if (!card) errs.push(`card_id "${r.card_id}" is not a card in the deck data (orphan recipe)`);

  if (!POSES.has(r.pose)) errs.push(`unknown pose "${r.pose}" (expected one of the 12 rig poses)`);
  if (typeof r.camera !== 'string' || !r.camera) errs.push('camera must be a non-empty string');
  if (!Array.isArray(r.props)) errs.push('props must be an array');

  const m = r.motion;
  if (typeof m !== 'object' || m === null) errs.push('motion must be an object');
  else {
    if (typeof m.envelope !== 'string' || !m.envelope) errs.push('motion.envelope must be a non-empty string');
    if (typeof m.hold_beat !== 'string' || !m.hold_beat) errs.push('motion.hold_beat must be a non-empty string');
    if (!isNum(m.pace) || m.pace < 1 || m.pace > 60) errs.push(`motion.pace must be 1-60 seconds (got ${JSON.stringify(m.pace)})`);
  }

  const a = r.anatomy;
  const level = card ? card.level : undefined;
  if (typeof a !== 'object' || a === null) errs.push('anatomy must be an object');
  else {
    const o = a.openness;
    if (!Array.isArray(o) || o.length !== 2 || !o.every((x) => isNum(x) && x >= 0 && x <= 1))
      errs.push('anatomy.openness must be two numbers in [0,1]');
    if (typeof a.cum !== 'boolean') errs.push('anatomy.cum must be a boolean');
  }

  const t = r.heat_tokens;
  if (typeof t !== 'object' || t === null) errs.push('heat_tokens must be an object');
  else {
    for (const k of ['glow', 'rim']) {
      if (!isNum(t[k]) || t[k] < 0 || t[k] > 1) errs.push(`heat_tokens.${k} must be a number in [0,1]`);
    }
  }

  if (!Array.isArray(r.verified_frames) || r.verified_frames.length < 2)
    errs.push('verified_frames must list at least 2 frames (build + hold) — blind art is retired');

  // HEAT RULES — the pipeline's own table, executable.
  if (card && isNum(level)) {
    const o = Array.isArray(r.anatomy?.openness) ? r.anatomy.openness : [];
    const openSum = o.every(isNum) ? o.reduce((s, x) => s + x, 0) : 0;
    if (level >= 1 && level <= 3 && (openSum > 0 || r.anatomy?.cum))
      errs.push(`heat ${level} must show no anatomy (openness ${openSum}, cum ${r.anatomy?.cum})`);
    if (level >= 4 && level <= 8 && r.anatomy?.cum === true)
      errs.push(`cum is not allowed below heat 9 (card is heat ${level})`);
    if (level >= 9 && r.anatomy?.cum === true) {
      // permitted — nothing to report
    }
    const glow = r.heat_tokens?.glow;
    if (isNum(glow) && isNum(level)) {
      const expected = Math.min(1, 0.4 + level * 0.06);
      if (glow + 0.35 < expected) warns.push(`heat_tokens.glow ${glow} looks low for heat ${level} (scale suggests ~${expected.toFixed(2)})`);
    }
  }

  return { errs, warns };
}

const cards = loadCards(decksDir);
if (cards.size === 0) {
  console.error(`lint-recipes: no deck data under ${decksDir} — nothing was checked; refusing to pass`);
  process.exit(1);
}

let files = [];
if (singleFile) {
  files = [{ name: singleFile, recipes: [JSON.parse(readFileSync(singleFile, 'utf8'))] }];
} else if (existsSync(recipesDir)) {
  for (const f of readdirSync(recipesDir).filter((f) => f.endsWith('.json'))) {
    const parsed = JSON.parse(readFileSync(path.join(recipesDir, f), 'utf8'));
    files.push({ name: path.join(recipesDir, f), recipes: Array.isArray(parsed) ? parsed : [parsed] });
  }
} else {
  console.error(`lint-recipes: ${recipesDir} does not exist — nothing was checked; refusing to pass`);
  process.exit(1);
}

if (files.length === 0) {
  console.error(`lint-recipes: no .json recipes in ${recipesDir} — nothing was checked; refusing to pass`);
  process.exit(1);
}

let failed = 0;
let checked = 0;
let warnedCount = 0;
const seen = new Map();
const covered = new Set();

for (const { name, recipes } of files) {
  for (const [i, r] of recipes.entries()) {
    checked++;
    const label = `${name}${recipes.length > 1 ? `[${i}]` : ''}${r && r.card_id ? ` (${r.card_id})` : ''}`;
    const { errs, warns } = checkRecipe(r || {}, cards);
    if (r && typeof r.card_id === 'string') {
      if (seen.has(r.card_id)) errs.push(`duplicate recipe for ${r.card_id} (also in ${seen.get(r.card_id)})`);
      else seen.set(r.card_id, name);
      if (cards.has(r.card_id)) covered.add(r.card_id);
    }
    if (errs.length) {
      failed++;
      console.log(`FAIL ${label}`);
      for (const e of errs) console.log(`       ${e}`);
    } else {
      console.log(`ok   ${label}`);
    }
    if (warns.length) {
      warnedCount++;
      for (const w of warns) console.log(`       note: ${w}`);
    }
  }
}

// coverage, per deck
const byDeck = new Map();
for (const [id, meta] of cards) {
  if (!byDeck.has(meta.deck)) byDeck.set(meta.deck, { total: 0, done: 0 });
  const d = byDeck.get(meta.deck);
  d.total++;
  if (covered.has(id)) d.done++;
}
console.log('\ncoverage:');
for (const [deck, d] of [...byDeck].sort()) console.log(`  ${deck.padEnd(12)} ${d.done}/${d.total}`);

const total = [...cards.keys()].length;
console.log(`\n${covered.size}/${total} cards have a recipe${warnedCount ? `, ${warnedCount} with notes` : ''}`);
console.log(failed === 0 ? 'RECIPE CONTRACT PASS' : `${failed} of ${checked} recipe(s) FAILED the contract`);
process.exit(failed === 0 ? 0 : 1);
