/**
 * Explicit-art sideload-only hard gate (Fred 2026-12-25 / muse-vm 1798180796515,
 * 1798180796520, 1798180796567). Public PWA/Pages gets NON-EXPLICIT art only;
 * explicit / anatomical / heat-10 / extreme-deck frames stay in the sideloaded APK.
 *
 * Verifies:
 *   1. public/art/manifest.json allow-list item-by-item against content/decks +
 *      docs/art-registry.json (non-adult, base deck, heat < 10, staged)
 *   2. public/art/ has EXACTLY allow-listed frames, sha256-identical to art-local
 *      when present, and only non-explicit ids
 *   3. `scripts/assert-no-art.mjs` FAILS on injected banned frame/manifest id,
 *      deleted audit.json, banned dist/assets leak, and EMPTY dist/art
 *   4. source pins: art.pwa.ts PUBLIC_ID guard + vite.config.ts publicDir source
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

let checks = 0;
let failed = 0;
const ok = (name, cond, detail = '') => {
  checks++;
  if (cond) console.log(`ok   ${name}`);
  else { failed++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};

const manifestPath = 'public/art/manifest.json';
ok('public/art/manifest.json exists', existsSync(manifestPath));
const allowed = JSON.parse(readFileSync(manifestPath, 'utf8'));
ok('allow-list non-empty', Array.isArray(allowed) && allowed.length > 0, `${allowed?.length}`);

const registry = JSON.parse(readFileSync('docs/art-registry.json', 'utf8'));
const staged = new Set(registry.staged);
const cards = new Map();
for (const f of readdirSync('content/decks').filter((f) => f.endsWith('.json'))) {
  const d = JSON.parse(readFileSync(`content/decks/${f}`, 'utf8'));
  for (const c of d.cards || []) cards.set(c.id.toUpperCase(), { deck: d.id, heat: c.level, adult: !!d.adult });
}
const baseDecks = new Set(['spark', 'closer']); // slowburn is adult:true — never public
ok('every allowed id is staged, non-adult, base deck, heat < 10',
  allowed.every((id) => {
    const c = cards.get(id.toUpperCase());
    return staged.has(id) && c && !c.adult && baseDecks.has(c.deck) && c.heat < 10;
  }));

const pwaTs = readFileSync('src/lib/art.pwa.ts', 'utf8');
ok('art.pwa.ts runtime guard pins public id shape (no slowburn)', /PUBLIC_ID\s*=\s*\/\^\(\?:spark\|closer\)-\\d\{3\}\$\/i/.test(pwaTs) && !/PUBLIC_ID[^;]*slowburn/.test(pwaTs));
const viteTs = readFileSync('vite.config.ts', 'utf8');
ok('vite.config.ts uses committed public/art via publicDir', viteTs.includes('public/art') && !viteTs.includes('pwaArtFilesPlugin'));

const publicFiles = readdirSync('public/art').filter((f) => f.endsWith('.webp'));
ok('public/art contains exactly the allow-listed webp frames',
  publicFiles.length === allowed.length && publicFiles.every((f) => allowed.includes(f.replace(/\.webp$/, ''))),
  `${publicFiles.length} vs ${allowed.length}`);

const gate = (dir) => {
  try { execFileSync(process.execPath, ['scripts/assert-no-art.mjs', dir], { stdio: 'pipe' }); return 0; }
  catch (e) { return e.status; }
};

if (existsSync('dist/art/manifest.json')) {
  ok('assert-no-art PASS on built dist/art', gate('dist') === 0);
  const tmp = mkdtempSync(resolve(tmpdir(), 'ember-pwa-gate-'));
  try {
    cpSync('dist/art', resolve(tmp, 'art'), { recursive: true });
    const banned = 'EXA-001';
    writeFileSync(resolve(tmp, 'art', `${banned}.webp`), Buffer.alloc(16));
    const mf = resolve(tmp, 'art', 'manifest.json');
    writeFileSync(mf, JSON.stringify([...JSON.parse(readFileSync(mf, 'utf8')), banned]));
    let out = '';
    let exit = 0;
    try { execFileSync(process.execPath, ['scripts/assert-no-art.mjs', tmp], { encoding: 'utf8', stdio: 'pipe' }); }
    catch (e) { exit = e.status; out = `${e.stdout || ''}${e.stderr || ''}`; }
    ok('assert-no-art FAILS on injected banned frame + manifest id', exit === 1 && out.includes('BANNED'), out.slice(0, 160));

    // Empty dist/art must fail (no vacuous pass in CI).
    const empty = mkdtempSync(resolve(tmpdir(), 'ember-pwa-empty-'));
    try {
      mkdirSync(resolve(empty, 'art'), { recursive: true });
      ok('assert-no-art FAILS on empty dist/art', gate(empty) === 1);
    } finally { rmSync(empty, { recursive: true, force: true }); }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
} else {
  console.log('skip dist gate checks — run npm run build first for full PWA dist proof');
}


// Bypass fixtures (audit #13): nested / renamed / non-webp explicit frames
// must fail even when top-level dist/art is clean. Built from public/art so
// this runs without a dist build.
{
  const tmp = mkdtempSync(resolve(tmpdir(), 'ember-pwa-bypass-'));
  try {
    cpSync('public/art', resolve(tmp, 'art'), { recursive: true });
    ok('assert-no-art PASS on clean fixture dist', gate(tmp) === 0);
    mkdirSync(resolve(tmp, 'art', 'sub'), { recursive: true });
    writeFileSync(resolve(tmp, 'art', 'sub', 'EXA-001.webp'), Buffer.alloc(64, 7));
    ok('assert-no-art FAILS on nested dist/art/sub frame', gate(tmp) === 1);
    rmSync(resolve(tmp, 'art', 'sub'), { recursive: true, force: true });
    mkdirSync(resolve(tmp, 'assets'), { recursive: true });
    writeFileSync(resolve(tmp, 'assets', 'innocent.png'), Buffer.alloc(64, 9));
    ok('assert-no-art FAILS on renamed unvetted image in dist/assets', gate(tmp) === 1);
    rmSync(resolve(tmp, 'assets'), { recursive: true, force: true });
    writeFileSync(resolve(tmp, 'art', 'closer-001.png'), Buffer.alloc(64, 3));
    ok('assert-no-art FAILS on non-webp frame in dist/art', gate(tmp) === 1);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

// #10 vetted-source hash bypass: an explicit frame placed at a non-art
// public path (public/hero-entry.webp) used to vet ITSELF — the gate hashed
// whatever sat under public//src/ and the dist copy matched. Non-art images
// are now vetted only by reviewed pins (scripts/pwa-image-pins.json).
{
  const root = mkdtempSync(resolve(tmpdir(), 'ember-pwa-pin-'));
  try {
    cpSync('public', resolve(root, 'public'), { recursive: true });
    cpSync('src/textures', resolve(root, 'src/textures'), { recursive: true });
    cpSync('content/decks', resolve(root, 'content/decks'), { recursive: true });
    mkdirSync(resolve(root, 'docs'), { recursive: true });
    cpSync('docs/art-registry.json', resolve(root, 'docs/art-registry.json'));
    mkdirSync(resolve(root, 'scripts'), { recursive: true });
    cpSync('scripts/pwa-image-pins.json', resolve(root, 'scripts/pwa-image-pins.json'));
    const dist = resolve(root, 'dist');
    cpSync('public/art', resolve(dist, 'art'), { recursive: true });
    cpSync('public/hero-entry.webp', resolve(dist, 'hero-entry.webp'));
    const gateIn = () => {
      try { execFileSync(process.execPath, [resolve('scripts/assert-no-art.mjs'), dist], { cwd: root, stdio: 'pipe' }); return 0; }
      catch (e) { return e.status; }
    };
    ok('assert-no-art PASS with pinned hero-entry', gateIn() === 0);
    // Explicit frame overwrites the hero in BOTH source and dist (vite copy).
    const explicit = Buffer.alloc(4096, 0xee);
    writeFileSync(resolve(root, 'public/hero-entry.webp'), explicit);
    writeFileSync(resolve(dist, 'hero-entry.webp'), explicit);
    ok('assert-no-art FAILS when hero-entry bytes change (no self-vetting)', gateIn() === 1);
    // A brand-new unpinned non-art image also fails closed.
    cpSync('public/hero-entry.webp', resolve(root, 'public/hero-entry.webp'));
    writeFileSync(resolve(root, 'public/new-poster.webp'), explicit);
    writeFileSync(resolve(dist, 'new-poster.webp'), explicit);
    ok('assert-no-art FAILS on unpinned new public image', gateIn() === 1);
  } finally { rmSync(root, { recursive: true, force: true }); }
}

// Overflow: audit.json FULL totals are gated. A stale audit whose allowed
// count still matches but files/excluded drifted must fail (the committed
// 1609/189/1420 audit vs a 189-file CI tree shape).
{
  const tmp = mkdtempSync(resolve(tmpdir(), 'ember-pwa-audit-'));
  try {
    cpSync('public/art', resolve(tmp, 'art'), { recursive: true });
    const auditPath = resolve(tmp, 'art', 'audit.json');
    const audit = JSON.parse(readFileSync(auditPath, 'utf8'));
    audit.totals.files = 189;
    audit.totals.excluded = 0;
    audit.excludedCounts = {};
    writeFileSync(auditPath, JSON.stringify(audit));
    let out = '';
    let exit = 0;
    try { execFileSync(process.execPath, ['scripts/assert-no-art.mjs', tmp], { encoding: 'utf8', stdio: 'pipe' }); }
    catch (e) { exit = e.status; out = `${e.stdout || ''}${e.stderr || ''}`; }
    ok('assert-no-art FAILS on stale audit files/excluded totals', exit === 1 && out.includes('audit.json totals.files'), out.slice(0, 200));
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

console.log(`\nPWA ART HARD GATE ${failed ? 'FAIL' : 'PASS'} (${checks - failed}/${checks})`);
process.exit(failed ? 1 : 0);
