#!/usr/bin/env node
/**
 * verify-live.mjs — assert the DEPLOYED bundle carries the expected wiring.
 *
 * Codifies the manual chunk-checks the team kept doing by hand: fetch the
 * live index.html, resolve its JS entry chunk, locate the GamesHub lazy
 * chunk from the bundle text, and assert:
 *   1. rooms URL present (VITE_ROOMS_URL baked: --expect-rooms substring)
 *   2. VAPID public key present in the GamesHub chunk (--expect-vapid)
 * Journey shards build WITHOUT env and hash differently — always compare
 * against the DEPLOY job build (env-baked), never shard hashes.
 *
 * Usage:
 *   node scripts/verify-live.mjs [--url URL] [--expect-rooms SUBSTR]
 *        [--expect-vapid KEY] [--timeout-ms N]
 * Defaults: url=https://galtoast.github.io/ember/,
 * expect-rooms='.ts.net', expect-vapid=canonical BJ9e… key (override when
 * the keypair rotates — the private half lives only in the store host env).
 * Exit 0 = all present; 1 = any missing/unreachable.
 */
const argv = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};

export const CANONICAL_VAPID =
  'BJ9eFsHVPLbwAEijB3Ce_HyXFdvDu66SXMDqwRtV8CXZNMnCbaZfnLq838x55lB-l-67BIs-zi6Wroe1RhMMZvE';

/**
 * Core check (importable for tests). Returns { failed, lines } — never throws
 * on network failure (reported as failed checks instead).
 */
export async function verifyLive({
  base: rawBase,
  expectRooms = '.ts.net',
  expectVapid = CANONICAL_VAPID,
  timeoutMs = 15000,
  log = (l) => console.log(l),
} = {}) {
  const base = rawBase.replace(/\/$/, '');
  let failed = 0;
  const check = (name, cond, detail = '') => {
    log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
    if (!cond) failed++;
  };
  const get = async (url) => {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const r = await fetch(url, { signal: ac.signal });
      return { status: r.status, text: await r.text() };
    } finally { clearTimeout(t); }
  };

  const idx = await get(`${base}/`).catch(() => null);
  check('live index reachable', !!idx && idx.status === 200, idx ? `HTTP ${idx.status}` : 'fetch failed');
  if (!idx || idx.status !== 200) return { failed, lines: failed };

  const entry = idx.text.match(/index-[A-Za-z0-9_-]+\.js/)?.[0];
  check('entry chunk named in index.html', !!entry, entry || 'no index-*.js');
  if (!entry) return { failed, lines: failed };

  const bundle = await get(`${base}/assets/${entry}`).catch(() => null);
  check('entry chunk fetchable', !!bundle && bundle.status === 200, bundle ? `HTTP ${bundle.status}` : 'fetch failed');
  if (!bundle || bundle.status !== 200) return { failed, lines: failed };

  check(`rooms URL baked (contains ${expectRooms})`, bundle.text.includes(expectRooms));

  const gh = bundle.text.match(/GamesHub-[A-Za-z0-9_-]+\.js/)?.[0];
  check('GamesHub lazy chunk named in bundle', !!gh, gh || 'not found');
  if (gh) {
    const chunk = await get(`${base}/assets/${gh}`).catch(() => null);
    check('GamesHub chunk fetchable', !!chunk && chunk.status === 200, chunk ? `HTTP ${chunk.status}` : 'fetch failed');
    if (chunk) {
      check(`VAPID public key baked (${expectVapid.slice(0, 8)}…)`, chunk.text.includes(expectVapid));
    } else failed++;
  } else failed++;

  return { failed, lines: failed };
}

const isMain = process.argv[1] && import.meta.url === new URL('file:///' + process.argv[1].replace(/\\/g, '/')).href;
if (isMain) {
  const { failed } = await verifyLive({
    base: arg('url', 'https://galtoast.github.io/ember/'),
    expectRooms: arg('expect-rooms', '.ts.net'),
    expectVapid: arg('expect-vapid', CANONICAL_VAPID),
    timeoutMs: parseInt(arg('timeout-ms', '15000'), 10) || 15000,
  });
  console.log(failed === 0 ? '\nVERIFY-LIVE PASS' : `\nVERIFY-LIVE FAIL (${failed})`);
  process.exitCode = failed ? 1 : 0; // natural drain (immediate exit trips libuv on Windows)
}
