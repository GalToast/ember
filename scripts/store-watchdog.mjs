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
import { appendFileSync, statSync, renameSync } from 'node:fs';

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
const funnelUrl = arg('funnel-url', 'https://laptop-2qk2tqap.tail044567.ts.net');
const LOG = process.env.STORE_WATCHDOG_LOG || 'C:/tmp/store-watchdog.log';

const ts = () => new Date().toISOString();
const LOG_ROTATE_BYTES = 1024 * 1024;
function log(msg) {
  const line = `${ts()} ${msg}`;
  console.log(line);
  try {
    // Rotate at ~1MB: keep one previous generation (LOG.1), never grow unbounded.
    try { if (statSync(LOG).size > LOG_ROTATE_BYTES) renameSync(LOG, LOG + '.1'); } catch { /* no log yet */ }
    appendFileSync(LOG, line + '\n');
  } catch { /* log is best-effort */ }
}

/** Any HTTP response = alive. Rejects only on connect/timeout errors. */
function probeUrl(url) {
  return fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
    .then(async (r) => { await r.text().catch(() => ''); return r.status; })
    .catch(() => null);
}
function probe() {
  return probeUrl(`http://127.0.0.1:${port}/room/PROBE?seat=a`);
}

/** Funnel-edge probe: loopback-up + edge-down = Tailscale/funnel failure a
 *  local restart cannot fix — warn loudly, exit stays 0 (store is healthy). */
async function probeEdge() {
  if (!funnelUrl) return;
  const st = await probeUrl(`${funnelUrl.replace(/\/$/, '')}/room/PROBE?seat=a`);
  log(st === null
    ? `EDGE-DOWN funnel ${funnelUrl} unreachable (store loopback OK — funnel/tailscale path)`
    : `edge ok funnel HTTP ${st}`);
}

async function main() {
  const before = await probe();
  if (before !== null) {
    log(`ok store :${port} alive (HTTP ${before})`);
    await probeEdge();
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
    await probeEdge();
    return;
  }
  log(`STILL DOWN store :${port} after restart attempt`);
  process.exit(1);
}

main().catch((e) => { log(`watchdog error: ${e.message}`); process.exit(1); });
