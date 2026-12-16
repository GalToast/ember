/**
 * restore-drill integration (opt-in): runs scripts/restore-drill.mjs against
 * the LIVE room store. Skipped by default (creates a TTL'd drill room +
 * snapshot on the home-host store); enable with EMBER_DRILL_LIVE=1.
 * Manual proof already recorded: RESTORE-DRILL PASS 2026-12-16 (room MFH7,
 * token readback HTTP 200 from restored snapshot on :8894).
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';

const run = promisify(execFile);
const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

if (!process.env.EMBER_DRILL_LIVE) {
  console.log('ok drill-manual-skip (set EMBER_DRILL_LIVE=1 to run against live store)');
  process.exit(0);
}
try {
  const r = await run(process.execPath, [join(ROOT, 'scripts/restore-drill.mjs')], { timeout: 120000 });
  console.log(r.stdout);
  console.log(r.stdout.includes('RESTORE-DRILL PASS') ? 'ok drill-live-pass' : 'FAIL drill-live-pass');
  process.exit(r.stdout.includes('RESTORE-DRILL PASS') ? 0 : 1);
} catch (e) {
  console.log(`FAIL drill-live — ${String(e.stdout || '').split('\n').slice(-3).join(' | ')}`);
  process.exit(1);
}
