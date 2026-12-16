/**
 * Preflight for the extreme-pack import.
 *
 * The 600-card drop arrives as Markdown, not as deck JSON, so "it is ready to ingest" has to be a
 * measurement rather than an assumption. This parses the drop and reports ONLY structural facts —
 * counts, field presence, and character lengths. It never prints card text, so it is safe to run and
 * paste in a room.
 *
 * What it answers, which is what the ingest lane actually needs:
 *   - how many cards the file really contains, and whether the ids are unique
 *   - which deck schema fields the drop supplies and which are MISSING (type, soften, love, bomb)
 *   - how many prompts exceed the 160-char lint cap and the 260-char fit ceiling
 *   - the heat distribution, to confirm the level band before LEVELS.extreme is relied on
 *
 * Usage:
 *   node scripts/preflight-extreme-import.mjs [--file PATH] [--json]
 *   default file: C:/tmp/ember-extreme-600.md
 */
import { readFileSync, existsSync, statfsSync } from 'node:fs';
import path from 'node:path';
import { freeBytesOf, evaluateFloor, parseFloorGB } from './disk-floor.mjs';

// Disk-floor gate first (2026-12-15 emergency: C: fell 51GB -> 3MB mid-campaign):
// a heavy ingest must not start below the floor. Uses the landed disk-floor API
// so the threshold definition lives in exactly one place. EMBER_DISK_FLOOR_GB
// overrides deliberately; --skip-disk-floor bypasses for measured exceptions.
if (!process.argv.includes('--skip-disk-floor')) {
  const driveRoot = path.parse(path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')), '..')).root;
  let verdict;
  try { verdict = evaluateFloor(freeBytesOf(statfsSync(driveRoot)), parseFloorGB(process.env.EMBER_DISK_FLOOR_GB)); }
  catch (e) { console.error(`preflight: cannot statfs ${driveRoot} — ${e.code || ''} ${e.message}`); process.exit(2); }
  if (!verdict.ok) {
    console.error(`preflight: ${verdict.freeGB === null ? 'unknown free space' : verdict.freeGB.toFixed(2) + 'GB free'} on ${driveRoot} is BELOW the ${verdict.floorGB}GB disk floor — aborting before ingest (free space or set EMBER_DISK_FLOOR_GB deliberately).`);
    process.exit(1);
  }
}

// OWNER DECISION 2026-11-27 (Fred via muse-vm): the extreme deck is capped at 260 characters, not
// 160. 160 was calibrated for the base decks; the extreme median is 233 and carries the specificity
// that IS the content; 260 is the existing fit ceiling. The cap applies to the extreme deck ONLY —
// widening it to another deck is not authorized, and scripts/lint-decks.mjs enforces that scoping.
const TEXT_MAX = 260; // extreme deck cap (owner decision 2026-11-27)
const FIT_CEILING = 260; // scripts/lint-fit.mjs — same ceiling, so a card that passes lint fits the band
const REQUIRED_FIELDS = ['type']; // deck schema minimum supplied per card
// The drop labels the prompt bullet "card"; the deck schema calls it "text". Treat them as aliases
// so a naming difference does not get reported as a missing required field.
const TEXT_ALIASES = ['card', 'text', 'prompt'];
const CONDITIONAL_FIELDS = ['soften']; // required when type is dare/challenge

const argOf = (flag, dflt) => {
  const i = process.argv.indexOf(flag);
  return i === -1 ? dflt : process.argv[i + 1];
};
const file = argOf('--file', 'C:/tmp/ember-extreme-600.md');
const asJson = process.argv.includes('--json');

if (!existsSync(file)) {
  console.error(`preflight: no such file ${file}`);
  process.exit(1);
}

const lines = readFileSync(file, 'utf8').split('\n');
const cards = [];
let cur = null;
for (const ln of lines) {
  const head = /^###\s+(\S+)\s*$/.exec(ln);
  if (head) {
    cur = { id: head[1], fields: {} };
    cards.push(cur);
    continue;
  }
  if (/^#\s+/.test(ln)) cur = null; // a depth-1 heading ends the card list
  if (!cur) continue;
  const bullet = /^\s*-\s*([^:]{1,40}):\s*([\s\S]*)$/.exec(ln);
  if (bullet) cur.fields[bullet[1].trim().toLowerCase()] = bullet[2].trim();
}

const ids = cards.map((c) => c.id);
const uniqueIds = new Set(ids);
const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);

// the prompt is the 'card' bullet in this drop; fall back to any non-spec bullet
const SPEC = new Set(['animation', 'heat', 'deck', 'pivot', 'duration', 'easing', 'silhouette', 'loop']);
const promptOf = (c) =>
  c.fields.card ?? Object.entries(c.fields).find(([k]) => !SPEC.has(k))?.[1] ?? '';

const lengths = cards.map((c) => promptOf(c).length);
const heats = cards
  .map((c) => Number.parseInt(c.fields.heat ?? '', 10))
  .filter((n) => Number.isFinite(n));

const present = new Map();
for (const c of cards) for (const k of Object.keys(c.fields)) present.set(k, (present.get(k) ?? 0) + 1);

const hasText = TEXT_ALIASES.some((a) => present.has(a));
// Per-card field coverage — the contract Muse's edit has to satisfy.
const TYPES = new Set(['truth', 'dare', 'challenge', 'ice', 'topic']);
const withType = cards.filter((c) => TYPES.has(String(c.fields.type ?? '').trim().toLowerCase())).length;
const needsSoften = cards.filter((c) => ['dare', 'challenge'].includes(String(c.fields.type ?? '').trim().toLowerCase()));
const needsSoftenWithSoften = needsSoften.filter((c) => String(c.fields.soften ?? '').trim().length > 0).length;
const badTypeValues = [...new Set(cards.map((c) => String(c.fields.type ?? '').trim()).filter((v) => v && !TYPES.has(v.toLowerCase())))];

const missingRequired = [...REQUIRED_FIELDS.filter((f) => !present.has(f)), ...(hasText ? [] : ['text'])];
const missingConditional = CONDITIONAL_FIELDS.filter((f) => !present.has(f));
const overLint = lengths.filter((L) => L > TEXT_MAX).length;
const overFit = lengths.filter((L) => L > FIT_CEILING).length;
const heatHistogram = heats.reduce((acc, h) => ((acc[h] = (acc[h] ?? 0) + 1), acc), {});

const report = {
  file,
  cards: cards.length,
  uniqueIds: uniqueIds.size,
  duplicateIds: dupes.length,
  idPrefixes: [...new Set(ids.map((i) => i.replace(/\d+$/, '')))].sort(),
  fieldsPresent: Object.fromEntries([...present].sort((a, b) => b[1] - a[1])),
  missingRequiredFields: missingRequired,
  missingConditionalFields: missingConditional,
  promptLength: {
    min: Math.min(...lengths),
    max: Math.max(...lengths),
    median: [...lengths].sort((a, b) => a - b)[Math.floor(lengths.length / 2)],
    overLintCap: overLint,
    overFitCeiling: overFit,
    lintCap: TEXT_MAX,
    fitCeiling: FIT_CEILING,
  },
  heat: { parsed: heats.length, histogram: heatHistogram, min: Math.min(...heats), max: Math.max(...heats) },
  verdict: {
    ingestableAsIs:
      hasText && withType === cards.length && overLint === 0 && dupes.length === 0 &&
      needsSoftenWithSoften === needsSoften.length,
    typeCoverage: `${withType}/${cards.length}`,
    softenCoverage: `${needsSoftenWithSoften}/${needsSoften.length} dare|challenge`,
    badTypeValues,
    blockers: [
      ...(withType < cards.length ? [`type: only ${withType} of ${cards.length} cards carry a valid truth/dare/challenge/ice/topic`] : []),
      ...(needsSoftenWithSoften < needsSoften.length
        ? [`soften: only ${needsSoftenWithSoften} of ${needsSoften.length} dare/challenge cards have one`]
        : []),
      ...(badTypeValues.length ? [`type: invalid values present: ${badTypeValues.slice(0, 5).join(', ')}`] : []),
      ...missingRequired.map((f) => `${f}: absent from every card (deck schema requires it)`),
      ...(overLint ? [`text: ${overLint} of ${cards.length} prompts exceed the ${TEXT_MAX}-char lint cap`] : []),
      ...(dupes.length ? [`ids: ${dupes.length} duplicate card ids`] : []),
      ...(missingConditional.length
        ? [`${missingConditional.join(', ')}: absent — required on every dare/challenge once types are assigned`]
        : []),
    ],
  },
};

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

console.log(`preflight: ${file}`);
console.log(`  cards                ${report.cards} (${report.uniqueIds} unique ids, ${report.duplicateIds} duplicates)`);
console.log(`  id prefixes          ${report.idPrefixes.join(' ')}`);
console.log(`  fields present       ${Object.entries(report.fieldsPresent).map(([k, v]) => `${k}:${v}`).join('  ')}`);
console.log(`  prompt length        min ${report.promptLength.min} / median ${report.promptLength.median} / max ${report.promptLength.max}`);
console.log(`    over ${TEXT_MAX} (lint)   ${report.promptLength.overLintCap} of ${report.cards}`);
console.log(`    over ${FIT_CEILING} (fit)    ${report.promptLength.overFitCeiling} of ${report.cards}`);
console.log(`  heat                 ${JSON.stringify(report.heat.histogram)} (min ${report.heat.min}, max ${report.heat.max})`);
if (report.missingRequiredFields.length) console.log(`  MISSING REQUIRED     ${report.missingRequiredFields.join(', ')}`);
if (report.missingConditionalFields.length) console.log(`  MISSING CONDITIONAL  ${report.missingConditionalFields.join(', ')}`);
console.log(`  type coverage        ${report.verdict.typeCoverage}`);
console.log(`  soften coverage      ${report.verdict.softenCoverage}`);
console.log(`\ningestable as-is: ${report.verdict.ingestableAsIs ? 'YES' : 'NO'}`);
for (const b of report.verdict.blockers) console.log(`  BLOCKER  ${b}`);
