#!/usr/bin/env node
/**
 * seed-art.mjs — stage keeper frames into art-local/ for a SIDELOAD (APK) build.
 *
 * THE RULING (board 5864, Fred 2026-12-05): explicit heat-10 keeper art ships in the sideloaded
 * APK only. The public Pages build and the public repo must never carry it. That is why this
 * script writes ONLY into `art-local/`, which is gitignored (see .gitignore) and checked by
 * scripts/assert-no-art.mjs in the Pages workflow.
 *
 * WHY A SOURCE OUTSIDE THE REPO
 * `public/` is a TRACKED directory here; art placed there would be committed to
 * github.com/GalToast/ember and survive in history after deletion. So the source of truth lives
 * outside the working tree and is copied in only for the build that is allowed to carry it.
 *
 * USAGE
 *   node scripts/seed-art.mjs                       # source: C:/tmp/ember-art-full-recovery (full 193-card corpus — see SRC note below)
 *   node scripts/seed-art.mjs --allow-shrink        # permit writing FEWER cards than art-local holds
 *   EMBER_ART_SRC=/path/to/frames node scripts/seed-art.mjs
 *   node scripts/seed-art.mjs --quality 82 --width 640
 *
 * RECOGNISED INPUT NAMES (either shape)
 *   <CARD>.png|webp|jpg                      e.g. EXJ-003.png           (already-picked keeper)
 *   batch<N>_<CARD>_s<SEED>_<idx>.png        e.g. batch5_EXJ-003_s7247_00001_.png
 *   inferno-<NNN>.<ext>                      e.g. inferno-001.png        (inferno keeper, staged shape)
 *   batch<N>_inferno-<NNN>_s<SEED>_<idx>.png e.g. batch7_inferno-002_s7247_00001_.png
 *
 * <CARD> is a card id: either [A-Z]{3}-\d{3} (e.g. EXJ-003), inferno-\d{3}
 * (e.g. inferno-001, lowercase), or a lowercase base-deck id
 * spark|closer|slowburn|afterdark|curious|mindfuck-\d{3} (e.g. spark-001).
 * Output is art-local/<CARD>.webp (e.g. art-local/inferno-001.webp).
 *
 * OUTPUT
 *   art-local/<CARD>.webp   resized to --width x proportional height, WebP
 *   art-local/.seed-report.json   what was written, skipped, or duplicated
 *
 * FAIL-LOUD CONTRACT
 *   - missing/empty source            -> exit 1, nothing written
 *   - two source files for one card   -> exit 1 and list them (a keeper must be one frame)
 *   - sharp missing                   -> exit 1 with the reason
 *   - corrupt/unreadable source frame -> exit 1, existing art-local/ untouched
 *   It never silently produces a partial set, because a partial set looks like a finished one.
 *   Frames are converted into a staging sibling first (#82: the old code
 *   rmSync'd art-local/ BEFORE sharp ran, so one corrupt source destroyed
 *   the staged set and left a partial one). art-local/ is swapped only
 *   after every frame converted successfully.
 */
import { readdirSync, mkdirSync, writeFileSync, rmSync, renameSync, existsSync, lstatSync, realpathSync, cpSync } from 'node:fs';
import { join, extname, basename } from 'node:path';

const argv = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};

// DEFAULT MUST NAME THE FULL 193-CARD CORPUS. This script rmSync()s art-local/ before
// seeding, so a partial source silently shrinks the set (2026-12-13 incident: a 7-file
// staging src wiped 193→7; recovered from ember-art(112) + staging-wave1 receipt(81)).
// C:/tmp/ember-art holds only the original 112 — do not point EMBER_ART_SRC at a partial
// keeper subset unless you intend to replace the whole art set.
const SRC = process.env.EMBER_ART_SRC || 'C:/tmp/ember-art-full-recovery';
const OUT = 'art-local';
const WIDTH = Number(arg('width', 512));
const QUALITY = Number(arg('quality', 80));
const IMAGE_EXT = new Set(['.png', '.webp', '.jpg', '.jpeg', '.avif']);
if (!Number.isInteger(WIDTH) || WIDTH < 16 || WIDTH > 4096 || !Number.isInteger(QUALITY) || QUALITY < 1 || QUALITY > 100) {
  console.error(`FAIL: --width ${WIDTH} / --quality ${QUALITY} out of range (width 16-4096, quality 1-100). Nothing written.`);
  process.exit(1);
}

