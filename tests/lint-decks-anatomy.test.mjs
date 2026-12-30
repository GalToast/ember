/**
 * The anatomy gate is RETIRED.
 *
 * Owner ruling 2026-12-04 (Fred 22:17 CST, verbatim: "The anatomy rule is stupid.", relayed by
 * muse-vm msg 1794520595732): the anatomy-neutral house-style gate is REMOVED from lint-decks
 * entirely — not extended. Explicit anatomy wording is permitted in card text across ALL decks.
 * This supersedes the 2026-11-26 scoped-exemption decisions (msgs 1794520594080/4087) and the
 * former anatomy-exemption set, both moot now that the gate is gone.
 *
 * This test pins the RETIRED state from both directions:
 *   1. the SAME anatomy-bearing fixture text must PASS the lint on EVERY deck (no gate may
 *      silently return) — each deck linted in ISOLATION with a level valid for its own band;
 *   2. the lint source must no longer reference the exemption set or emit the old failure string
 *      (a regression that reintroduces the gate cannot pass quietly).
 */
import { writeFileSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(import.meta.dirname, '..');
const LINT = path.join(ROOT, 'scripts/lint-decks.mjs');

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

// deck -> a level valid for that deck's own LEVELS band
const DECKS = {
  spark: 1, closer: 2, slowburn: 3, afterdark: 4,
  curious: 2, inferno: 7, extreme: 7, mindfuck: 8,
};
const ANATOMY_TEXT = 'Slowly he pressed his cock against her pussy until she gasped.';

for (const [deck, level] of Object.entries(DECKS)) {
  const dir = mkdtempSync(path.join(os.tmpdir(), `lint-anat-${deck}-`));
  try {
    const deckJson = JSON.stringify({
      id: deck,
      name: deck,
      adult: true,
      cards: [{ id: `${deck}-anat-001`, deck, type: 'dare', level, text: ANATOMY_TEXT, soften: 'tap out any time', love: 'touch' }],
    });
    writeFileSync(path.join(dir, `${deck}.json`), deckJson);
    try {
      execFileSync('node', [LINT], { cwd: ROOT, env: { ...process.env, EMBER_DECKS_DIR: dir }, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] });
      ok(`anatomy text passes lint on ${deck}`, true);
    } catch (e) {
      ok(`anatomy text passes lint on ${deck}`, false, String((e && (e.stderr || e.message)) || e).slice(0, 160));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const src = readFileSync(LINT, 'utf-8');
ok('no anatomy-exemption set in lint source', !src.includes('ANATOMY_EXEMPT_DECKS'));
ok('no "gendered anatomy" failure string in lint source', !src.includes('gendered anatomy'));

process.exit(failed ? 1 : 0);
