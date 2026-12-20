#!/usr/bin/env node
/**
 * assert-no-art.mjs — G2 gate for Fred's sideload-only ruling (board 5864).
 *
 * THE RULE
 * Explicit heat-10 keeper art ships in the sideloaded APK only. The public GitHub Pages
 * build — and the public repo it deploys from — must never carry it.
 *
 * WHY A GATE AND NOT A CONVENTION
 * `public/` is a TRACKED directory, so art placed there is not merely published, it is
 * COMMITTED to github.com/GalToast/ember and survives in history after deletion. A prose
 * convention has already been outgrown once in this repo (the anatomy gate); the only thing
 * that survives a tired commit is a check that exits non-zero.
 *
 * CONTRACT
 *   node scripts/assert-no-art.mjs [distDir]        default: dist
 *   exit 0  -> no art found, safe to deploy
 *   exit 1  -> art found (paths printed) OR staged art is tracked by git
 *
 * TWO CHECKS, BOTH REQUIRED
 *   1. the BUILT OUTPUT contains no art-shaped file
 *   2. git does not TRACK anything under art-local/  (i.e. it never entered history)
 *
 * Art files are recognised by the staging convention, not by guessing at content:
 * anything under an `art/` directory inside dist, or any image whose name matches the
 * keeper-frame shape (<DECK>-###[_s<seed>]). Kept deliberately blunt: a false positive
 * costs one rename, a false negative costs the repo.
 */
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { execSync } from 'node:child_process';

const DIST = process.argv[2] || 'dist';
const IMAGE = /\.(webp|png|jpe?g|avif)$/i;
// Three signals, each deliberately narrow. Case-SENSITIVE deck ids: an /i flag here once made
// `icon-512.png` match, which failed the gate on a clean build (mutation test T1, 2026-12-05).
const ART_DIR = /(^|[/\\])(art|art-local)[/\\]/;
// staged shape, e.g. EXJ-003.webp — and its Vite-emitted form EXJ-003-V5OM0VXh.webp, where the
// bundler appends a content hash. Both must match; the first version of this pattern required the
// extension immediately after the card id and therefore missed every real artifact.
// Id shapes include the lowercase decks: inferno-001.webp, spark-001.webp — the gate must
// catch them in dist/ exactly like an XXX-### keeper (they are the same heat-10 art).
const STAGED = /(^|[/\\])(?:[A-Z]{3}-\d{3}|inferno-\d{3}|(?:spark|closer|slowburn|afterdark|curious|mindfuck)-\d{3})(-[A-Za-z0-9_-]{4,})?\.(webp|png|jpe?g|avif)$/;
// ComfyUI output shape, e.g. batch5_EXI-048_s7221_00001_.png — note the trailing _00001_
// before the extension; an earlier pattern anchored straight to `.<ext>$` and missed these.
const COMFY = /(^|[/\\])batch\d+_(?:[A-Z]{3}-\d{3}|inferno-\d{3}|(?:spark|closer|slowburn|afterdark|curious|mindfuck)-\d{3})_s\d+_\d+_\.(webp|png|jpe?g|avif)$/;
const KEEPER_SHAPE = new RegExp(`${ART_DIR.source}|${STAGED.source}|${COMFY.source}`);

function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out; // missing dist = nothing to assert about; the build step already failed loudly
  }
  for (const e of entries) {
    const p = join(dir, e);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const problems = [];

// Check 1 — the built artifact
for (const file of walk(DIST)) {
  const rel = relative(DIST, file);
  if (IMAGE.test(file) && KEEPER_SHAPE.test(rel)) problems.push(`built output: ${rel}`);
}

// Check 1b — INLINED art. Vite turns small assets into `data:image/...;base64,` inside JS, which
// a walk-for-files check cannot see (found on 2026-12-05: an APK build carried 2 inlined frames
// while this gate returned 0). vite.config.ts now refuses to inline art-local/, so this is
// defence in depth rather than the primary guard.
const TEXT = /\.(js|mjs|cjs|css|html|json|map|svg)$/i;
for (const file of walk(DIST)) {
  if (!TEXT.test(file)) continue;
  let body;
  try {
    body = readFileSync(file, 'utf8');
  } catch {
    continue;
  }
  if (/data:image\/(webp|png|jpe?g|avif);base64,/i.test(body)) {
    problems.push(`INLINED image data URI in: ${relative(DIST, file)}`);
  }
}

// Check 2 — the repo. `git ls-files` lists TRACKED files, which is what a leak looks like:
// a working-tree file that is merely ignored is fine and expected during an APK build.
let tracked = '';
try {
  tracked = execSync('git ls-files art-local', { encoding: 'utf8' }).trim();
} catch {
  /* not a git checkout (CI tarball, etc.) — check 1 still applies */
}
if (tracked) {
  problems.push(...tracked.split('\n').map((f) => `TRACKED IN GIT: ${f}`));
}

if (problems.length) {
  console.error('FAIL: explicit art must not ship in the Pages build, and must never be committed.');
  console.error('      sideload-only ruling, board 5864 — the repo is public.');
  for (const p of problems.slice(0, 20)) console.error(`  - ${p}`);
  if (problems.length > 20) console.error(`  ... and ${problems.length - 20} more`);
  console.error('  fix: keep art in C:/tmp/ember-art and build the APK with art-local/ present,');
  console.error('       or delete the offending files before deploying.');
  process.exit(1);
}

console.log(`ok: no explicit art in ${DIST} and none tracked under art-local/`);
