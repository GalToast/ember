#!/usr/bin/env node
/**
 * store-watchdog.mjs — keep the funnel room store alive (support #29, G4).
 *
 * Probes http://127.0.0.1:8891/room/PROBE?seat=a — ANY HTTP response
 * (401/404 included) means the store is up; connection refused/timeout
 * means down. On down: launches the start command detached, waits, re-probes.
 * Designed for the EmberRoomStoreWatchdog scheduled task (every 5 min) but
 * safe to run by hand.
 *
 * Usage:
 *   node scripts/store-watchdog.mjs [--port 8891] [--start-cmd PATH]
 *        [--timeout-ms 3000] [--restart-wait-ms 5000] [--check-only]
 * Exit 0: healthy (or successfully restarted). Exit 1: still down.
 */
import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};
const port = parseInt(arg('port', '8891'), 10) || 8891;
const startCmd = arg('start-cmd', 'C:/Users/HP/ember-rooms-data/start-room-store.cmd');
const timeoutMs = parseInt(arg('timeout-ms', '3000'), 10) || 3000;
const restartWaitMs = parseInt(arg('restart-wait-ms', '5000'), 10) || 5000;
const checkOnly = argv.includes('--check-only');
const LOG = process.env.STORE_WATCHDOG_LOG || 'C:/tmp/store-watchdog.log';

const ts = () => new Date().toISOString();
function log(msg) {
  const line = `${ts()} ${msg}`;
  console.log(line);
  try { appendFileSync(LOG, line + '\n'); } catch { /* log is best-effort */ }
}

/** Any HTTP response = alive. Rejects only on connect/timeout errors. */
function probe() {
  return new Promise((resolve) => {
    const req = fetch(`http://127.0.0.1:${port}/room/PROBE?seat=a`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    req.then(async (r) => { await r.text().catch(() => ''); resolve(r.status); })
      .catch(() => resolve(null));
  });
}

async function main() {
  const before = await probe();
  if (before !== null) {
    log(`ok store :${port} alive (HTTP ${before})`);
    return;
  }
  log(`DOWN store :${port} unreachable`);
  if (checkOnly) { console.error('store-watchdog: down (--check-only)'); process.exit(1); }

  const child = spawn('cmd', ['/c', startCmd], { detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
  log(`restart launched via ${startCmd} (pid ${child.pid}); waiting ${restartWaitMs}ms`);
  await new Promise((r) => setTimeout(r, restartWaitMs));
  const after = await probe();
  if (after !== null) {
    log(`RECOVERED store :${port} alive after restart (HTTP ${after})`);
    return;
  }
  log(`STILL DOWN store :${port} after restart attempt`);
  process.exit(1);
}

main().catch((e) => { log(`watchdog error: ${e.message}`); process.exit(1); });