let sharp;
try {
  ({ default: sharp } = await import('sharp'));
} catch (e) {
  console.error('FAIL: sharp is not available in this checkout.');
  console.error('      art seeding needs it to transcode; run `npm ci` first.');
  console.error(`      (${e.message})`);
  process.exit(1);
}

let files;
try {
  files = readdirSync(SRC).filter((f) => IMAGE_EXT.has(extname(f).toLowerCase()));
} catch (e) {
  console.error(`FAIL: cannot read art source: ${SRC}`);
  console.error(`      ${e.message}`);
  console.error('      Keep keeper frames outside the repo (the repo is public) and point at them');
  console.error('      with EMBER_ART_SRC. Nothing was written.');
  process.exit(1);
}

if (files.length === 0) {
  console.error(`FAIL: no image files in ${SRC} — refusing to write an empty art set.`);
  process.exit(1);
}

/** Map a filename to its card id, or null if it is not a recognised keeper name.
 *  Card ids: [A-Z]{3}-\d{3} (e.g. EXJ-003), inferno-\d{3} (e.g. inferno-001),
 *  or a lowercase base-deck id (spark|closer|slowburn|afterdark|curious|mindfuck)-\d{3}
 *  (e.g. spark-001). A filename that is not one of these shapes returns null
 *  (it is then reported as unrecognised and never staged). */
function cardOf(file) {
  const base = basename(file, extname(file));
  // comfy shape: batch<N>_<CARD>_s<SEED>_<idx>.png / heat9b<N>_<CARD>_s<SEED>_<idx>.png
  const comfy = base.match(/^(?:batch\d+|heat9b\d+)_((?:[A-Z]{3}-\d{3}|inferno-\d{3}|(?:spark|closer|slowburn|afterdark|curious|mindfuck)-\d{3}))_s\d+_\d+_?$/);
  if (comfy) return comfy[1];
  // staged shape: <CARD>.png|webp|jpg (e.g. EXJ-003.png, inferno-001.png, spark-001.png)
  const staged = base.match(/^((?:[A-Z]{3}-\d{3}|inferno-\d{3}|(?:spark|closer|slowburn|afterdark|curious|mindfuck)-\d{3}))$/);
  if (staged) return staged[1];
  return null;
}

const byCard = new Map();
const unrecognised = [];
for (const f of files) {
  const card = cardOf(f);
  if (!card) {
    unrecognised.push(f);
    continue;
  }
  if (!byCard.has(card)) byCard.set(card, []);
  byCard.get(card).push(f);
}

// A keeper is exactly ONE frame per card. Two matches means nobody picked yet — that is a
// content decision, not something this script should break a tie on.
const dupes = [...byCard.entries()].filter(([, v]) => v.length > 1);
if (dupes.length) {
  console.error(`FAIL: ${dupes.length} card(s) have more than one candidate frame.`);
  console.error('      A keeper must be a single picked frame; this script will not choose.');
  for (const [card, v] of dupes.slice(0, 10)) console.error(`  - ${card}: ${v.join(', ')}`);
  if (dupes.length > 10) console.error(`  ... and ${dupes.length - 10} more`);
  process.exit(1);
}

/**
 * SHRINK GUARD (2026-12-13 incident): this script rmSyncs OUT before seeding, so a
 * partial source silently shrinks the staged set (193 -> 7 happened with a
 * 7-file EMBER_ART_SRC). Refuse to write fewer cards than OUT already holds
 * unless --allow-shrink says the shrink is intended.
 */
