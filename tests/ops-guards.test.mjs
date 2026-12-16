/**
 * ops-guards unit: verify-live fixture pass/fail + watchdog log rotation.
 * verify-live core is imported in-process (spawned CLI crashed under
 * execFile on this host — in-process is deterministic and hermetic).
 */
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const run = promisify(execFile);
const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const WATCHDOG = join(ROOT, 'scripts/store-watchdog.mjs');
const { verifyLive } = await import(new URL('../scripts/verify-live.mjs', import.meta.url));
let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok ${name}`);
  else { failed++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

async function fixture(withVapid) {
  const srv = createServer((req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<script src="/assets/index-TEST1234.js"></script>');
    } else if (req.url === '/assets/index-TEST1234.js') {
      res.writeHead(200); res.end('rooms at https://host.ts.net GamesHub-ABCD1234.js');
    } else if (req.url === '/assets/GamesHub-ABCD1234.js') {
      res.writeHead(200);
      res.end(withVapid
        ? 'key BJ9eFsHVPLbwAEijB3Ce_HyXFdvDu66SXMDqwRtV8CXZNMnCbaZfnLq838x55lB-l-67BIs-zi6Wroe1RhMMZvE'
        : 'no key here');
    } else { res.writeHead(404); res.end('{}'); }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { srv, base: `http://127.0.0.1:${srv.address().port}` };
}

{
  const { srv, base } = await fixture(true);
  const lines = [];
  const r = await verifyLive({ base, log: (l) => lines.push(l) });
  ok('verify-live passes on baked fixture', r.failed === 0, lines.join(' | '));
  await new Promise((res) => srv.close(res));
}
{
  const { srv, base } = await fixture(false);
  const lines = [];
  const r = await verifyLive({ base, timeoutMs: 3000, log: (l) => lines.push(l) });
  ok('verify-live fails when VAPID absent', r.failed >= 1 && lines.some((l) => l.startsWith('FAIL')), lines.join(' | '));
  await new Promise((res) => srv.close(res));
}
{
  const dir = mkdtempSync(join(tmpdir(), 'watchdog-rot-'));
  const logFile = join(dir, 'watchdog.log');
  writeFileSync(logFile, 'x'.repeat(1024 * 1024 + 10));
  const env = { ...process.env, STORE_WATCHDOG_LOG: logFile };
  try { await run(process.execPath, [WATCHDOG, '--port', '59991', '--check-only', '--timeout-ms', '800'], { env }); } catch { /* down exit expected */ }
  ok('oversized log rotated to .1', existsSync(logFile + '.1'));
  ok('rotated archive retains bulk', statSync(logFile + '.1').size >= 1024 * 1024);
  ok('fresh log is small', statSync(logFile).size < 1024 * 1024);
}

console.log(failed === 0 ? '\nOPS-GUARDS ALL PASS' : `\n${failed} OPS-GUARD CHECK(S) FAILED`);
process.exit(failed ? 1 : 0);
