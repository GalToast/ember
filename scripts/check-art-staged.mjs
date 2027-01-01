#!/usr/bin/env node
/**
 * check-art-staged.mjs — an APK build must not silently ship without art.
 *
 * Root cause (Fred 2026-12-30, "cards that should have art that's already
 * been staged are missing art in ember app"): the S23 build clone had NO
 * art-local/ directory, so art.apk.ts's import.meta.glob matched nothing
 * and the signed APK shipped with only the 189 public spark/closer frames
 * while 1,609 keeper frames sat staged in the PC corpus. The build was
 * green; the cards were bare. Nothing anywhere compared the two numbers.
 *
 * This guard runs in prebuild:apk: art-local/*.webp must cover the staged
 * set in docs/art-registry.json, or the build fails loud with the seed
 * command. CI fixture/Android jobs that deliberately build art-less set
 * EMBER_ART_PARTIAL=1 — an explicit opt-out, never the default.
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';

if (process.env.EMBER_ART_PARTIAL === '1') {
  console.log('check-art-staged: EMBER_ART_PARTIAL=1 — partial art set allowed (CI fixture).');
  process.exit(0);
}

let staged = 0;
try {
  const registry = JSON.parse(readFileSync('docs/art-registry.json', 'utf8'));
  staged = Array.isArray(registry.staged) ? registry.staged.length : 0;
} catch {
  console.error('FAIL check-art-staged: docs/art-registry.json unreadable — cannot verify staged art.');
  process.exit(1);
}

const present = existsSync('art-local')
  ? readdirSync('art-local').filter((f) => f.endsWith('.webp')).length
  : 0;

if (present < staged) {
  console.error(
    `FAIL check-art-staged: art-local/ holds ${present} keeper frames, registry says ${staged} staged.\n` +
    '      An APK built now would ship bare cards. Seed first:\n' +
    '        node scripts/seed-art.mjs   (source: C:/tmp/ember-art-full-recovery, or EMBER_ART_SRC)\n' +
    '      Deliberate art-less build (CI fixture): EMBER_ART_PARTIAL=1 npm run build:apk',
  );
  process.exit(1);
}
console.log(`check-art-staged: ${present} keeper frames in art-local/ (registry staged ${staged}).`);
