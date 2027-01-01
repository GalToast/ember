/**
 * Live-region policy test — ensures only known-good files have role="status"
 * or aria-live="polite" declarations.
 *
 * Policy: one polite region per screen.
 * - The allowlist is derived from the current tree: files that currently
 *   have role="status" / aria-live="polite" are considered known-good.
 * - New additions that introduce polite regions to new files MUST add the
 *   file to this allowlist (updating this test).
 * - Fails if a file outside the allowlist has a polite region declaration.
 *
 * Usage: node --experimental-strip-types --no-warnings tests/live-region-policy.test.mjs
 */

import { readdirSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Resolve from this file, never a worker worktree path (deploy CI checkout is elsewhere).
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// --- Allowlist: files known to have good polite region usage ---
// Derived from scanning the current tree. Add new files here when they
// need a role="status" or aria-live="polite".
const ALLOWLIST = new Set([
  'src/components/BlindDrawRoom.svelte',
  'src/components/Browse.svelte',
  'src/components/CascadeRoom.svelte',
  'src/components/Celebration.svelte', // finale-share result announcement
  'src/components/Closer.svelte',
  'src/components/CustomDeck.svelte',
  'src/components/GamesHub.svelte',
  'src/components/GoRow.svelte', // carries forward Setup's existing consent status region
  'src/components/HeatMatrix.svelte',
  'src/components/Kept.svelte',
  'src/components/HotColdRoom.svelte',
  'src/components/minigames/BlindDraw.svelte',
  'src/components/minigames/Cascade.svelte', // timed-choice announcements, fix200 #79
  'src/components/minigames/Signal.svelte', // phase announcements, a11y audit 2026-12-22
  'src/components/minigames/Stack.svelte',
  'src/components/minigames/TowerPhysics.svelte',
  'src/components/minigames/TowerPull.svelte',
  'src/components/minigames/TowerPullAsync.svelte',
  'src/components/minigames/Trade.svelte',
  'src/components/Privacy.svelte',
  'src/components/PulseRoom.svelte',
  'src/components/RecoveryScreen.svelte',
  'src/components/Rooms.svelte',
  'src/components/SeedSetup.svelte',
  'src/components/Setup.svelte',
  'src/components/setup/SetupHeader.svelte', // carries forward Setup's existing name-limit status region
  'src/components/Shoot.svelte',
  'src/components/SignalRoom.svelte',
  'src/components/TradeRoom.svelte',
  'src/components/Wheel.svelte',
]);

// ———————————————————————————————————————————————————————————————————————————
// Helpers
// ———————————————————————————————————————————————————————————————————————————

/** Check if a svelte file has role="status" or aria-live="polite". */
function fileHasPolite(filePath) {
  const content = readFileSync(filePath, 'utf-8');
  const statusRegex = /role="status"/g;
  const liveRegex = /aria-live="polite"/g;
  return statusRegex.test(content) || liveRegex.test(content);
}

/** Get all svelte files under src/components. */
function findSvelteFiles() {
  const files = [];
  const walk = (dir) => {
    try {
      const entries = readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = dir + '/' + entry.name;
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.name.endsWith('.svelte')) {
          files.push(fullPath);
        }
      }
    } catch (e) {
      // skip
    }
  };
  walk(ROOT + '/src/components');
  return files;
}

// ———————————————————————————————————————————————————————————————————————————
// Main
// ———————————————————————————————————————————————————————————————————————————

const svelteFiles = findSvelteFiles();
let exitCode = 0;
const offences = [];

console.log('=== Live-region policy check ===\n');
console.log('Allowlist (' + ALLOWLIST.size + ' files):');
for (const f of ALLOWLIST) {
  console.log('  ' + f);
}

console.log('\nScanning ' + svelteFiles.length + ' svelte files for role="status" / aria-live="polite"...\n');

for (const file of svelteFiles) {
  const rel = file.replace(ROOT + '/', '');
  // Use relative path for polite check too
  const hasPolite = fileHasPolite(ROOT + '/' + rel);

  if (hasPolite) {
    if (!ALLOWLIST.has(rel)) {
      exitCode = 1;
      offences.push({
        file: rel,
        note: 'file not in allowlist',
      });
      console.log('FAIL: ' + rel + ' has role="status" / aria-live="polite" but is NOT in allowlist');
    } else {
      console.log('OK:    ' + rel + ' (in allowlist)');
    }
  } else {
    console.log('SKIP:  ' + rel + ' (no polite region)');
  }
}

// Report summary
if (offences.length > 0) {
  console.error('\nFAIL: ' + offences.length + ' file(s) have polite regions outside the allowlist:');
  for (const o of offences) {
    console.error('  - ' + o.file + ': ' + o.note);
  }
  process.exit(1);
} else {
  console.log('\nPASS: all polite regions are in the known-good allowlist');
  process.exit(0);
}