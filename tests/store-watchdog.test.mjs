/**
 * store-watchdog unit: healthy probe exit 0, down exit 1 (--check-only),
 * dead funnel edge warns (EDGE-DOWN) without failing a healthy loopback.
 * Hermetic: tiny HTTP servers on ephemeral ports as fake store/edge.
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

async function fakeStore() {
  const srv = createServer((req, res) => { res.writeHead(404); res.end('{}'); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return srv;
}
async function probe(args) {
  try {
    const r = await run(process.execPath, [SCRIPT, ...args]);
    return { code: 0, out: r.stdout + r.stderr };
  } catch (e) {
    return { code: e.code, out: String(e.stdout || '') + String(e.stderr || '') };
  }
}

// Healthy loopback store.
const srv = await fakeStore();
const port = srv.address().port;
let r = await probe(['--port', String(port), '--check-only']);
ok('healthy store probe exits 0', r.code === 0, `code=${r.code}`);

// Funnel-edge probe: dead edge URL logs EDGE-DOWN; healthy loopback still exits 0.
r = await probe(['--port', String(port), '--check-only', '--timeout-ms', '800', '--funnel-url', 'http://127.0.0.1:59991']);
ok('edge-down warns without failing healthy store', r.code === 0 && r.out.includes('EDGE-DOWN'), r.out.slice(-160));
await new Promise((res) => srv.close(res));

// Down store.
const srv2 = await fakeStore();
const port2 = srv2.address().port;
await new Promise((res) => srv2.close(res));
r = await probe(['--port', String(port2), '--check-only', '--timeout-ms', '800']);
ok('down store --check-only exits 1', r.code === 1, `code=${r.code}`);

console.log(failed === 0 ? '\nSTORE-WATCHDOG ALL PASS' : `\n${failed} STORE-WATCHDOG CHECK(S) FAILED`);
process.exit(failed ? 1 : 0);
