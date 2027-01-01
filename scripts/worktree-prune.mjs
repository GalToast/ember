/**
 * scripts/worktree-prune.mjs — classify git worktrees and (optionally) prune the safe ones.
 *
 *   node scripts/worktree-prune.mjs          # DRY-RUN: list every worktree (excl. main repo) with classification
 *   node scripts/worktree-prune.mjs --apply  # remove safe candidates only
 *
 * Safe candidate = clean AND remote-backed (git branch -r --contains HEAD
 * non-empty) AND not locked AND no non-regenerable ignored files.
 *
 * IGNORED FILES ARE THE POINT (#81): plain `git status --porcelain` hides
 * ignored paths, so a worktree holding art-local/ (explicit keeper art),
 * android/keystore.properties, or a .env classified "clean" and --apply
 * deleted them with the tree. Ignored paths are now enumerated
 * (--ignored=matching) and anything outside the regenerable allowlist
 * below blocks pruning, by name.
 *
 * Windows note: `git worktree remove` can leave the directory behind
 * ('Invalid argument' deregistration bug). A leftover directory is deleted
 * ONLY after re-scanning it and finding nothing but regenerable paths;
 * anything else is left in place and reported, never `rmdir /s /q`'d blind.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

function git(args, { cwd } = {}) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed (cwd=${cwd || '.'}): ${r.stderr}`);
  return r.stdout || '';
}

/** Ignored paths a build can recreate; losing them costs a rebuild, not data. */
export const REGENERABLE_IGNORED = [
  'node_modules/', 'dist/', 'coverage/', '.svelte-kit/',
  'android/.gradle/', 'android/app/build/', 'android/build/',
  'tmp/playtest/shots/',
];
const REGENERABLE_FILES = [/^tmp\/[^/]+\.log$/, /^tmp\/preview\.pid$/, /^playtest\/[^/]+\.png$/];

export function isRegenerableIgnored(rel) {
  const p = rel.replaceAll('\\', '/');
  return REGENERABLE_IGNORED.some((d) => p === d.slice(0, -1) || p.startsWith(d))
    || REGENERABLE_FILES.some((re) => re.test(p));
}

/** Ignored paths in a worktree that pruning would destroy irrecoverably. */
export function ignoredBlockers(wtPath) {
  const out = git(['status', '--porcelain', '--ignored=matching'], { cwd: wtPath });
  const blockers = [];
  for (const line of out.split('\n')) {
    if (!line.startsWith('!! ')) continue;
    let rel = line.slice(3).trim();
    if (rel.startsWith('"') && rel.endsWith('"')) rel = rel.slice(1, -1);
    if (!isRegenerableIgnored(rel)) blockers.push(rel);
  }
  return blockers;
}

function listWorktrees(root) {
  const out = git(['worktree', 'list', '--porcelain'], { cwd: root });
  const worktrees = [];
  let cur = null;
  for (const line of out.split('\n')) {
    if (line.startsWith('worktree ')) {
      if (cur) worktrees.push(cur);
      cur = { path: line.slice('worktree '.length).trim(), locked: false };
    } else if (cur) {
      if (line.startsWith('HEAD ')) cur.head = line.slice('HEAD '.length).trim();
      else if (line.startsWith('branch ')) cur.branch = line.slice('branch '.length).trim();
      else if (line === 'locked') cur.locked = true;
    }
  }
  if (cur) worktrees.push(cur);
  return worktrees;
}

