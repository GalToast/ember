#!/usr/bin/env node
// Writes dist/.build-info.json so a journey run can prove WHICH bundle it tested
// (the runner says "dist provenance unknown" without it).
//
// ONE schema, merged — never overwritten blind. preview.mjs --record and this
// script both run in postbuild; they used to write incompatible schemas to the
// same file, so whichever ran last destroyed the other's provenance and
// preview --check always exited 7. Both now merge into the existing record
// and write the union (preview fields head/dirty/builtAt/js/css + this
// script's commit/dirty_files/built_at/entry/asset_count).
import { execSync } from 'node:child_process';
import { readdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';

const tryExec = (cmd, fallback) => {
  try { return execSync(cmd, { encoding: 'utf8' }).trim(); } catch { return fallback; }
};

if (!existsSync('dist')) {
  console.error('[build-info] dist/ does not exist - run the build first');
  process.exit(1);
}

const assetDir = 'dist/assets';
let assets = [];
try { assets = readdirSync(assetDir).filter((f) => f.endsWith('.js')); } catch {}

let existing = {};
try { existing = JSON.parse(readFileSync('dist/.build-info.json', 'utf8')); } catch {}

const dirty = tryExec('git status --porcelain', null);
const commit = tryExec('git rev-parse HEAD', 'unknown');
const entry = assets.find((f) => f.startsWith('index-')) ?? assets[0] ?? null;
const info = {
  ...existing,
  commit,
  head: existing.head ?? (commit === 'unknown' ? null : commit.slice(0, 7)),
  dirty_files: dirty === null ? null : dirty.split('\n').filter(Boolean).length,
  dirty: dirty === null ? (existing.dirty ?? -1) : dirty.split('\n').filter(Boolean).length,
  built_at: new Date().toISOString(),
  builtAt: existing.builtAt ?? new Date().toISOString(),
  entry,
  js: existing.js ?? entry,
  css: existing.css ?? null,
  asset_count: assets.length,
};

writeFileSync('dist/.build-info.json', JSON.stringify(info, null, 2) + '\n');
console.log('[build-info]', JSON.stringify(info));