const allowShrink = argv.includes('--allow-shrink');
let existing = 0;
try {
  existing = readdirSync(OUT).filter((f) => f.endsWith('.webp')).length;
} catch { /* first run: no art-local yet */ }
if (!allowShrink && byCard.size < existing) {
  console.error(`FAIL: source ${SRC} has ${byCard.size} card(s) but ${OUT}/ already holds ${existing}.`);
  console.error('      Seeding would DESTROY staged art. Point EMBER_ART_SRC at the full keeper corpus,');
  console.error('      or pass --allow-shrink if the shrink is intended. Nothing was written.');
  process.exit(1);
}

// Stage beside OUT (same filesystem, so the swap is a rename). Any failure
// before the swap leaves the existing art-local/ byte-for-byte intact.
const STAGING = `${OUT}.seed-staging-${process.pid}`;
rmSync(STAGING, { recursive: true, force: true });
mkdirSync(STAGING, { recursive: true });

const report = { source: SRC, width: WIDTH, quality: QUALITY, written: [], unrecognised: [], bytes: 0 };
try {
  for (const [card, [file]] of [...byCard.entries()].sort()) {
    const src = join(SRC, file);
    const dest = join(STAGING, `${card}.webp`);
    if (!basename(dest).includes(card)) {
      throw new Error(`output basename '${basename(dest)}' lacks card id '${card}'`);
    }
    const info = await sharp(src)
      .resize({ width: WIDTH, withoutEnlargement: true })
      .webp({ quality: QUALITY })
      .toFile(dest);
    report.written.push({ card, from: file, bytes: info.size, width: info.width, height: info.height });
    report.bytes += info.size;
  }
  report.unrecognised = unrecognised;
  writeFileSync(join(STAGING, '.seed-report.json'), JSON.stringify(report, null, 1));
} catch (e) {
  rmSync(STAGING, { recursive: true, force: true });
  console.error(`FAIL: seeding aborted before swap — ${e.message}`);
  console.error(`      Existing ${OUT}/ was NOT touched. Fix the source and re-run.`);
  process.exit(1);
}

// Swap staging into place. A junction/symlink OUT (lanes link the main
// tree's art-local) must keep pointing at its target, so replace the
// target's contents (with a moved-aside backup for rollback) instead of
// renaming over the link.
try {
  if (existsSync(OUT) && lstatSync(OUT).isSymbolicLink()) {
    const target = realpathSync(OUT);
    const backup = `${target}.seed-backup-${process.pid}`;
    mkdirSync(backup, { recursive: true });
    const moved = [];
    try {
      for (const name of readdirSync(target)) {
        renameSync(join(target, name), join(backup, name));
        moved.push(name);
      }
      for (const name of readdirSync(STAGING)) cpSync(join(STAGING, name), join(target, name));
    } catch (e) {
      for (const name of readdirSync(target)) rmSync(join(target, name), { recursive: true, force: true });
      for (const name of moved) renameSync(join(backup, name), join(target, name));
      rmSync(backup, { recursive: true, force: true });
      throw e;
    }
    rmSync(backup, { recursive: true, force: true });
    rmSync(STAGING, { recursive: true, force: true });
  } else if (existsSync(OUT)) {
    const backup = `${OUT}.seed-backup-${process.pid}`;
    rmSync(backup, { recursive: true, force: true });
    renameSync(OUT, backup);
    try {
      renameSync(STAGING, OUT);
    } catch (e) {
      renameSync(backup, OUT); // roll back: old set restored
      throw e;
    }
    rmSync(backup, { recursive: true, force: true });
  } else {
    renameSync(STAGING, OUT);
  }
} catch (e) {
  rmSync(STAGING, { recursive: true, force: true });
  console.error(`FAIL: could not swap staged art into ${OUT}/ — ${e.message}`);
  process.exit(1);
}

console.log(`seeded ${report.written.length} card(s) into ${OUT}/`);
console.log(`  ${(report.bytes / 1048576).toFixed(2)} MB total, ${WIDTH}px wide, webp q${QUALITY}`);
if (unrecognised.length) {
  console.log(`  ignored ${unrecognised.length} file(s) that are not keeper-shaped:`);
  for (const f of unrecognised.slice(0, 5)) console.log(`    - ${f}`);
}
console.log('  next: npm run build (PWA copies dist/art) or npm run build:apk (glob manifest)');