/** Is there a running process whose command line mentions this path? (best-effort, Windows, --apply only) */
function isInUse(winPath) {
  if (process.platform !== 'win32') return false;
  const esc = winPath.replace(/'/g, "''");
  const ps = `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${esc}*' } | Measure-Object | Select-Object -ExpandProperty Count`;
  try {
    const r = spawnSync('pwsh', ['-NoLogo', '-NoProfile', '-Command', ps], { encoding: 'utf8', windowsHide: true });
    const n = Number((r.stdout || '').trim());
    return Number.isFinite(n) && n > 0;
  } catch { return false; }
}

export function classify(wt, root, containsCache = new Map()) {
  const info = { ...wt, missing: false, clean: false, remoteBacked: false, inUse: false, ignoredBlockers: [], reasons: [] };
  if (!existsSync(wt.path)) { info.missing = true; info.reasons.push('missing directory'); return info; }
  if (path.resolve(wt.path) === path.resolve(root)) { info.reasons.push('main repository'); return info; }
  info.clean = git(['status', '--porcelain'], { cwd: wt.path }).trim() === '';
  if (!info.clean) info.reasons.push('dirty (uncommitted changes)');
  info.ignoredBlockers = ignoredBlockers(wt.path);
  if (info.ignoredBlockers.length) {
    const shown = info.ignoredBlockers.slice(0, 5).join(', ');
    const more = info.ignoredBlockers.length > 5 ? ` (+${info.ignoredBlockers.length - 5} more)` : '';
    info.reasons.push(`ignored files pruning would destroy: ${shown}${more}`);
  }
  if (wt.locked) { info.reasons.push('locked'); return info; } // locked is never safe; skip contains check
  if (containsCache.has(wt.head)) info.remoteBacked = containsCache.get(wt.head);
  else {
    const contains = git(['branch', '-r', '--contains', 'HEAD'], { cwd: wt.path }).trim();
    info.remoteBacked = contains.length > 0;
    containsCache.set(wt.head, info.remoteBacked);
  }
  if (!info.remoteBacked) info.reasons.push('not remote-backed (HEAD not on any remote branch)');
  return info;
}

const CONCURRENCY = 8;

async function classifyAll(worktrees, root, containsCache) {
  const results = new Array(worktrees.length);
  let i = 0;
  const worker = () => {
    const idx = i++;
    if (idx >= worktrees.length) return Promise.resolve();
    return Promise.resolve(classify(worktrees[idx], root, containsCache)).then((r) => { results[idx] = r; return worker(); });
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, worktrees.length) }, worker));
  return results;
}

export const isSafe = (w, root) =>
  !w.missing && w.clean && w.remoteBacked && !w.locked && !w.inUse
  && (w.ignoredBlockers?.length ?? 0) === 0 && w.path !== root;

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const apply = process.argv.includes('--apply');
  const root = git(['rev-parse', '--show-toplevel']).trim();
  const worktrees = listWorktrees(root);
  const containsCache = new Map();
  const classified = await classifyAll(worktrees, root, containsCache);

  if (apply) {
    for (const w of classified) {
      if (!w.missing && w.path !== root && w.clean && w.remoteBacked && !w.locked && !w.inUse && isInUse(w.path)) {
        w.reasons.push('in use (running process references path)');
        w.inUse = true;
      }
    }
  }

  const others = classified.filter((w) => w.reasons.length === 0 || !w.reasons.some((r) => r === 'main repository'));
  const safe = classified.filter((w) => isSafe(w, root));
  const skipped = classified.filter((w) => w.path !== root && !safe.includes(w));

  const excludingMain = classified.filter((w) => w.path !== root);
  console.log(`worktree-prune: ${excludingMain.length} worktree(s) registered (main repo excluded) — ${apply ? 'APPLY' : 'DRY-RUN'}`);
  for (const w of classified) {
    if (w.path === root) continue;
    const tag = safe.includes(w) ? 'SAFE' : 'skip ';
    console.log(`  [${tag}] ${w.path}`);
    for (const reason of w.reasons) console.log(`        - ${reason}`);
    if (w.head) console.log(`        HEAD ${w.head}${w.branch ? ` (${w.branch})` : ''}`);
  }

  console.log(`\n  safe candidates: ${safe.length}   skipped: ${skipped.length}`);

  if (!apply) {
    console.log('  (dry-run — nothing removed. Re-run with --apply to remove safe candidates only.)');
    process.exit(0);
  }

  let removed = 0;
  for (const w of safe) {
    const r = spawnSync('git', ['worktree', 'remove', w.path], { encoding: 'utf8' });
    if (r.status !== 0) {
      console.error(`  FAIL git worktree remove ${w.path}: ${r.stderr || r.stdout}`);
      continue;
    }
    if (existsSync(w.path)) {
      // Windows 'Invalid argument' deregistration bug: directory survives
      // removal. Re-scan before deleting anything: only regenerable
      // leftovers (plus the .git pointer file) may go; anything else stays.
      const leftovers = readdirSync(w.path).filter((n) => n !== '.git' && !isRegenerableIgnored(n) && !isRegenerableIgnored(`${n}/`));
      if (leftovers.length) {
        console.error(`  LEFTOVER ${w.path} deregistered but NOT deleted — non-regenerable paths remain: ${leftovers.slice(0, 5).join(', ')}`);
        continue;
      }
      try { rmSync(w.path, { recursive: true, force: true }); }
      catch (e) { console.error(`  FAIL remove leftover ${w.path}: ${e.message}`); continue; }
    }
    console.log(`  removed ${w.path}`);
    removed++;
  }
  console.log(`worktree-prune: applied — ${removed} removed, ${skipped.length} skipped`);
  process.exit(0);
}
