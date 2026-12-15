/**
 * room-store-backup unit: snapshot parity, manifest hashes, prune keeps newest,
 * dry-run writes nothing, missing store fails loud. Spawns the real script.
 */
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const SCRIPT = new URL('../scripts/backup-room-store.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok ${name}`);
  else { failed++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

const root = mkdtempSync(join(tmpdir(), 'room-backup-'));
const store = join(root, 'store');
const dest = join(root, 'backups');
mkdirSync(store, { recursive: true });
writeFileSync(join(store, 'ABCD.json'), JSON.stringify({ code: 'ABCD', game: 'signal' }));
writeFileSync(join(store, 'EFGH.json'), JSON.stringify({ code: 'EFGH', game: 'trade' }));
writeFileSync(join(store, 'notes.txt'), 'not a room — must not be copied');

const r1 = await run(process.execPath, [SCRIPT, '--store', store, '--dest', dest]);
const snaps = readdirSync(dest).filter((d) => /^\d{8}-\d{6}$/.test(d));
ok('one snapshot created', snaps.length === 1, snaps.join(','));
const snap = join(dest, snaps[0]);
ok('snapshot has both rooms', existsSync(join(snap, 'ABCD.json')) && existsSync(join(snap, 'EFGH.json')));
ok('non-json ignored', !existsSync(join(snap, 'notes.txt')));
const manifest = JSON.parse(readFileSync(join(snap, 'manifest.json'), 'utf8'));
ok('manifest lists 2 files', manifest.files.length === 2);
ok('manifest bytes match source', manifest.files.every((f) =>
  f.bytes === readFileSync(join(store, f.name)).length));
ok('snapshot content identical', readFileSync(join(snap, 'ABCD.json'), 'utf8') === readFileSync(join(store, 'ABCD.json'), 'utf8'));

// Prune: seed two old timestamp dirs, keep=2 -> oldest two of four go.
mkdirSync(join(dest, '20200101-000000'), { recursive: true });
mkdirSync(join(dest, '20200102-000000'), { recursive: true });
mkdirSync(join(dest, 'keepme'), { recursive: true }); // non-timestamp: never pruned
await run(process.execPath, [SCRIPT, '--store', store, '--dest', dest, '--keep', '2']);
const after = readdirSync(dest);
ok('prune keeps newest 2 snapshots', after.filter((d) => /^\d{8}-\d{6}$/.test(d)).length === 2, after.join(','));
ok('non-timestamp dir untouched', existsSync(join(dest, 'keepme')));
ok('oldest pruned', !existsSync(join(dest, '20200101-000000')));

// Dry-run: no new snapshot dir.
const before = readdirSync(dest).length;
await run(process.execPath, [SCRIPT, '--store', store, '--dest', dest, '--dry-run']);
ok('dry-run writes nothing', readdirSync(dest).length === before);

// Missing store: loud failure, non-zero exit.
let code = 0;
try { await run(process.execPath, [SCRIPT, '--store', join(root, 'nope'), '--dest', dest]); }
catch (e) { code = e.code; }
ok('missing store exits non-zero', code === 1, `code=${code}`);

console.log(failed === 0 ? '\nROOM-STORE-BACKUP ALL PASS' : `\n${failed} ROOM-STORE-BACKUP CHECK(S) FAILED`);
process.exit(failed ? 1 : 0);
