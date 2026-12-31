/**
 * scripts/disk-guard.mjs
 *
 * Fail fast when the repo drive has less than 8 GiB free, so builds and
 * heavy work never start on a drive that is about to die (spawn
 * UNKNOWN errno, workers killed mid-flight).
 *
 *   node scripts/disk-guard.mjs              exit 0 if OK, exit 1 if < 8 GiB free or unreadable
 *   SKIP_DISK_GUARD=1 node scripts/disk-guard.mjs   always exit 0
 *
 * Free bytes come from fs.statfsSync; on statfs failure it falls back to
 * PowerShell `(Get-PSDrive <letter>).Free`. Wired as `prebuild`.
 */
import { statfsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const FLOOR_GB = Number(process.env.DISK_FLOOR_GB || 8);
// An unvalidated floor is a silent off-switch: DISK_FLOOR_GB=-5 made every
// free-space value pass, and =abc made FLOOR_BYTES NaN so every comparison
// failed and builds blocked for no stated reason. Refuse both, loudly.
if (!Number.isFinite(FLOOR_GB) || FLOOR_GB <= 0 || FLOOR_GB > 1024) {
  console.error(`disk-guard: DISK_FLOOR_GB=${JSON.stringify(process.env.DISK_FLOOR_GB)} is not a floor in (0, 1024] GiB — refusing to guess.`);
  process.exit(1);
}
const FLOOR_BYTES = FLOOR_GB * 1024 * 1024 * 1024;

export function freeBytesStatfs(root) {
  try {
    const s = statfsSync(root);
    if (typeof s.bsize === 'number' && typeof s.bfree === 'number' && s.bsize > 0 && s.bfree >= 0) {
      return s.bsize * s.bfree;
    }
  } catch { /* fall through to fallback */ }
  return null;
}

export function freeBytesPsDrive(letter) {
  const res = spawnSync('powershell.exe', [
    '-NoProfile', '-Command',
    `(Get-PSDrive ${letter} -ErrorAction SilentlyContinue).Free`
  ], { encoding: 'utf8' });
  if (res.status !== 0) return null;
  const n = Number((res.stdout || '').trim());
  return Number.isFinite(n) ? n : null;
}

export function evaluate(free) {
  return {
    ok: free !== null && free >= FLOOR_BYTES,
    freeGB: free === null ? null : free / (1024 * 1024 * 1024),
    floorGB: FLOOR_GB,
  };
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  if (process.env.SKIP_DISK_GUARD === '1') {
    console.log('disk-guard: SKIP_DISK_GUARD=1 — floor check skipped');
    process.exit(0);
  }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const rootPath = path.parse(root).root; // 'C:\\' on Windows
  const letter = rootPath.match(/^[A-Za-z]:/)?.[0]?.slice(0, 1).toUpperCase();
  let free = freeBytesStatfs(rootPath);
  let source = 'statfs';
  if (free === null && letter) {
    free = freeBytesPsDrive(letter);
    source = 'powershell Get-PSDrive';
  }
  const r = evaluate(free);
  const freeStr = r.freeGB === null ? 'unreadable' : `${r.freeGB.toFixed(2)} GiB`;
  if (r.ok) {
    console.log(`disk-guard: OK — ${freeStr} free on ${rootPath || root} (floor ${FLOOR_GB} GiB, via ${source})`);
    process.exit(0);
  }
  if (process.env.CI || process.platform !== 'win32') {
    // The floor protects Fred's PC C: drive. CI runners and this Linux VM
    // routinely sit below 8 GiB free; hard-gating there bricks every build
    // (measured: VM / at 7.37 GiB). Warn off-Windows, gate on the PC.
    console.log(`disk-guard: WARN (non-blocking off the PC) — only ${freeStr} free (floor ${FLOOR_GB} GiB)`);
    process.exit(0);
  }
  console.error(`disk-guard: LOW — only ${freeStr} free on ${rootPath || root} (floor ${FLOOR_GB} GiB, via ${source}); free space before building.`);
  process.exit(1);
}
