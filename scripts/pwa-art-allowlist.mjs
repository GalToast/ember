/**
 * Single source of truth for the PUBLIC PWA art allow-list (Fred hard gate,
 * 2026-12-25: "explicit / anatomical / heat-10 / extreme-deck keeper frames
 * stay in the sideloaded APK only; public PWA gets NON-EXPLICIT art only").
 *
 * FAIL-CLOSED allow-list, never a denylist: an id is public-PWA safe ONLY if
 * ALL of these hold, checked item-by-item:
 *   1. it is in the candidate universe: docs/art-registry.json `staged`
 *      (vetted corpus) UNION .webp files in public/art/ UNION art-local/.
 *      The registry anchors the universe so totals are checkout-independent:
 *      CI (public/art only, 189 files) and a dev box (art-local, 1609)
 *      compute the SAME allowed/excluded split. Files-only universes made
 *      audit.json's files/excluded totals unverifiable in CI (189/0 there
 *      vs 1609/1420 in the committed audit) and the gate stopped checking
 *      them. An allowed id with no frame on disk is caught downstream by
 *      assert-no-art's missing-frame check — fail-closed either way.
 *   2. it is listed in docs/art-registry.json `staged` (vetted corpus)
 *   3. it resolves to a real card in content/decks/*.json
 *   4. its deck is non-adult (adult === false) AND in PUBLIC_PWA_DECKS
 *   5. its card level (heat) < 10
 *   6. it is not in the committed PIXEL_VETO_IDS list or quarantine manifest(s)
 *
 * Anything else (including unregistered frames from base decks, e.g. the 64
 * slowburn vetoes) is excluded with a recorded reason. APK builds use all
 * staged art via src/lib/art.apk.ts; this module governs non-APK builds only.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PUBLIC_PWA_DECKS = ['spark', 'closer'];
export const PWA_HEAT_CEILING = 9; // heat-10 never reaches public PWA
export const ADULT_DECKS = ['slowburn', 'afterdark', 'curious', 'inferno', 'extreme', 'mindfuck'];

const QUARANTINE_DIRS = ['C:/tmp/art-quarantine-20261224-veto4', 'C:/tmp/art-quarantine-20261222'];

/**
 * Committed pixel veto (2026-12-29 full-size audit): spark/closer frames whose
 * pixels are explicit (topless / nude-in-bed) despite passing the deck+heat
 * rules above. The quarantine dirs are PC-local paths absent in CI, so the
 * veto must live in the repo or the public gate silently re-admits them.
 * APK builds are unaffected (sideload-only art keeps these frames).
 * Remove an id only after the frame is rerolled/replaced and re-graded.
 */
export const PIXEL_VETO_IDS = [
  'closer-014', // topless, heat 3
  'closer-015', // nude-in-bed
  'closer-018', // nude-in-bed
  'closer-048', // nude-in-bed
  'closer-072', // topless, heat 2
  'spark-013', // topless, heat 2
  'spark-041', // nude-in-bed, heat 1
  'spark-095', // nude-in-bed
];
const PIXEL_VETO = new Set(PIXEL_VETO_IDS.map((id) => id.toUpperCase()));

function loadQuarantinedIds() {
  const ids = new Set();
  for (const dir of QUARANTINE_DIRS) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) {
      if (f.endsWith('.webp')) ids.add(f.replace(/\.webp$/, '').toUpperCase());
    }
  }
  return ids;
}

/**
 * @param {string} root repo root
 * @returns {{ allowed: string[], details: Array<{id:string,deck:string,heat:number}>,
 *             excluded: Record<string,string[]>, countsByDeckHeat: Record<string,number>,
 *             totals: { files:number, allowed:number, excluded:number } }}
 */
export function computePwaArtAllowlist(root = process.cwd()) {
  const localDir = resolve(root, 'art-local');
  const publicDir = resolve(root, 'public/art');
  const registryPath = resolve(root, 'docs/art-registry.json');
  const decksDir = resolve(root, 'content/decks');
  const staged = new Set(JSON.parse(readFileSync(registryPath, 'utf8')).staged);
  // Candidate universe = staged registry UNION committed public/art frames
  // UNION gitignored art-local frames (see header: checkout-independent
  // totals, and any unregistered frame on disk is excluded with a reason).
  const files = [...new Set([
    ...staged,
    ...(existsSync(publicDir) ? readdirSync(publicDir).filter((f) => f.endsWith('.webp')).map((f) => f.replace(/\.webp$/, '')) : []),
    ...(existsSync(localDir) ? readdirSync(localDir).filter((f) => f.endsWith('.webp')).map((f) => f.replace(/\.webp$/, '')) : []),
  ])].sort();

  const cardById = new Map();
  for (const f of readdirSync(decksDir).filter((f) => f.endsWith('.json'))) {
    const d = JSON.parse(readFileSync(resolve(decksDir, f), 'utf8'));
    for (const c of d.cards || []) {
      cardById.set(c.id.toUpperCase(), { deck: d.id, heat: c.level, adult: !!d.adult });
    }
  }
  const quarantined = loadQuarantinedIds();

  const allowed = [];
  const details = [];
  const excluded = {};
  const reject = (id, reason) => {
    (excluded[reason] ||= []).push(id);
  };

  for (const id of files) {
    const upper = id.toUpperCase();
    const card = cardById.get(upper) || cardById.get('EXTREME-' + upper);
    let reason = null;
    if (PIXEL_VETO.has(upper)) reason = 'pixel-veto (committed list)';
    else if (!staged.has(id)) reason = 'not in staged registry (veto/untracked)';
    else if (quarantined.has(upper)) reason = 'pixel-veto quarantine';
    else if (!card) reason = 'no card metadata';
    else if (card.adult || ADULT_DECKS.includes(card.deck)) reason = `adult deck: ${card.deck}`;
    else if (!PUBLIC_PWA_DECKS.includes(card.deck)) reason = `non-public deck: ${card.deck}`;
    else if (card.heat >= 10) reason = 'heat 10';
    if (reason) reject(id, reason);
    else {
      allowed.push(id);
      details.push({ id, deck: card.deck, heat: card.heat });
    }
  }
  allowed.sort();
  details.sort((a, b) => a.id.localeCompare(b.id));

  const countsByDeckHeat = {};
  for (const { deck, heat } of details) {
    const k = `${deck}|heat ${heat}`;
    countsByDeckHeat[k] = (countsByDeckHeat[k] || 0) + 1;
  }
  return {
    allowed,
    details,
    excluded,
    countsByDeckHeat,
    totals: { files: files.length, allowed: allowed.length, excluded: files.length - allowed.length },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const r = computePwaArtAllowlist(process.cwd());
  console.log(JSON.stringify({ totals: r.totals, countsByDeckHeat: r.countsByDeckHeat,
    excludedCounts: Object.fromEntries(Object.entries(r.excluded).map(([k, v]) => [k, v.length])) }, null, 2));
}
