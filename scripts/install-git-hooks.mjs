#!/usr/bin/env node
/**
 * Install the tracked pre-push hook into the repository's SHARED hooks dir.
 *
 * Why not `core.hooksPath`: that path is resolved against the checked-out tree,
 * and worktrees here sit on many different branches - an old branch has no
 * scripts/git-hooks/, so the hook silently disappears. `.git/hooks` is shared
 * by every worktree and independent of the checked-out branch.
 *
 * The tracked file stays the source of truth; this copies it (with a backup of
 * any existing hook) and verifies the copy by hash.
 */
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Anchor to THIS script's repo, never the caller's cwd: run from a subdir
// of another checkout, `git rev-parse` resolved that other repo and the hook
// (and its backup) landed in the wrong repository's hooks dir.
const scriptRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (args) => execFileSync('git', ['-C', scriptRoot, ...args], { encoding: 'utf8' }).trim();
const root = git(['rev-parse', '--show-toplevel']);
const common = git(['rev-parse', '--git-common-dir']);
const hooksDir = path.resolve(root, common, 'hooks');
const src = path.join(root, 'scripts/git-hooks/pre-push');
const dest = path.join(hooksDir, 'pre-push');
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');

let hooksPath = '';
try {
  // Only a PERSISTENT hooksPath (local/global/system file) overrides
  // .git/hooks; a command-line -c injection (some sandboxes force
  // core.hooksPath=/dev/null per-invocation) must not block installing.
  const out = git(['config', '--show-origin', '--get', 'core.hooksPath']);
  const tab = out.indexOf('\t');
  if (tab > 0 && !out.slice(0, tab).startsWith('command line')) hooksPath = out.slice(tab + 1);
} catch { /* unset */ }
if (hooksPath) {
  console.error(`hooks:install: core.hooksPath=${hooksPath} is set and would override .git/hooks.`);
  console.error('hooks:install: run `git config --unset core.hooksPath` first.');
  process.exit(1);
}
if (!existsSync(src)) {
  console.error(`hooks:install: ${src} is missing - run from a checkout of master.`);
  process.exit(1);
}
if (existsSync(dest)) {
  const bak = `${dest}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  copyFileSync(dest, bak);
  console.log(`hooks:install: backed up the existing hook to ${bak}`);
}
copyFileSync(src, dest);
try { chmodSync(dest, 0o755); } catch { /* Windows: mode is advisory */ }
if (sha(src) !== sha(dest)) {
  console.error('hooks:install: copy hash mismatch - not installed.');
  process.exit(1);
}
console.log(`hooks:install: installed ${dest} (sha256 ${sha(dest).slice(0, 12)}…)`);
