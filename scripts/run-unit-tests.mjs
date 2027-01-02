#!/usr/bin/env node
/**
 * Unit-test runner (top-25 #11): the list-driven replacement for the 2,672-char
 * `&&` chain that used to live in package.json's `test` script.
 *
 * Why: adding a suite to the chain was a JSON string edit — which is exactly
 * how six suites sat orphaned (never executed by anything) until Dec-14.
 * Here the suite list is DATA: one entry per line, discovered against tests/
 * so a test file that exists but is unlisted FAILS the run (orphan guard)
 * instead of silently never running again.
 *
 * Semantics preserved from the chain: sequential, fail-fast (first non-zero
 * exit stops the run with that exit code), same node flags/env per suite.
 * Additions over the chain: per-suite timing, wall-clock total, and the final
 * line names every suite that ran.
 *
 *   node scripts/run-unit-tests.mjs            run UNIT_TESTS in order
 *   node scripts/run-unit-tests.mjs --list     print the list (no execution)
 *   node scripts/run-unit-tests.mjs --check    orphan guard only (exit 1 if unlisted tests exist)
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STRIP = ['--experimental-strip-types', '--no-warnings'];

/** Each entry: argv after `node`. Order matches the old && chain exactly. */
export const UNIT_TESTS = [
  ['scripts/near-dupe-audit.mjs'],
  ['scripts/lint-decks.mjs'],
  [...STRIP, 'tests/audio-catches.test.mjs'],
  [...STRIP, 'tests/lib-catches.test.mjs'],
  [...STRIP, 'tests/tower-pull.test.mjs'],
  [...STRIP, 'tests/gravity-tower.test.mjs'],
  [...STRIP, 'tests/privacy-import.test.mjs'],
  [...STRIP, 'tests/privacy-ops.test.mjs'],
  [...STRIP, 'tests/sanitize-allowlist.test.mjs'],
  [...STRIP, 'tests/tower-async-core.test.mjs'],
  ['tests/session-counters.test.mjs'],
  ['tests/icon-button-names.test.mjs'],
  [...STRIP, 'tests/overflow-ui-a11y.test.mjs'],
  [...STRIP, 'tests/net/rooms-ttl-sweep.test.mjs'],
  // room.ts (room model: code/seat/redaction) is pure - no store needed, unlike the rest of tests/net.
  [...STRIP, 'tests/net/room.test.mjs'],
  ['tests/gen-art-prompts.test.mjs'],
  [...STRIP, 'tests/audio-behavior.test.mjs'],
  ['tests/haptics.test.mjs'],
  ['tests/heat.test.mjs'],
  ['tests/audio-diagnostics.test.mjs'],
  ['tests/b4-component-catches.test.mjs'],
  ['tests/ports-discipline.test.mjs'],
  [...STRIP, 'tests/heat-matrix.test.mjs'],
  [...STRIP, 'tests/pacing-allcards.test.mjs'],
  [...STRIP, 'tests/game.test.mjs'],
  [...STRIP, 'tests/b4-lib-catches.test.mjs'],
  [...STRIP, 'tests/seeds-lib.test.mjs'], // task 478 coverage-floor item: seeds+themes blocks
  [...STRIP, 'tests/shoot.test.mjs'],
  [...STRIP, 'tests/wakelock.test.mjs'],
  [...STRIP, 'tests/closer.test.mjs'],
  [...STRIP, 'tests/wheel.test.mjs'],
  ['tests/command-reducer.test.mjs'],
  ['tests/d2-award.test.mjs'],
  [...STRIP, 'tests/fix200-lane-a.test.mjs'],
  ['tests/machine-reducer-parity.test.mjs'],
  ['tests/reducer-safeword.test.mjs'],
  ['tests/engine-persistence-100.test.mjs'],
  ['tests/overflow-engine.test.mjs'],
  [...STRIP, 'tests/safeword-fuzz.test.mjs'],
  ['tests/release-reducer.test.mjs'],
  ['tests/resume-reducer.test.mjs'],
  ['tests/reducer-screen.test.mjs'],
  ['tests/cascade-boost.test.mjs'],
  ['tests/probe-keep-playing.test.mjs'],
  ['tests/plan-writes-completeness.test.mjs'],
  ['tests/ptp-current-focused.test.mjs'],
  ['tests/reducer-ptp.test.mjs'],
  ['tests/check-suite-budgets.test.mjs'],
  ['tests/apk-path.test.mjs'],
  ['tests/journey-runner-filter.test.mjs'],
  ['tests/journey-orphan-guard.test.mjs'],
  ['tests/sw-cache.test.mjs'],
  ['tests/heat-ceiling.test.mjs'],
  ['tests/lint-art.test.mjs'],
  ['tests/lint-recipes.test.mjs'],
  ['tests/lint-decks-anatomy.test.mjs'],
  ['tests/lint-decks-banned.test.mjs'],
  ['tests/strip-quoted-speech.test.mjs'],
  ['tests/lint-decks-text-cap.test.mjs'],
  ['tests/lint-decks-quote-sense.test.mjs'],
  ['tests/deck-text-quality.test.mjs'],
  ['tests/deck-tags.test.mjs'],
  ['tests/content-audit-100b.test.mjs'],
  ['tests/content-gates-200.test.mjs'],
  ['tests/overflow-content.test.mjs'],
  [...STRIP, 'tests/fix300-lane-b.test.mjs'],
  ['tests/disk-floor.test.mjs'],
  ['tests/preflight-extreme-import.test.mjs'],
  ['tests/frame-stats.test.mjs'],
  ['tests/art-recipe.test.mjs'],
  ['tests/analyze-extreme-typing.test.mjs'],
  [...STRIP, 'tests/identity-write-queue.test.mjs'],
  [...STRIP, 'tests/cascade.test.mjs'],
  [...STRIP, 'tests/the-read.test.mjs'],
  ['tests/games-rooms-reset.test.mjs'],
  [...STRIP, 'tests/life.test.mjs'],
  [...STRIP, 'tests/blind-draw.test.mjs'],
  [...STRIP, 'tests/signal.test.mjs'],
  [...STRIP, 'tests/hot-cold.test.mjs'],
  [...STRIP, 'tests/stack.test.mjs'],
  [...STRIP, 'tests/trade.test.mjs'],
  [...STRIP, 'tests/compliment-rally.test.mjs'],
  [...STRIP, 'tests/games-degenerate-300.test.mjs'],
  [...STRIP, 'tests/overflow-games.test.mjs'],
  [...STRIP, 'tests/fix200-lane-e.test.mjs'],
  ['tests/near-dupe-gate.test.mjs'],
  ['tests/tower-room-replay.test.mjs'],
  [...STRIP, 'tests/tower-async.test.mjs'],
  [...STRIP, 'tests/shelf.test.mjs'],
  [...STRIP, 'tests/tower-counters.test.mjs'],
  [...STRIP, 'tests/shelf-events.test.mjs'],
  [...STRIP, 'tests/practice-prompts.test.mjs'],
  ['tests/extreme-ingest-wiring.test.mjs'],
  ['tests/type-check-gate.test.mjs'],
  ['tests/cardart-alt.test.mjs'],
  ['tests/manifest-assets.test.mjs'],
  ['tests/motion-thresholds.test.mjs'],
  ['tests/app-root-boundary.test.mjs'],
  ['tests/seed-art-guard.test.mjs'],
  ['tests/art-registry.test.mjs'],
  ['tests/art-id-base-decks.test.mjs'],
  ['tests/loop-cleanup.test.mjs'],
  ['tests/signing-verify.test.mjs'],
  ['tests/rooms-store-privacy.test.mjs'],
  ['tests/rooms-mutex-tombstone.test.mjs'],
  ['tests/seen-memory.test.mjs'],
  ['tests/waiting-refresh.test.mjs'],
  ['tests/strikeout.test.mjs'],
  ['tests/rooms-push.test.mjs'],
  ['tests/rooms-hardening.test.mjs'],
  ['tests/store-watchdog.test.mjs'],
  ['tests/ops-guards.test.mjs'],
  ['tests/restore-drill.test.mjs'],
  [...STRIP, 'tests/diagnostics.test.mjs'],
  [...STRIP, 'tests/d1-weight.test.mjs'],
  [...STRIP, 'tests/recap.test.mjs'],
  [...STRIP, 'tests/themes.test.mjs'],
  [...STRIP, 'tests/card-fit-unit.test.mjs'],
  [...STRIP, 'tests/card-juice.test.mjs'],
  ['tests/book.test.mjs'],
  ['tests/instrument.test.mjs'],
  [...STRIP, 'tests/coverage-recovery.test.mjs'],
  [...STRIP, 'tests/b4-net-catches.test.mjs'],
  ['tests/pulse.test.mjs'],
  ['tests/deck-registry-playable.test.mjs'],
  [...STRIP, 'tests/games-frame-contract.test.mjs'],
  ['tests/svelte-check-gate.test.mjs'],
  [...STRIP, 'tests/sw-update.test.mjs'],
  ['tests/run-unit-tests.test.mjs'],
  [...STRIP, 'tests/chunk-budget.test.mjs'],
  [...STRIP, 'tests/count-registry.test.mjs'],
  [...STRIP, 'tests/coverage-report.test.mjs'],
  ['tests/adaptive-outcomes.test.mjs'],
  [...STRIP, 'tests/nightarc-outcomes.test.mjs'],
  ['tests/check-corpus.test.mjs'],
  ['tests/room-store-backup.test.mjs'],
  ['tests/staging-queue.test.mjs'],
  [...STRIP, 'tests/status-md.test.mjs'],
  ['tests/journey-head-run-safe.test.mjs'],
  [...STRIP, 'tests/color-token-lint.test.mjs'],
  [...STRIP, 'tests/text-floor.test.mjs'],
  [...STRIP, 'tests/registry-completeness.test.mjs'],
  [...STRIP, 'tests/live-region-policy.test.mjs'],
  [...STRIP, 'tests/repo-root-hygiene.test.mjs'],
  ['tests/copy-lint.test.mjs'],
  ['tests/art-loading.test.mjs'],
  ['tests/flicker.test.mjs'],
  ['tests/pwa-art-hard-gate.test.mjs'],
  ['tests/build-gates.test.mjs'],
  ['tests/overflow-build.test.mjs'],
  [...STRIP, 'tests/minigame-coach.test.mjs'],
  [...STRIP, 'tests/icon-haptics.test.mjs'],
  [...STRIP, 'tests/first-night.test.mjs'],
  [...STRIP, 'tests/fresh-night-reducer.test.mjs'],
  ['tests/fix200-lane-f.test.mjs'],
  [...STRIP, 'tests/fix300-lane-a.test.mjs'],
  ['tests/fix300-lane-f.test.mjs'],
  [...STRIP, 'tests/fix300-lane-g.test.mjs'],
  [...STRIP, 'tests/fix300-lane-h.test.mjs'],
  [...STRIP, 'tests/fix300-lane-i.test.mjs'],
  [...STRIP, 'tests/overflow-storage.test.mjs'],
];

