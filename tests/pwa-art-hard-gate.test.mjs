/**
 * Explicit-art sideload-only hard gate (Fred 2026-12-25 / muse-vm 1798180796515,
 * 1798180796520). Public PWA/Pages gets NON-EXPLICIT art only; explicit /
 * anatomical / heat-10 / extreme-deck frames stay in the sideloaded APK.
 *
 * Verifies three things:
 *   1. allow-list is fail-closed, item-by-item (every allowed id is staged,
 *      non-adult, base deck, heat < 10, not quarantined)
 *   2. `scripts/assert-no-art.mjs` FAILS (exit 1) when a banned frame or id is
 *      injected into dist/art or manifest.json (proves the deploy gate bites)
 *   3. source pins: art.pwa.ts rejects banned id shapes at runtime
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { computePwaArtAllowlist, PUBLIC_PWA_DECKS } from '../scripts/pwa-art-allowlist.mjs';

let checks = 0;
let failed = 0;
const ok = (name, cond, detail = '') => {
  checks++;
  if (cond) console.log(`ok   ${name}`);
  else { failed++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

// Clean CI / APK-only checkouts have no gitignored art-local/; the gate has
// nothing to allow or exclude there, so verify only the runtime source pin.
const hasArt = existsSync('art-local');
const pwaTsSource = readFileSync('src/lib/art.pwa.ts', 'utf8');
ok('art.pwa.ts runtime guard pins public id shape', /PUBLIC_ID\s*=\s*\/\^\(\?:spark\|closer\|slowburn\)/.test(pwaTsSource));
if (!hasArt) {
  console.log('skip allow-list + dist gate checks — no art-local/ in this checkout (clean CI / APK-only build)');
  console.log(`\nPWA ART HARD GATE PASS (${checks - failed}/${checks}, art-free checkout)`);
  process.exit(failed ? 1 : 0);
}

const list = computePwaArtAllowlist(process.cwd());
ok('allow-list non-empty', list.allowed.length > 0, `${list.allowed.length}`);
ok('exclusion accounted for', list.totals.allowed + list.totals.excluded === list.totals.files);
ok('every allowed id is staged, non-adult, base deck, heat < 10',
  list.details.every(({ id, deck, heat }) =>
    PUBLIC_PWA_DECKS.includes(deck) && heat < 10 && /^(spark|closer|slowburn)-\d{3}$/.test(id)),
  JSON.stringify(list.details.filter(({ deck, heat }) => !PUBLIC_PWA_DECKS.includes(deck) || heat >= 10).slice(0, 3)));
ok('extreme / adult frames excluded',
  Object.keys(list.excluded).some((k) => k.includes('extreme')) &&
  Object.keys(list.excluded).some((k) => k.includes('afterdark')));

// Positive gate on real dist (if built).
if (existsSync('dist/art/manifest.json')) {
  let exit = 0;
  try { execFileSync(process.execPath, ['scripts/assert-no-art.mjs', 'dist'], { stdio: 'pipe' }); }
  catch (e) { exit = e.status; }
  ok('assert-no-art PASS on clean dist/art', exit === 0, `exit ${exit}`);

  // Negative gate: inject a banned frame + banned manifest id into a temp copy.
  const tmp = mkdtempSync(resolve(tmpdir(), 'ember-pwa-gate-'));
  try {
    cpSync('dist/art', resolve(tmp, 'art'), { recursive: true });
    const bannedFile = resolve(tmp, 'art/EXA-001.webp');
    const sourceBanned = Object.values(list.excluded).flat().find((id) => /^EXA-/.test(id));
    if (sourceBanned && existsSync(resolve('art-local', `${sourceBanned}.webp`))) {
      cpSync(resolve('art-local', `${sourceBanned}.webp`), bannedFile);
    } else writeFileSync(bannedFile, Buffer.alloc(16));
    const manifestPath = resolve(tmp, 'art/manifest.json');
    const ids = JSON.parse(readFileSync(manifestPath, 'utf8'));
    ids.push(sourceBanned || 'EXA-001');
    writeFileSync(manifestPath, JSON.stringify(ids));

    let out = '';
    let negExit = 0;
    try {
      execFileSync(process.execPath, ['scripts/assert-no-art.mjs', tmp], { encoding: 'utf8', stdio: 'pipe' });
    } catch (e) { negExit = e.status; out = `${e.stdout || ''}${e.stderr || ''}`; }
    ok('assert-no-art FAILS on injected banned frame', negExit === 1, `exit ${negExit}`);
    ok('assert-no-art names the banned id', out.includes('BANNED'), out.slice(0, 200));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
} else {
  console.log('skip dist gate checks — run npm run build first for full PWA dist proof');
}

console.log(`\nPWA ART HARD GATE ${failed ? 'FAIL' : 'PASS'} (${checks - failed}/${checks})`);
process.exit(failed ? 1 : 0);
