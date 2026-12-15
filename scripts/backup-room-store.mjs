#!/usr/bin/env node
/**
 * backup-room-store.mjs — timestamped snapshots of the room store.
 *
 * The store is one JSON file per room (server/rooms.mjs, atomic writes), so a
 * backup is a directory copy + a manifest with sizes and sha256 per file.
 * Snapshots land in <dest>/<YYYYMMDD-HHmmss>/; older snapshots prune to the
 * newest --keep (only dirs matching the timestamp shape are ever deleted).
 *
 * Usage:
 *   node scripts/backup-room-store.mjs [--store DIR] [--dest DIR] [--keep N] [--dry-run]
 *   ROOM_STORE / ROOM_BACKUP_DIR env override the defaults (store defaults to
 *   <cwd>/.rooms, mirroring server/rooms.mjs; dest defaults to a sibling
 *   <store>-backups directory).
 *
 * Scheduling (Windows, the funnel home-host): 
 *   schtasks /Create /SC DAILY /TN EmberRoomBackup /TR "node C:\path\to\scripts\backup-room-store.mjs"
 * Restore: stop the store, copy a snapshot's *.json back into the store dir,
 * restart (start-room-store.cmd). Room codes/tokens ride inside the JSON, so a
 * restored snapshot resumes live games exactly — treat backups as sensitive.
 */
import { readdir, mkdir, copyFile, stat, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { createHash } from 'node:crypto';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const dryRun = args.includes('--dry-run');
const keep = Math.max(1, parseInt(opt('--keep', '14'), 10) || 14);
const store = opt('--store', process.env.ROOM_STORE || join(process.cwd(), '.rooms'));
const dest = opt('--dest', process.env.ROOM_BACKUP_DIR || join(dirname(store), `${basename(store)}-backups`));

const SNAP_RE = /^\d{8}-\d{6}$/;
const stamp = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

async function main() {
  if (!existsSync(store)) {
    console.error(`backup-room-store: store not found: ${store}`);
    process.exit(1);
  }
  const files = (await readdir(store)).filter((f) => f.endsWith('.json')).sort();
  const snapName = stamp(new Date());
  const snapDir = join(dest, snapName);
  const manifest = { at: new Date().toISOString(), store, files: [] };

  if (!dryRun) await mkdir(snapDir, { recursive: true });
  for (const f of files) {
    const src = join(store, f);
    const buf = await import('node:fs/promises').then((m) => m.readFile(src));
    manifest.files.push({ name: f, bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex') });
    if (!dryRun) await copyFile(src, join(snapDir, f));
  }
  if (!dryRun) await writeFile(join(snapDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`backup-room-store: ${dryRun ? '[dry-run] ' : ''}${files.length} room(s) -> ${snapDir}`);

  // Prune: newest --keep snapshots survive; only timestamp-shaped dirs count.
  const snaps = (await readdir(dest).catch(() => [])).filter((d) => SNAP_RE.test(d)).sort().reverse();
  const stale = snaps.slice(keep);
  for (const s of stale) {
    console.log(`backup-room-store: prune ${s}`);
    if (!dryRun) await rm(join(dest, s), { recursive: true, force: true });
  }
  console.log(`backup-room-store: done (keep=${keep}, snapshots=${snaps.length}, pruned=${stale.length})`);
}

main().catch((e) => { console.error('backup-room-store: FAILED', e.message); process.exit(1); });
