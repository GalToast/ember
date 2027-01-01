#!/usr/bin/env node
/**
 * assert-apk-art.mjs — fail loud before an APK-mode build with no staged art.
 *
 * Why: the sideload APK resolves keeper frames from the gitignored
 * <repo>/art-local/*.webp glob (src/lib/art.apk.ts) plus gradle copyLocalArt.
 * A fresh clone / clean build tree has no art-local/, the glob expands to
 * nothing, and the build succeeds silently — only the 189 public spark/closer
 * frames in public/art ship, so every other staged card falls back to the
 * procedural band (measured 2026-12-30: C:\tmp\ember-s23-build had no
 * art-local at all while 1,609 frames were staged in the corpus/registry;
 * Fred caught cards missing art that was already staged).
 * scripts/build-apk-release.sh already asserted this, but hand-run
 * `npm run build:apk` + cap sync + gradle bypassed it. This guard runs from
 * prebuild:apk so EVERY apk-mode build path hits it.
 *
 * Contract:
 *   art-local missing or 0 webp  -> exit 1 (seed instructions), unless
 *                                   EMBER_ALLOW_NO_ART=1 (CI android job,
 *                                   which assembles a debug APK with no
 *                                   corpus by design — set explicitly there)
 *   0 < webp < registry staged   -> loud warning; exit 1 too when
 *                                   EMBER_REQUIRE_FULL_ART=1 (release builds)
 *   webp >= registry staged      -> ok
 * Registry = docs/art-registry.json totals.staged (absent/unreadable registry
 * only skips the partial check; the zero check always runs).
 *
 *   node scripts/assert-apk-art.mjs [--dir DIR] [--registry FILE]
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = process.env.EMBER_REPO_ROOT || dirname(dirname(fileURLToPath(import.meta.url)));
const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
};
const artDir = arg('dir', join(repoRoot, 'art-local'));
const registryPath = arg('registry', join(repoRoot, 'docs', 'art-registry.json'));

let staged = null;
try {
  const totals = JSON.parse(readFileSync(registryPath, 'utf8'))?.totals;
  if (Number.isInteger(totals?.staged)) staged = totals.staged;
} catch { /* partial check skipped; zero check below still runs */ }

const count = existsSync(artDir)
  ? readdirSync(artDir).filter((f) => f.toLowerCase().endsWith('.webp')).length
  : 0;

if (count === 0) {
  if (process.env.EMBER_ALLOW_NO_ART === '1') {
    console.warn(`assert-apk-art: WARNING — no staged art in ${artDir}; EMBER_ALLOW_NO_ART=1, building an art-free APK on purpose.`);
    process.exit(0);
  }
  console.error(`assert-apk-art: FAIL — no staged keeper art in ${artDir}.`);
  console.error('  An APK built now would silently ship only the public spark/closer frames;');
  console.error(`  every other staged card${staged ? ` (${staged} in docs/art-registry.json)` : ''} would fall back to the procedural band.`);
  console.error('  Seed it first: node scripts/seed-art.mjs   (source: C:/tmp/ember-art-full-recovery)');
  console.error('  or junction the main tree\'s art-local here. Deliberate art-free build: EMBER_ALLOW_NO_ART=1.');
  process.exit(1);
}

if (staged !== null && count < staged) {
  const msg = `assert-apk-art: ${count}/${staged} staged frames in ${artDir} — ${staged - count} staged cards would ship without art. Re-seed: node scripts/seed-art.mjs`;
  if (process.env.EMBER_REQUIRE_FULL_ART === '1') {
    console.error(`${msg} (EMBER_REQUIRE_FULL_ART=1)`);
    process.exit(1);
  }
  console.warn(`WARNING — ${msg}`);
  process.exit(0);
}

console.log(`assert-apk-art: ok — ${count} staged frames in ${artDir}${staged !== null ? ` (registry staged ${staged})` : ''}.`);