/**
 * tests/*.test.mjs on disk but not listed here. tests/net/* is excluded on
 * purpose: those suites run under `npm run test:rooms` (room/transport unit
 * tests need the store harness), not this chain — they are covered, not orphaned.
 * Exception: tests/net/room.test.mjs is pure (no store) and IS in the chain above,
 * so src/lib/net/room.ts is instrumented by the coverage gate.
 */
export function findOrphans(listed = UNIT_TESTS) {
  const listedFiles = new Set(
    listed.map((argv) => argv.find((a) => a.endsWith('.test.mjs'))).filter(Boolean),
  );
  const onDisk = [];
  for (const dir of ['tests']) {
    if (!existsSync(path.join(ROOT, dir))) continue;
    for (const f of readdirSync(path.join(ROOT, dir))) {
      if (f.endsWith('.test.mjs')) onDisk.push(`${dir}/${f}`);
    }
  }
  return onDisk.filter((f) => !listedFiles.has(f)).sort();
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (!isMain) {
  // imported by tests/run-unit-tests.test.mjs — export the list/helpers only
} else {
const args = process.argv.slice(2);
const orphans = findOrphans();
if (args.includes('--list')) {
  for (const argv of UNIT_TESTS) console.log(`node ${argv.join(' ')}`);
  console.log(`# ${UNIT_TESTS.length} suites; orphans: ${orphans.length ? orphans.join(', ') : 'none'}`);
  process.exit(0);
}
if (args.includes('--check')) {
  if (orphans.length) {
    console.error(`FAIL orphan unit tests not in UNIT_TESTS: ${orphans.join(', ')}`);
    process.exit(1);
  }
  console.log(`ok   no orphan unit tests (${UNIT_TESTS.length} listed)`);
  process.exit(0);
}

// #20 receipt SLA: every summary carries the HEAD it measured (rooms-qa anchor
// pattern) so a green can never be read against a head it has already left,
// plus the landing checklist the receipt must answer.
const gitHead = () => {
  try {
    const head = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
    const dirty = spawnSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).stdout.split('\n').filter(Boolean).length;
    return dirty ? `${head} (${dirty} dirty)` : head;
  } catch { return 'unknown'; }
};
const headAnchor = gitHead();

const started = Date.now();
let ran = 0;

for (const argv of UNIT_TESTS) {
  const label = argv[argv.length - 1];
  const t0 = Date.now();
  const run = spawnSync(process.execPath, argv, { cwd: ROOT, stdio: 'inherit', encoding: 'utf8' });
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  ran++;
  if (run.status !== 0) {
    const totalSecs = ((Date.now() - started) / 1000).toFixed(1);
    console.error(`\nUNIT RUN FAIL — ${ran - 1}/${UNIT_TESTS.length} in ${totalSecs}s at ${label} (exit ${run.status}) [HEAD ${headAnchor}]`);
    process.exit(run.status ?? 1);
  }
  console.log(`  ✓ ${label} ${secs}s`);
}
const totalSecs = ((Date.now() - started) / 1000).toFixed(1);
console.log(`\nALL UNIT SUITES PASS — ${UNIT_TESTS.length}/${UNIT_TESTS.length} in ${totalSecs}s [HEAD ${headAnchor}]`);
console.log('landing checklist: receipt posted? counts/baseline regenerated if touched? branches merge-clean?');
if (orphans.length) {
  console.error(`WARN orphan unit tests (not run): ${orphans.join(', ')} — add them to UNIT_TESTS`);
  process.exit(1);
}
}
