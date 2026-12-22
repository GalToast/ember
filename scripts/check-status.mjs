#!/usr/bin/env node
/**
 * STATUS.md drift guard (base-50 item 10).
 *
 * Reads the machine markers embedded in docs/STATUS.md and fails when the
 * documented state no longer matches measured reality:
 *
 *   <!-- status:head=<sha>        -->   must be an ancestor of HEAD
 *   <!-- status:as-of=<iso>       -->   informational, not gated
 *   <!-- status:counts=<json>     -->   must equal `node scripts/count-registry.mjs`
 *
 * Exit 0 = STATUS.md is truthful. Exit 1 = drift detected, with a diff.
 *
 * Run: node scripts/check-status.mjs
 * The markers are written by the same session that updates the doc — this guard
 * exists so a LATER session (or CI) can catch the rot without re-reading prose.
 *
 * Also checks relative markdown links in README.md and docs/plans/**, and
 * prose counts in README.md / docs/BLUEPRINT.md / current docs/STATUS.md
 * (everything outside ## History) against the measured registry.
 *
 * Exports (for tests/status-md.test.mjs): parseMarkers, headAncestry,
 * countsAgreement, linksResolve, proseCountsAgreement. The agreement/links
 * helpers accept injected fixtures/root so tests never touch the live tree.
 */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATUS_PATH = path.join(ROOT, 'docs/STATUS.md');
const REF = 'HEAD';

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
  // artStaged derives from gitignored dev-box files (art-local) and legitimately
  // differs per checkout - count-registry excludes it from its own drift gate for
  // the same reason. CI has no art-local, so a documented art block would always
  // read as drift there (measured absent) and fail every deploy.
  if (documented && typeof documented === 'object') delete documented.artStaged;
  if (measured && typeof measured === 'object') delete measured.artStaged;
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

// --- 4. relative markdown links -----------------------------------------------

function walkMarkdown(dir, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const name of readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walkMarkdown(full, acc);
    else if (name.endsWith('.md')) acc.push(full);
  }
  return acc;
}

/**
 * Every relative markdown link in README.md and docs/plans/**\/*.md must
 * resolve to a file. External URLs, anchors, and protocol-relative links are
 * skipped. Accepts an optional root for fixture tests.
 */
export function linksResolve(root = ROOT) {
  const files = [];
  const readme = path.join(root, 'README.md');
  if (existsSync(readme)) files.push(readme);
  files.push(...walkMarkdown(path.join(root, 'docs/plans')));
  const missing = [];
  let checked = 0;
  const LINK_RE = /\[[^\]]*\]\(([^)\s]+(?:\s+["'][^"']*["'])?)\)/g;
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    LINK_RE.lastIndex = 0;
    let m;
    while ((m = LINK_RE.exec(text)) !== null) {
      let target = m[1].trim();
      const titled = target.match(/^(\S+)\s+["'][^"']*["']$/);
      if (titled) target = titled[1];
      if (!target || target.startsWith('#') || target.startsWith('//')) continue;
      if (/^(https?:|mailto:|tel:|data:|javascript:)/i.test(target)) continue;
      const clean = target.split('#')[0].split('?')[0];
      if (!clean) continue;
      let decoded = clean;
      try { decoded = decodeURIComponent(clean); } catch { /* keep raw */ }
      const resolved = decoded.startsWith('/')
        ? path.join(root, decoded.slice(1))
        : path.resolve(path.dirname(file), decoded);
      checked++;
      if (!existsSync(resolved)) {
        missing.push(`${path.relative(root, file).replace(/\\/g, '/')} -> ${target}`);
      }
    }
  }
  if (missing.length) return { ok: false, detail: `broken local link(s): ${missing.join(' · ')}`, missing };
  return { ok: true, detail: `${checked} local link(s) in ${files.length} file(s) resolve`, missing: [] };
}

// --- 5. prose counts agreement -----------------------------------------------

