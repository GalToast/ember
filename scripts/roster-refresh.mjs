/**
 * scripts/roster-refresh.mjs
 *
 * Maintain model-roster.json.
 * Default roster:
 *   C:/Users/HP/Desktop/Temp while my comp is at the shop/harness/servers/external-subagents/model-roster.json
 *   (override with ROSTER_PATH)
 *
 *   node scripts/roster-refresh.mjs --check          validate roster, exit 0 / exit 1
 *   node scripts/roster-refresh.mjs --add        atomic: timestamped backup -> tmp -> rename
 *   node scripts/roster-refresh.mjs --remove     atomic: timestamped backup -> tmp -> rename
 *
 * --add / --remove are implemented but MUST NOT be run against the real
 * roster; test them on a temp copy via ROSTER_PATH (this script refuses the
 * default path unless ROSTER_PATH is set explicitly).
 */
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import path from 'node:path';

const DEFAULT_ROSTER = 'C:/Users/HP/Desktop/Temp while my comp is at the shop/harness/servers/external-subagents/model-roster.json';
const rosterPath = process.env.ROSTER_PATH || DEFAULT_ROSTER;
const usingRealRoster = process.env.ROSTER_PATH === undefined;

export function loadRoster(p = rosterPath) { return JSON.parse(readFileSync(p, 'utf8')); }

export function checkRoster(d) {
  const problems = [];
  if (!d || typeof d !== 'object') { problems.push('roster is not an object'); return problems; }
  if (!Array.isArray(d.free_refs)) { problems.push('free_refs is not an array'); return problems; }
  if (d.free_refs.length < 50 || d.free_refs.length > 320) {
    problems.push(`free_refs length ${d.free_refs.length} outside 50..320`);
  }
  const dupes = d.free_refs.filter((x, i) => d.free_refs.indexOf(x) !== i);
  if (dupes.length) problems.push(`free_refs not unique: ${dupes.join(', ')}`);
  if (d.counts?.free_refs !== undefined && d.counts.free_refs !== d.free_refs.length) {
    problems.push(`counts.free_refs (${d.counts.free_refs}) !== free_refs.length (${d.free_refs.length})`);
  }
  if (Array.isArray(d.dead_refs)) {
    const overlap = d.free_refs.filter((x) => d.dead_refs.includes(x));
    if (overlap.length) problems.push(`free_refs ∩ dead_refs not empty: ${overlap.join(', ')}`);
  }
  return problems;
}

function timestampedBackup(p) {
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const bak = `${p}.bak-d0-devex-${ts}`;
  writeFileSync(bak, readFileSync(p));
  return bak;
}

function atomicWrite(p, content) {
  const tmp = path.join(path.dirname(p), `.roster-tmp-${process.pid}-${Date.now()}`);
  writeFileSync(tmp, content);
  renameSync(tmp, p);
}

const isMain = (() => {
  try { return import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href; } catch { return false; }
})();

if (isMain) {
  const argv = process.argv.slice(2);
  if (argv.includes('--check')) {
    let d;
    try { d = loadRoster(); } catch (e) {
      console.error(`roster-refresh --check: cannot read ${rosterPath}: ${e.message}`);
      process.exit(1);
    }
    const problems = checkRoster(d);
    if (problems.length) {
      console.error(`roster-refresh --check: FAIL (${rosterPath})`);
      for (const problem of problems) console.error(`  - ${problem}`);
      process.exit(1);
    }
    console.log(`roster-refresh --check: ok (${rosterPath}) — free_refs=${d.free_refs.length} (counts.free_refs=${d.counts?.free_refs}), unique, no dead_refs overlap`);
    process.exit(0);
  }
  const addIdx = argv.indexOf('--add');
  const remIdx = argv.indexOf('--remove');
  if (addIdx !== -1 || remIdx !== -1) {
    const ref = argv[addIdx !== -1 ? addIdx + 1 : remIdx + 1];
    if (!ref) { console.error('roster-refresh: --add|--remove requires a ref'); process.exit(1); }
    if (usingRealRoster) {
      console.error('roster-refresh: refusing to mutate the real roster — set ROSTER_PATH to a temp copy first');
      process.exit(1);
    }
    let d;
    try { d = loadRoster(); } catch (e) {
      console.error(`roster-refresh: cannot read ${rosterPath}: ${e.message}`);
      process.exit(1);
    }
    const bak = timestampedBackup(rosterPath);
    const arr = d.free_refs;
    if (addIdx !== -1) { if (!arr.includes(ref)) arr.push(ref); }
    else { const i = arr.indexOf(ref); if (i !== -1) arr.splice(i, 1); }
    d.counts = d.counts || {};
    d.counts.free_refs = arr.length;
    atomicWrite(rosterPath, JSON.stringify(d, null, 2) + '\n');
    const verb = addIdx !== -1 ? 'add' : 'remove';
    console.log(`roster-refresh: ${verb} ${ref} — timestamped backup ${bak}`);
    process.exit(0);
  }
  console.error('roster-refresh: usage: --check | --add  | --remove ');
  process.exit(1);
}
