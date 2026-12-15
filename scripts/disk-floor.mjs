/**
 * Disk-floor gate — fails (or warns) when the repo drive's free space drops
 * below a floor. Born 2026-12-15: C: fell from 51 GB free to 3 MB free in
 * ~6 hours of parallel build/worktree/log accumulation, breaking spawns
 * (UNKNOWN errno) and killing worker slices mid-flight. The floor defaults
 * to 8.59 GB (the historical spawn-failure line); override with
 * EMBER_DISK_FLOOR_GB. --warn-only never exits 1 (for advisory wiring).
 *
 * Run: node scripts/disk-floor.mjs [--warn-only]
 */
import { statfsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_FLOOR_GB = 8.59;

/** Free bytes from a statfs-shaped result ({ bsize, bfree }). Pure for tests. */
export function freeBytesOf(stat) {
  if (!stat || typeof stat.bsize !== 'number' || typeof stat.bfree !== 'number') return null;
  if (!(stat.bsize > 0) || !(stat.bfree >= 0)) return null;
  return stat.bsize * stat.bfree;
}

/** Pure threshold decision. `free` may be null (statfs failed) -> not ok. */
export function evaluateFloor(free, floorGB) {
  const floorBytes = floorGB * 1e9;
  if (free === null || free === undefined) return { ok: false, freeGB: null, floorGB, reason: 'statfs-unavailable' };
  return { ok: free >= floorBytes, freeGB: free / 1e9, floorGB, reason: free >= floorBytes ? 'above-floor' : 'below-floor' };
}

export function parseFloorGB(envValue) {
  if (envValue === undefined || envValue === '') return DEFAULT_FLOOR_GB;
  const n = Number(envValue);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_FLOOR_GB;
}

const isMain = (() => {
  try { return import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href; } catch { return false; }
})();

if (isMain) {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const driveRoot = path.parse(ROOT).root;
  const warnOnly = process.argv.includes('--warn-only');
  const floorGB = parseFloorGB(process.env.EMBER_DISK_FLOOR_GB);
  let free = null;
  try { free = freeBytesOf(statfsSync(driveRoot)); } catch { free = null; }
  const r = evaluateFloor(free, floorGB);
  const freeStr = r.freeGB === null ? 'unknown' : `${r.freeGB.toFixed(2)} GB`;
  if (r.ok) {
    console.log(`disk-floor: OK — ${freeStr} free on ${driveRoot} (floor ${floorGB} GB)`);
  } else {
    console.error(`disk-floor: ${r.reason === 'statfs-unavailable' ? 'could not stat ' + driveRoot : `LOW — only ${freeStr} free on ${driveRoot} (floor ${floorGB} GB)`}`);
    console.error('disk-floor: prune worktrees/logs/build trees or cull caches before heavy work (2026-12-15 disk emergency: 51GB -> 3MB in 6h).');
    process.exit(warnOnly ? 0 : 1);
  }
}