function stripHistorySection(md) {
  const lines = md.split(/\r?\n/);
  const out = [];
  let inHistory = false;
  for (const line of lines) {
    if (/^## History\b/.test(line)) { inHistory = true; continue; }
    if (inHistory && /^## /.test(line)) inHistory = false;
    if (!inHistory) out.push(line);
  }
  return out.join('\n');
}

/**
 * Prose counts in README.md, docs/BLUEPRINT.md and current docs/STATUS.md must
 * agree with the measured registry, and stale count tokens must not survive
 * outside historical sections (README keeps its wrapped 600-card anecdote;
 * STATUS exempts its ## History section).
 */
export function proseCountsAgreement(measuredRegistry, root = ROOT) {
  let measured = measuredRegistry;
  if (measured === undefined) {
    const reg = spawnSync(process.execPath, [path.join(ROOT, 'scripts/count-registry.mjs')], { cwd: ROOT, encoding: 'utf8' });
    if (reg.status !== 0) return { ok: false, detail: `count-registry.mjs failed: ${reg.stderr || reg.stdout}` };
    try {
      measured = JSON.parse(reg.stdout);
    } catch {
      return { ok: false, detail: 'count-registry output is not JSON' };
    }
  }
  const problems = [];
  const decks = measured?.decks?.byDeck ?? {};
  const deckIds = Object.keys(decks).sort();
  const total = measured?.decks?.total ?? 0;
  const totalText = total.toLocaleString('en-US');
  const deckCount = deckIds.length;
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const deckCountForms = [String(deckCount), words[deckCount]].filter(Boolean);

  const readmePath = path.join(root, 'README.md');
  const blueprintPath = path.join(root, 'docs/BLUEPRINT.md');
  const statusPath = path.join(root, 'docs/STATUS.md');
  for (const [p, label] of [[readmePath, 'README.md'], [blueprintPath, 'docs/BLUEPRINT.md'], [statusPath, 'docs/STATUS.md']]) {
    if (!existsSync(p)) problems.push(`${label} is missing`);
  }
  if (problems.length) return { ok: false, detail: problems.join(' · '), problems };

  const readme = readFileSync(readmePath, 'utf8');
  const blueprint = readFileSync(blueprintPath, 'utf8');
  const statusCurrent = stripHistorySection(readFileSync(statusPath, 'utf8'));

  const decksSection = readme.match(/^## The decks\s*$([\s\S]*?)^## /m)?.[1] ?? '';
  if (!decksSection) {
    problems.push('README.md: no "## The decks" section');
  } else {
    const tm = decksSection.match(/([\d,]+) cards across ([\w-]+) decks/);
    if (!tm) {
      problems.push(`README.md: no "${totalText} cards across ... decks" sentence`);
    } else {
      if (Number(tm[1].replace(/,/g, '')) !== total) problems.push(`README.md: total ${tm[1]} != registry ${totalText}`);
      if (!deckCountForms.includes(tm[2].toLowerCase())) problems.push(`README.md: deck count "${tm[2]}" != ${deckCount}`);
    }
    const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const rows = new Map();
    for (const line of decksSection.split(/\r?\n/)) {
      if (!line.trim().startsWith('|')) continue;
      const cells = line.split('|').slice(1, -1).map((c) => c.trim());
      if (cells.length < 3) continue;
      const rawName = cells[0];
      if (/^[-: ]+$/.test(rawName)) continue;
      const name = rawName.replace(/\*/g, '').trim();
      if (!name || /^deck$/i.test(name)) continue;
      if (norm(name) === 'ourdeck') continue;
      const cards = Number(cells[2].replace(/[^\d]/g, ''));
      if (!Number.isFinite(cards) || cells[2].replace(/[^\d]/g, '') === '') continue;
      rows.set(norm(name), { name, cards });
    }
    for (const id of deckIds) {
      const row = rows.get(norm(id));
      if (!row) { problems.push(`README.md: deck table missing "${id}"`); continue; }
      if (row.cards !== decks[id].cards) problems.push(`README.md: ${row.name} cards ${row.cards} != registry ${decks[id].cards}`);
    }
    for (const key of rows.keys()) {
      if (!deckIds.map(norm).includes(key)) problems.push(`README.md: unknown deck row "${rows.get(key).name}"`);
    }
  }

  const bpCards = blueprint.match(/\|\s*cards\s*\|\s*([\d,]+)\s*\((\d+)\s*decks\)/);
  const expectedRow = `${totalText} (${deckCount} decks)`;
  if (!bpCards) {
    problems.push(`docs/BLUEPRINT.md: no "| cards | ${expectedRow} |" row`);
  } else if (`${bpCards[1]} (${bpCards[2]} decks)` !== expectedRow) {
    problems.push(`docs/BLUEPRINT.md: cards row "${bpCards[1]} (${bpCards[2]} decks)" != "${expectedRow}"`);
  }

  const STALE = ['1,400 cards', 'seven decks', '7 decks', '600-card'];
  const scan = (text, label) => {
    for (const token of STALE) {
      if (text.includes(token)) problems.push(`${label}: stale token "${token}"`);
    }
  };
  scan(readme.replace(/600-card\s+extreme deck \(590 failures/g, ''), 'README.md');
  scan(blueprint, 'docs/BLUEPRINT.md');
  scan(statusCurrent, 'docs/STATUS.md (current)');

  if (problems.length) return { ok: false, detail: problems.join(' · '), problems };
  return { ok: true, detail: `README/BLUEPRINT/STATUS agree with registry (${totalText} cards, ${deckCount} decks)`, problems: [] };
}

// --- 6. main -----------------------------------------------------------------

function main() {
  if (!existsSync(STATUS_PATH)) {
    fail(`docs/STATUS.md not found at ${STATUS_PATH} — regenerate it before guarding`);
  }
  const text = readFileSync(STATUS_PATH, 'utf8');
  const markers = parseMarkers(text);
  const checks = [
    { name: 'head ancestry', run: () => headAncestry(markers) },
    { name: 'counts', run: () => countsAgreement(markers) },
    { name: 'links', run: () => linksResolve() },
    { name: 'prose counts', run: () => proseCountsAgreement() },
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
  console.error('check-status: STATUS.md has drifted — update the markers/docs and regenerate counts');
  process.exit(1);
}

// Import-safe (2026-12-16): tests/status-md.test.mjs imports parseMarkers/headAncestry/
// countsAgreement from this module. Without this guard the import ran main() on load -
// in CI's shallow checkout status:head doesn't resolve and art-local is absent, so
// main() printed FAIL and process.exit(1) BEFORE any assertion ran (deploy gates red).
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();