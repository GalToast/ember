/**
 * store-watchdog unit: healthy probe exit 0, down exit 1 (--check-only).
 * Hermetic: spins a tiny HTTP server on an ephemeral port as the fake store.
 * (Restart path is drill-proven live, not spawned here — see script header.)
 */
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { promisify } from 'node:util';

const run = promisify(execFile);
const SCRIPT = new URL('../scripts/store-watchdog.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok ${name}`);
  else { failed++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

const srv = createServer((req, res) => { res.writeHead(404); res.end('{}'); });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;

let code = 0;
try { await run(process.execPath, [SCRIPT, '--port', String(port), '--check-only']); }
catch (e) { code = e.code; }
ok('healthy store probe exits 0', code === 0, `code=${code}`);

await new Promise((r) => srv.close(r));
code = 0;
try { await run(process.execPath, [SCRIPT, '--port', String(port), '--check-only', '--timeout-ms', '800']); }
catch (e) { code = e.code; }
ok('down store --check-only exits 1', code === 1, `code=${code}`);

console.log(failed === 0 ? '\nSTORE-WATCHDOG ALL PASS' : `\n${failed} STORE-WATCHDOG CHECK(S) FAILED`);
process.exit(failed ? 1 : 0);
