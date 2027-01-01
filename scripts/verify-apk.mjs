// Guard: the APK must contain the bundle that dist/index.html points at.
//
// Why this exists — measured 2026-11-07: `npx cap sync` copies what is currently
// in dist/ into android/app/src/main/assets/public. Run it *before* a rebuild and
// it copies the previous bundle, then the rebuild replaces dist/ with a new hash.
// The APK now points at an asset that is not in it → app installed, entry HTML
// loads, but every asset 404s in a blank screen. Nothing in the toolchain errors.
//
//   node scripts/verify-apk.mjs             # compares dist/ to the installed-or-built APK
//   node scripts/verify-apk.mjs --staging   # compare against android/app/src/main/assets/public only
//
// Exit 0 = in sync. Exit 1 = stale, with the exact rebuild/sync/install order.
//
// Content, not just size (#86): a same-size stale bundle passed the old
// size-only comparison. Every dist file is now sha256-compared against its
// staging copy / APK entry (deflate entries are inflated) — identical size
// with different bytes is a stale sync and fails.

import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { dirname, join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { apkPathIn } from './apk-path-lib.mjs';

// Anchor everything to this script's repo root. Measured 2026-11-10: run from
// another checkout, the gate reported "no APK in android/app/build/..." for a
// green release, because both the APK path and dist/ were cwd-relative.
const repoRoot = process.env.EMBER_REPO_ROOT || dirname(dirname(fileURLToPath(import.meta.url)));

const staging = process.argv.includes('--staging');
const apk = apkPathIn(repoRoot);
// --staging verifies what `cap sync` copied, so it does not need an APK.
// Without this guard it aborted every staging check on a machine with no build.
if (!existsSync(apk) && !staging) {
  console.error('verify-apk: no APK in android/app/build/outputs/apk/{release,debug} — build one first.');
  process.exit(1);
}

const distDir = join(repoRoot, 'dist');
const indexPath = join(distDir, 'index.html');
if (!existsSync(indexPath)) {
  console.error(`verify-apk: ${indexPath} missing — run \`npm run build\` first.`);
  process.exit(1);
}
const html = readFileSync(indexPath, 'utf8');
const refs = [...html.matchAll(/assets\/(index-[A-Za-z0-9_-]+\.(?:js|css))/g)].map((m) => m[1]);
if (refs.length === 0) {
  console.error(`verify-apk: dist/index.html references no hashed assets (css/js).`);
  process.exit(1);
}

// APK is a zip; read the End of Central Directory record to find the whole
// central directory, then walk every entry. The old form scanned only the last
// 66,000 bytes for central-directory headers; once the APK carries the staged
// art set (measured 2026-12-20: 2,293 entries, central directory 190,744 B) the
// index-*.js/css entries sit outside that window, so a valid APK was reported
// as missing its bundle. EOCD is 22 bytes plus an optional comment (<= 65535).
const CRC_TABLE = Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc32(buf){let c=0xffffffff;for(const b of buf)c=CRC_TABLE[(c^b)&0xff]^(c>>>8);return (c^0xffffffff)>>>0;}
function crcParse(buf) {
  const entries = new Map();
  const duplicates = [];
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50 && i + 22 + buf.readUInt16LE(i + 20) === buf.length) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) { entries.duplicates = duplicates; return entries; }
  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOff = buf.readUInt32LE(eocd + 16);
  const end = Math.min(buf.length, cdOff + cdSize);
  for (let p = cdOff, n = 0; n < count && p + 46 <= end; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const method = buf.readUInt16LE(p + 10);
    const compressedSize = buf.readUInt32LE(p + 20);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    // local header offset
    const localOff = buf.readUInt32LE(p + 42);
    const localNameLen = buf.readUInt16LE(localOff + 26);
    const localExtraLen = buf.readUInt16LE(localOff + 28);
    const size = buf.readUInt32LE(p + 24);
    // #79: duplicate zip entries were silently overwritten in the Map — the
    // APK could carry two versions of an asset and verify green.
    if (entries.has(name)) duplicates.push(name);
    entries.set(name, { method, compressedSize, size, crc: buf.readUInt32LE(p + 16), dataOff: localOff + 30 + localNameLen + localExtraLen });
    p += 46 + nameLen + extraLen + commentLen;
  }
  entries.duplicates = duplicates;
  return entries;
}

const distAssets = new Set(readdirSync(join(distDir, 'assets')));
// Completeness: EVERY dist file (chunks, fonts, art, manifest) must be in the
// staging tree / APK at the same size. Checking only index-*.js/css let a
// staging tree with nothing but the entry bundle pass as "in sync".
const distFiles = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else {
      const rel = relative(distDir, p).replaceAll('\\', '/');
      // Gradle ignoreAssetsPattern strips dotfiles from the APK, so
      // .build-info.json can never be present — requiring it made the gate
      // unpassable on master (fix300 S23 build).
      if (rel !== '.build-info.json') distFiles.push({ rel, size: statSync(p).size, abs: p });
    }
  }
})(distDir);
const problems = [];
const lines = [];
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const distHash = new Map(distFiles.map((d) => [d.rel, sha256(readFileSync(d.abs))]));

