#!/usr/bin/env node
/**
 * Point every plugged-in phone at this box's room games.
 *
 * The manual version of this cost two separate debugging rounds: `localhost` resolves to ::1 on Android while adb
 * reverse binds IPv4 only (so Chrome shows ERR_CONNECTION_REFUSED while curl on the same phone says 200), and a
 * wireless adb transport silently drops its reverses when it reconnects (the list looks right, the probe returns 000).
 * Both failures look like "the app is broken" and neither is.
 *
 * So the checks are the point: after wiring, this asks the PHONE to fetch, and reports per-device pass/fail.
 *
 *   node scripts/phone-pair.mjs                       # wire + verify every attached device
 *   node scripts/phone-pair.mjs --open                # ... and open the games hub on each
 *   node scripts/phone-pair.mjs --open --room=ABCD    # ... and open a room directly (joins if it has a free seat)
 *   node scripts/phone-pair.mjs --port=4173 --store=8891
 *
 * Exit code is non-zero if ANY attached device fails to reach the app, so it can be a gate rather than a habit.
 */
import { execFileSync } from 'node:child_process';
import { PREVIEW_PORT, STORE_PORT } from './ports.mjs';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const opt = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

const ADB = process.env.ADB ?? 'adb';
const PORT = opt('port', String(PREVIEW_PORT));
const STORE = opt('store', String(STORE_PORT));
const ROOM = opt('room', '');
const OPEN = flag('open');

/** Every attached device, by serial. `-l` so the model is worth printing. */
function devices() {
  const out = execFileSync(ADB, ['devices', '-l'], { encoding: 'utf8' });
  return out
    .split('\n')
    .slice(1)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('*'))
    .map((line) => {
      const [serial, state, ...rest] = line.split(/\s+/);
      const model = rest.join(' ').match(/model:(\S+)/)?.[1] ?? 'unknown';
      return { serial, state, model };
    })
    .filter((d) => d.state === 'device');
}

/** Run something ON the phone. */
function onDevice(serial, command) {
  try {
    const out = execFileSync(ADB, ['-s', serial, 'shell', command], { encoding: 'utf8', timeout: 25_000 });
    return { ok: true, out: out.trim() };
  } catch (e) {
    // a failing curl is the NORMAL case for a dead tunnel, so report the exit code, not a command line
    return { ok: false, exit: e.status ?? null };
  }
}

/**
 * Wire one device.
 *
 * remove-all first on purpose: a reconnect can leave a dead mapping in the list, and `reverse tcp:X tcp:X` on top of a
 * dead one is a no-op that looks like success.
 */
function wire(device) {
  const { serial, model } = device;
  const result = { serial, model, ok: false, detail: '' };
  try {
    execFileSync(ADB, ['-s', serial, 'reverse', '--remove-all'], { encoding: 'utf8' });
    for (const port of [PORT, STORE]) {
      execFileSync(ADB, ['-s', serial, 'reverse', `tcp:${port}`, `tcp:${port}`], { encoding: 'utf8' });
    }
  } catch (e) {
    result.detail = `reverse failed: ${String(e.message ?? e).split('\n')[0]}`;
    return result;
  }

  // ask the PHONE to fetch — this is the only check that catches an IPv6-only listener or a dead tunnel
  for (let attempt = 0; attempt < 2; attempt++) {
    const probe = onDevice(serial, `curl -s -o /dev/null -w '%{http_code}' --max-time 6 http://127.0.0.1:${PORT}/`);
    if (probe.ok && probe.out === '200') {
      result.ok = true;
      result.detail = 'app 200';
      return result;
    }
    result.detail = probe.ok
      ? `phone fetched ${probe.out || 'nothing'} (tunnel up, app not answering?)`
      : `curl exit ${probe.exit} — the tunnel is not reaching the app`;
    try {
      execFileSync(ADB, ['-s', serial, 'reverse', `tcp:${PORT}`, `tcp:${PORT}`], { encoding: 'utf8' });
    } catch {
      /* the retry is best-effort; the report carries the truth */
    }
  }
  return result;
}

/** 127.0.0.1, never localhost: see the header. */
function url() {
  const query = ROOM ? `?nodemo&staticDev=1&room=${ROOM.toUpperCase()}` : '?nodemo&staticDev=1';
  return `http://127.0.0.1:${PORT}/${query}`;
}

const attached = devices();
if (!attached.length) {
  console.error('  no devices attached (adb devices -l is empty)');
  process.exit(2);
}

console.log(`  wiring ${attached.length} device(s) to ${url()}`);
const results = attached.map((device) => {
  const wired = wire(device);
  if (wired.ok && OPEN) {
    try {
      execFileSync(
        ADB,
        ['-s', device.serial, 'shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', url(), 'com.android.chrome'],
        { encoding: 'utf8' },
      );
      wired.detail += ' · opened';
    } catch (e) {
      wired.detail += ` · open failed: ${String(e.message ?? e).split('\n')[0]}`;
    }
  }
  console.log(`  ${wired.ok ? 'ok  ' : 'FAIL'} ${device.model.padEnd(12)} ${device.serial.slice(0, 12)}  ${wired.detail}`);
  return wired;
});

const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.log(`\n  ${failed.length} of ${results.length} devices could not reach the app`);
  process.exit(1);
}
console.log(`\n  all ${results.length} devices reach the app — open ${url()} on each`);
