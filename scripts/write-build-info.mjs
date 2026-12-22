#!/usr/bin/env node
// Writes dist/.build-info.json so a journey run can prove WHICH bundle it tested
// (the runner says "dist provenance unknown" without it).
import { execSync } from 'node:child_process';
import { readdirSync, writeFileSync, existsSync } from 'node:fs';

const tryExec = (cmd, fallback) => {
  try { return execSync(cmd, { encoding: 'utf8' }).trim(); } catch { return fallback; }
};

const assetDir = 'dist/assets';
let assets = [];
try { assets = readdirSync(assetDir).filter((f) => f.endsWith('.js')); } catch {}

const dirty = tryExec('git status --porcelain', null);
const info = {
  commit: tryExec('git rev-parse HEAD', 'unknown'),
  dirty_files: dirty === null ? null : dirty.split('\n').filter(Boolean).length,
  built_at: new Date().toISOString(),
  entry: assets.find((f) => f.startsWith('index-')) ?? assets[0] ?? null,
  asset_count: assets.length,
};

if (!existsSync('dist')) {
  console.error('[build-info] dist/ does not exist - run the build first');
  process.exit(1);
}
writeFileSync('dist/.build-info.json', JSON.stringify(info, null, 2) + '\n');
console.log('[build-info]', JSON.stringify(info));
