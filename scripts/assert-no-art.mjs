#!/usr/bin/env node
/**
 * assert-no-art.mjs — G2 deploy gate (filename kept for deploy.yml compatibility).
 *
 * Owner hard gate 2026-12-25 (Fred / muse-vm 1798180796515 + 1798180796520):
 *   explicit / anatomical / heat-10 / extreme-deck keeper frames are SIDELOAD-APK
 *   ONLY. Public PWA (GitHub Pages) gets NON-EXPLICIT art only.
 *
 * CONTRACT
 *   node scripts/assert-no-art.mjs [distDir]   (distDir defaults to ./dist)
 *   exit 0 -> art-local/ untracked AND dist/art contains ONLY allow-listed
 *             non-explicit frames, manifest matches the allow-list exactly,
 *             and audit.json is present and consistent.
 *   exit 1 -> ANY banned frame in dist/art or manifest, stale/missing audit,
 *             or tracked art-local/ files. Deploy MUST fail.
 */
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, resolve } from 'node:path';
import { computePwaArtAllowlist } from './pwa-art-allowlist.mjs';

// Matcher constants retained from the original art-free gate (source-pinned by
// tests/art-id-base-decks.test.mjs); they define the staged art filename
// vocabulary and also catch any art leaked into non-art dist paths.
const IMAGE = /\.(webp|png|jpe?g|avif)$/i;
const ART_DIR = /(^|[/\\])(art|art-local)[/\\]/;
const STAGED = /(^|[/\\])(?:[A-Z]{3}-\d{3}|inferno-\d{3}|(?:spark|closer|slowburn|afterdark|curious|mindfuck)-\d{3})(-[A-Za-z0-9_-]{4,})?\.(webp|png|jpe?g|avif)$/;
const COMFY = /(^|[/\\])batch\d+_(?:[A-Z]{3}-\d{3}|inferno-\d{3}|(?:spark|closer|slowburn|afterdark|curious|mindfuck)-\d{3})_s\d+_\d+_\.(webp|png|jpe?g|avif)$/;
const KEEPER_SHAPE = new RegExp(`${ART_DIR.source}|${STAGED.source}|${COMFY.source}`);

const publicArtDir = resolve(process.cwd(), 'public/art');
const distDir = resolve(process.argv[2] || 'dist');
const artDir = resolve(distDir, 'art');
const fails = [];
const fail = (line) => fails.push(line);

let tracked = '';
try {
  tracked = execSync('git ls-files art-local', { encoding: 'utf8' }).trim();
} catch {
  /* not a git checkout (CI tarball, etc.) — nothing to assert */
}
if (tracked) {
  fail('art-local/ must never be tracked in the public repo');
  for (const f of tracked.split('\n').slice(0, 20)) fail(`  - ${f}`);
}

const list = computePwaArtAllowlist(process.cwd());
const allowed = new Set(list.allowed);
const bannedByReason = new Map();
for (const [reason, ids] of Object.entries(list.excluded)) {
  for (const id of ids) bannedByReason.set(id, reason);
}