if (staging) {
  const root = join(repoRoot, 'android', 'app', 'src', 'main', 'assets', 'public');
  for (const ref of refs) {
    const has = existsSync(join(root, 'assets', ref));
    (has ? lines : problems).push(`staging assets/${ref}: ${has ? 'present' : 'MISSING'}`);
  }
  // Only bundle assets (index-*.js/css) can prove a sync/rebuild race. Fonts
  // and images are referenced from CSS/JS, not index.html, so they would
  // always look "unreferenced" here and swamp the signal.
  for (const ref of distAssets) {
    if (!/^index-[A-Za-z0-9_-]+\.(?:js|css)$/.test(ref)) continue;
    if (refs.includes(ref)) continue;
    problems.push(`staging has stale bundle ${ref} not referenced by dist/index.html`);
  }
  for (const { rel, size } of distFiles) {
    const p = join(root, rel);
    if (!existsSync(p)) problems.push(`staging missing dist file ${rel}`);
    else if (statSync(p).size !== size) problems.push(`staging size mismatch ${rel}: staging ${statSync(p).size}B vs dist ${size}B (stale sync)`);
    else if (sha256(readFileSync(p)) !== distHash.get(rel)) problems.push(`staging content mismatch ${rel}: same size (${size}B), different sha256 (stale sync)`);
  }
  // Stale files cap sync left behind (cordova shims are generated, exempt).
  const distRel = new Set(distFiles.map((d) => d.rel));
  (function walkStaging(dir) {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walkStaging(p);
      else {
        const rel = relative(root, p).replaceAll('\\', '/');
        // .build-info.json is dist provenance (postbuild) that cap sync copies; the dist walk
        // exempts it because Gradle strips dotfiles from the APK - exempt it here too.
        if (!distRel.has(rel) && !/^cordova(_plugins)?\.js$/.test(rel) && rel !== '.build-info.json') {
          problems.push(`staging has stale file not in dist: ${rel}`);
        }
      }
    }
  })(root);
} else if (existsSync(apk)) {
  const buf = readFileSync(apk);
  if (buf.toString('utf8', 0, 2) !== 'PK') {
    console.error(`verify-apk: ${apk} is not a zip/APK.`);
    process.exit(1);
  }
  const entries = crcParse(buf);
  for (const ref of refs) {
    const name = `assets/public/assets/${ref}`;
    const e = entries.get(name);
    if (!e) {
      problems.push(`APK is missing ${name}`);
      continue;
    }
    if (e.method === 0) {
      lines.push(`APK ${name}: stored (${e.compressedSize} B)`);
    } else {
      lines.push(`APK ${name}: deflate (${e.compressedSize} B)`);
    }
  }
  // Any stale index-*.js in the APK that the HTML no longer references is a
  // sign of a cap sync that raced a rebuild; harmless but report it.
  for (const name of entries.keys()) {
    if (!name.startsWith('assets/public/assets/index-')) continue;
    if (refs.includes(name.replace('assets/public/assets/', ''))) continue;
    // #79: stale extras were notes, not failures (staging hard-failed them).
    problems.push(`APK carries stale unreferenced bundle ${name} (cap sync raced a rebuild)`);
  }
  for (const name of entries.duplicates ?? []) problems.push(`APK has duplicate zip entry ${name}`);
  // #74: art ships once via dist/assets; an assets/art-local copy is the old
  // gradle double-bundle.
  const dupArt = [...entries.keys()].filter((n) => n.startsWith('assets/art-local/'));
  if (dupArt.length) problems.push(`APK double-bundles art: ${dupArt.length} assets/art-local entries duplicate dist/assets (e.g. ${dupArt[0]})`);
  for (const { rel, size } of distFiles) {
    // aapt drops asset files whose basename starts with '.' or '_' (e.g.
    // dist/.build-info.json, written by postbuild for journey provenance) —
    // they can never be in the APK, so requiring them made this gate
    // permanently red on every real release build (measured 2026-12-30).
    if (/^[._]/.test(rel.split('/').pop())) {
      lines.push(`note: APK cannot carry dotfile asset ${rel} (aapt ignore pattern)`);
      continue;
    }
    const e = entries.get(`assets/public/${rel}`);
    if (!e) problems.push(`APK missing dist file assets/public/${rel}`);
    else if (e.size !== size) problems.push(`APK size mismatch ${rel}: APK ${e.size}B vs dist ${size}B (stale sync)`);
    else {
      let content = null;
      try {
        const raw = buf.subarray(e.dataOff, e.dataOff + e.compressedSize);
        content = e.method === 0 ? raw : inflateRawSync(raw);
      } catch (err) {
        problems.push(`APK entry ${rel} cannot be inflated (${err.message}) — corrupt or unsupported method ${e.method}`);
      }
      if (content && crc32(content) !== e.crc) {
        problems.push(`APK entry ${rel} CRC mismatch — corrupt entry`);
      }
      if (content && sha256(content) !== distHash.get(rel)) {
        problems.push(`APK content mismatch ${rel}: same size (${size}B), different sha256 (stale sync)`);
      }
    }
  }
  // Explicit art: frames ride dist/assets via the vite glob and are covered
  // by the dist-file sha256 loop above; no separate assets/art-local copy.
} else {
  // Unreachable: an absent APK exits 1 earlier. Keep one clear failure message
  // instead of a green "skipping" line, which is how a missing artifact hides.
  console.error(`verify-apk: no APK at ${apk} to inspect — build one first.`);
  process.exit(1);
}

for (const line of lines) console.log(line);
if (problems.length) {
  for (const p of problems) console.error(`verify-apk: ${p}`);
  console.error('');
  console.error('Order that fixes it:');
  console.error('  npm run build');
  console.error('  npx cap sync android');
  console.error('  # rebuild the APK from the synced app now in android/');
  process.exit(1);
}
console.log(`verify-apk: OK — ${refs.length} entry assets + ${distFiles.length} dist files present in sync (${staging ? 'staging only' : 'APK'}).`);