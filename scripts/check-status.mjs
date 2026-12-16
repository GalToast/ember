#!/usr/bin/env node
/**
 * STATUS.md drift guard (base-50 item 10).
 *
 * Reads the machine markers embedded in docs/STATUS.md and fails when the
 * documented state no longer matches measured reality:
 *
 *   <!-- status:head=<sha>        -->   must be an ancestor of origin/ci/journey-gate
 *   <!-- status:as-of=<iso>       -->   informational, not gated
 *   <!-- status:counts=<json>     -->   must equal `node scripts/count-registry.mjs`
 *
 * Exit 0 = STATUS.md is truthful. Exit 1 = drift detected, with a diff.
 *
 * Run: node scripts/check-status.mjs
 * The markers are written by the same session that updates the doc — this guard
 * exists so a LATER session (or CI) can catch the rot without re-reading prose.
 *
 * Exports (for tests/status-md.test.mjs): parseMarkers, headAncestry,
 * countsAgreement. countsAgreement accepts an optional measuredRegistry
 * argument so the test path never shells out to the live tree.
 */
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATUS_PATH = path.join(ROOT, 'docs/STATUS.md');
const REF = 'origin/ci/journey-gate';

function fail(msg) {
  console.error(`check-status: ${msg}`);
  process.exit(1);
}

// --- 1. parse markers -------------------------------------------------------

const MARKER_RE = /<!--\s*status:([a-z-]+)=([\s\S]*?)\s*-->/g;
export function parseMarkers(text) {
  const out = {};
  MARKER_RE.lastIndex = 0;
  let m;
  while ((m = MARKER_RE.exec(text)) !== null) {
    const [, key, raw] = m;
    if (out[key] !== undefined) throw new Error(`duplicate status marker: ${key}`);
    out[key] = raw.trim();
  }
  return out;
}

// --- 2. head ancestry --------------------------------------------------------

export function headAncestry(markers) {
  const head = markers.head;
  if (!head) return { ok: false, detail: 'no status:head marker in docs/STATUS.md' };
  const rev = spawnSync('git', ['rev-parse', '--verify', `${head}^{commit}`], { cwd: ROOT, encoding: 'utf8' });
  if (rev.status !== 0 || !rev.stdout.trim()) {
    return { ok: false, detail: `status:head=${head} does not resolve in this tree` };
  }
  const anc = spawnSync('git', ['merge-base', '--is-ancestor', head, REF], { cwd: ROOT, encoding: 'utf8' });
  if (anc.status !== 0) {
    return { ok: false, detail: `status:head=${head} is NOT an ancestor of ${REF}` };
  }
  return { ok: true, detail: `${head} is an ancestor of ${REF}` };
}

// --- 3. counts agreement ------------------------------------------------------

/**
 * Compare the documented counts marker against a measured registry.
 * @param {object} markers - parsed STATUS.md markers
 * @param {object} [measuredRegistry] - injected registry; when omitted, the
 *   live `node scripts/count-registry.mjs` is run from ROOT.
 */
export function countsAgreement(markers, measuredRegistry) {
  if (!markers.counts) return { ok: false, detail: 'no status:counts marker in docs/STATUS.md' };
  let documented;
  try {
    documented = JSON.parse(markers.counts);
  } catch {
    return { ok: false, detail: `status:counts marker is not valid JSON: ${markers.counts}` };
  }
  let measured = measuredRegistry;
  if (measured === undefined) {
    const reg = spawnSync(process.execPath, [path.join(ROOT, 'scripts/count-registry.mjs')], { cwd: ROOT, encoding: 'utf8' });
    if (reg.status !== 0) {
      return { ok: false, detail: `count-registry.mjs failed: ${reg.stderr || reg.stdout}` };
    }
    try {
      measured = JSON.parse(reg.stdout);
    } catch {
      return { ok: false, detail: 'count-registry output is not JSON' };
    }
  }
  const fields = Object.keys(documented);
  // Named-path diff (2026-12-16): recurse nested plain objects so a single drifted
  // leaf reads 'decks.total: documented=999 measured=5' (what the status-md fixture
  // expects), not a whole-object JSON blob.
  const diffs = [];
  const walk = (doc, meas, prefix) => {
    if (doc && typeof doc === 'object' && !Array.isArray(doc)) {
      for (const k of Object.keys(doc)) walk(doc[k], meas ? meas[k] : undefined, prefix ? `${prefix}.${k}` : k);
      return;
    }
    if (JSON.stringify(doc) !== JSON.stringify(meas)) {
      diffs.push(`${prefix}: documented=${JSON.stringify(doc)} measured=${JSON.stringify(meas)}`);
    }
  };
  walk(documented, measured, '');
  if (diffs.length) {
    return { ok: false, detail: `counts drift (${diffs.length} field(s)) — ${diffs.join(' · ')}` };
  }
  return { ok: true, detail: `counts match on ${fields.length} field(s)` };
}

// --- 4. main -----------------------------------------------------------------

function main() {
  if (!existsSync(STATUS_PATH)) {
    fail(`docs/STATUS.md not found at ${STATUS_PATH} — regenerate it before guarding`);
  }
  const text = readFileSync(STATUS_PATH, 'utf8');
  const markers = parseMarkers(text);
  const checks = [
    { name: 'head ancestry', run: () => headAncestry(markers) },
    { name: 'counts', run: () => countsAgreement(markers) },
  ];
  let allOk = true;
  for (const c of checks) {
    const r = c.run();
    const tag = r.ok ? 'ok  ' : 'FAIL';
    if (!r.ok) allOk = false;
    console.log(`${tag} ${c.name}: ${r.detail}`);
  }
  if (allOk) {
    console.log('check-status: STATUS.md is truthful');
    process.exit(0);
  }
  console.error('check-status: STATUS.md has drifted — update the markers and regenerate counts');
  process.exit(1);
}

// Import-safe (2026-12-16): tests/status-md.test.mjs imports parseMarkers/headAncestry/
// countsAgreement from this module. Without this guard the import ran main() on load -
// in CI's shallow checkout status:head doesn't resolve and art-local is absent, so
// main() printed FAIL and process.exit(1) BEFORE any assertion ran (deploy gates red).
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();