// Owner GO 2026-12-25: ONLY allow-listed non-explicit frames may be git-tracked in public/art/.
let trackedPublic = '';
try {
  trackedPublic = execSync('git ls-files public/art', { encoding: 'utf8' }).trim();
} catch {
  /* not a git checkout — CI artifact still checked via dist/art below */
}
const allowedSet = new Set(list.allowed);
if (trackedPublic) {
  for (const rel of trackedPublic.split('\n')) {
    const base = rel.replace(/^public\/art\//, '');
    if (base === 'manifest.json' || base === 'audit.json') continue;
    if (!base.endsWith('.webp')) { fail(`non-frame file tracked in public/art: ${rel}`); continue; }
    const id = base.replace(/\.webp$/, '');
    if (!allowedSet.has(id)) fail(`BANNED id tracked in git public/art: ${id}.webp`);
  }
}
// public/art on disk (not just git-tracked): an untracked banned frame there
// is copied into dist by vite exactly like a tracked one.
if (existsSync(publicArtDir)) {
  for (const f of readdirSync(publicArtDir)) {
    if (f === 'manifest.json' || f === 'audit.json') continue;
    if (!f.endsWith('.webp')) { fail(`non-frame file in public/art: ${f}`); continue; }
    const id = f.replace(/\.webp$/, '');
    if (!allowedSet.has(id)) fail(`BANNED id in public/art: ${f} (${bannedByReason.get(id) || 'not allow-listed'})`);
  }
  const publicIds = readdirSync(publicArtDir).filter((f) => f.endsWith('.webp')).map((f) => f.replace(/\.webp$/, ''));
  const missingPublic = list.allowed.filter((id) => !publicIds.includes(id));
  if (missingPublic.length) fail(`public/art missing ${missingPublic.length} allow-listed frames: ${missingPublic.slice(0, 10).join(', ')}`);
}
if (!existsSync(artDir) || readdirSync(artDir).filter((f) => f.endsWith('.webp')).length === 0) {
  fail('dist/art is empty or missing (PWA art must ship allow-listed frames)');
}
if (existsSync(artDir)) {
  const onDisk = readdirSync(artDir).filter((f) => f.endsWith('.webp')).map((f) => f.replace(/\.webp$/, ''));
  for (const id of onDisk) {
    if (!allowed.has(id)) fail(`BANNED frame in dist/art: ${id}.webp (${bannedByReason.get(id) || 'not allow-listed'})`);
  }
  const missing = list.allowed.filter((id) => !onDisk.includes(id));
  if (missing.length) fail(`dist/art missing ${missing.length} allow-listed frames (stale build?)`);

  const manifestPath = resolve(artDir, 'manifest.json');
  if (!existsSync(manifestPath)) fail('dist/art/manifest.json missing');
  else {
    let ids = [];
    try { ids = JSON.parse(readFileSync(manifestPath, 'utf8')); }
    catch { fail('dist/art/manifest.json invalid JSON'); }
    if (Array.isArray(ids)) {
      if (new Set(ids).size !== ids.length) fail('dist/art/manifest.json contains duplicate ids');
      for (const id of ids) {
        if (!allowed.has(id)) fail(`BANNED id in dist/art/manifest.json: ${id} (${bannedByReason.get(id) || 'not allow-listed'})`);
      }
      for (const id of list.allowed) if (!ids.includes(id)) fail(`manifest.json missing allow-listed id: ${id}`);
    } else fail('dist/art/manifest.json is not an array of ids');
  }

  const auditPath = resolve(artDir, 'audit.json');
  if (!existsSync(auditPath)) fail('dist/art/audit.json missing (cannot prove exclusion item-by-item)');
  else {
    let audit;
    try { audit = JSON.parse(readFileSync(auditPath, 'utf8')); }
    catch { fail('dist/art/audit.json invalid JSON'); }
    if (audit) {
      // FULL audit consistency, not just allowed: files/excluded totals and
      // per-reason excluded counts must match the computed universe, or a
      // stale audit (1609/189/1420 vs a 189-file tree) passes unnoticed.
      for (const k of ['files', 'allowed', 'excluded']) {
        if (audit.totals?.[k] !== list.totals[k]) fail(`audit.json totals.${k} ${audit.totals?.[k]} != ${list.totals[k]} (stale audit?)`);
      }
      if (JSON.stringify(audit.countsByDeckHeat) !== JSON.stringify(list.countsByDeckHeat)) {
        fail('audit.json countsByDeckHeat mismatch (stale build?)');
      }
      const excludedCounts = Object.fromEntries(
        Object.entries(list.excluded).map(([k, v]) => [k, v.length]).sort(([a], [b]) => a.localeCompare(b)),
      );
      const auditExcluded = audit.excludedCounts && typeof audit.excludedCounts === 'object'
        ? Object.fromEntries(Object.entries(audit.excludedCounts).sort(([a], [b]) => a.localeCompare(b)))
        : null;
      if (JSON.stringify(auditExcluded) !== JSON.stringify(excludedCounts)) {
        fail(`audit.json excludedCounts mismatch: ${JSON.stringify(audit.excludedCounts)} != ${JSON.stringify(excludedCounts)} (stale audit?)`);
      }
    }
  }
}

// Whole-dist walk (the bypass this closes: nested dirs, .png, renamed files,
// and non-art paths all passed when only top-level dist/art/*.webp and
// pattern-matched dist/assets names were checked). Every image anywhere in
// dist must be byte-identical to a vetted source image (vite copies public/
// and src/ assets verbatim), and card-art-shaped names are only legal as
// allow-listed top-level dist/art/<id>.webp.
//
// Vetting is FAIL-CLOSED and never self-referential (#10): hashing whatever
// happens to sit under public//src/ meant an explicit frame dropped at
// public/hero-entry.webp vetted ITSELF and shipped. Non-art images are
// vetted only by the reviewed sha256 pins in scripts/pwa-image-pins.json;
// card art only by the allow-list above. Adding or changing any non-art
// image fails this gate until a human reviews the pixels and updates the
// pin — that review is the point.
const vettedHashes = new Set();
{
  let pins = null;
  try { pins = JSON.parse(readFileSync(resolve(process.cwd(), 'scripts/pwa-image-pins.json'), 'utf8')); }
  catch { fail('scripts/pwa-image-pins.json missing or invalid — non-art images cannot be vetted'); }
  if (pins && typeof pins === 'object' && !Array.isArray(pins)) {
    const seen = new Set();
    const pinWalk = (dir) => {
      if (!existsSync(dir)) return;
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { pinWalk(p); continue; }
        if (!IMAGE.test(name) && !/\.svg$/i.test(name)) continue;
        const rel = relative(process.cwd(), p).replaceAll('\\', '/');
        if (rel.startsWith('public/art/')) {
          // Card art: only allow-listed frames vet, by id.
          const id = name.replace(/\.webp$/, '');
          if (name.endsWith('.webp') && allowed.has(id)) {
            vettedHashes.add(createHash('sha256').update(readFileSync(p)).digest('hex'));
          }
          continue;
        }
        seen.add(rel);
        const h = createHash('sha256').update(readFileSync(p)).digest('hex');
        if (!(rel in pins)) fail(`unpinned non-art image (review pixels, then pin in scripts/pwa-image-pins.json): ${rel}`);
        else if (pins[rel] !== h) fail(`non-art image changed since pin review (re-review pixels before updating pin): ${rel}`);
        else vettedHashes.add(h);
      }
    };
    pinWalk(resolve(process.cwd(), 'public'));
    pinWalk(resolve(process.cwd(), 'src'));
    for (const rel of Object.keys(pins)) {
      if (!seen.has(rel)) fail(`stale image pin (file gone, remove pin): ${rel}`);
    }
  }
}
if (existsSync(distDir)) {
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) { walk(p); continue; }
      const rel = relative(distDir, p).replaceAll('\\', '/');
      if (!IMAGE.test(name) && !/\.svg$/i.test(name)) continue;
      const inArtTop = /^art\/[^/]+\.webp$/.test(rel);
      if (STAGED.test(rel) || COMFY.test(rel)) {
        const id = name.replace(/\.[^.]+$/, '');
        if (!(inArtTop && allowed.has(id))) fail(`BANNED art-shaped image in dist: ${rel}`);
      }
      if (rel.startsWith('art/') && !inArtTop) fail(`unexpected file under dist/art (nested or non-webp): ${rel}`);
      const h = createHash('sha256').update(readFileSync(p)).digest('hex');
      if (!vettedHashes.has(h)) fail(`unvetted image in dist (not byte-identical to any public/ or src/ image): ${rel}`);
    }
  };
  walk(distDir);
}
void KEEPER_SHAPE;

if (fails.length) {
  console.error(`FAIL: explicit-art sideload-only gate — ${fails.length} violation(s):`);
  for (const f of fails.slice(0, 30)) console.error(`  ${f}`);
  if (fails.length > 30) console.error(`  ... and ${fails.length - 30} more`);
  process.exit(1);
}
console.log(`ok: public PWA art gate PASS — ${list.totals.allowed} non-explicit frames allowed, ${list.totals.excluded} excluded; art-local/ untracked.`);
