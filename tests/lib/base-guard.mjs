/**
 * N4 (round-7, 2027-01-01): journeys must never SILENTLY test the wrong dist.
 *
 * The main runner (scripts/run-journeys.mjs) already default-denies a stale BASE
 * (exit 2 without --allow-stale). The hole N4 names: a DIRECT run
 * (`node tests/x.journey.mjs` with BASE unset or pointing at a stale preview on a
 * shared fixed port) had no gate at all — the suite would run against
 * WHATEVER bundle that port is serving and its PASS/FAIL would be attributed to
 * the wrong build. Measured incident: a :5225 preview serving a foreign
 * bundle flipped journey verdicts until the BASE was noticed (round-7 N4).
 *
 * assertBase(BASE) runs in every journey suite right after BASE resolution:
 *   - reads THIS worktree's dist/.build-info.json (the entry asset name);
 *   - fetches BASE and reads the index-*.js it actually serves;
 *   - HARD FAILS (exit 2, with instructions) when the served entry is known and
 *     DIFFERENT from this tree's entry — the exact false-green N4 forbids;
 *   - HARD FAILS when nothing answers at BASE (no silent fall-through to a
 *     stale default);
 *   - STAYS QUIET when the server answers but has no SPA entry (API-only
 *     servers used by the rooms/net suites) — being strict there would
 *     false-positive half the suite roster.
 *
 * Escape hatches (documented, never the default): SKIP_BASE_GUARD=1 skips the
 * check entirely; the runner's --allow-stale covers foreign-bundle testing.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');

function readDistEntry() {
  try {
    const info = JSON.parse(readFileSync(path.join(ROOT, 'dist', '.build-info.json'), 'utf8'));
    return info.entry ?? info.js ?? null;
  } catch {
    return null;
  }
}

/** Hard-fail with operator-facing instructions. */
function refuse(msg) {
  console.error(`BASE-GUARD REFUSED: ${msg}`);
  console.error(
    '  rebuild + restart this tree\'s preview (npm run build && node scripts/preview.mjs),\n' +
      '  or point BASE at a preview that serves THIS dist, or set SKIP_BASE_GUARD=1 on purpose.',
  );
  process.exit(2);
}

/**
 * @param {string} base the resolved BASE url for this suite
 * @returns {Promise<void>} resolves when the run may proceed; exits otherwise.
 */
export async function assertBase(base) {
  if (process.env.SKIP_BASE_GUARD === '1') return;
  const expected = readDistEntry();
  let html;
  try {
    const r = await fetch(base, { signal: AbortSignal.timeout(3000) });
    html = await r.text();
  } catch {
    // Nothing answers: a suite that cannot reach its BASE must not run —
    // a silent timeout here is exactly the stale-default flake N4 exists to kill.
    refuse(`nothing answers at ${base} (no preview serving this tree).`);
    return; // unreachable
  }
  const served = html.match(/index-[A-Za-z0-9_-]+\.js/)?.[0] ?? null;
  if (expected && served && served !== expected) {
    refuse(
      `${base} is serving ${served}, but this tree's dist was built as ${expected} — running this suite there would test the WRONG bundle.`,
    );
    return; // unreachable
  }
  // expected==null (no dist yet) or served==null (API server / foreign html):
  // the server answered, so the suite may proceed; the runner gate still covers
  // the SPA case end-to-end.
}
