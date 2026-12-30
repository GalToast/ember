/**
 * seed-art shrink guard (2026-12-13 incident, made impossible).
 *
 * seed-art.mjs rmSyncs art-local/ before seeding. On 2026-12-13 a 7-file
 * EMBER_ART_SRC silently shrank the staged set 193 → 7. The guard refuses when
 * the source would write FEWER cards than art-local currently holds, unless
 * --allow-shrink is passed. These tests spawn the real script against temp dirs
 * with real (tiny) PNGs and the real sharp from this checkout.
 */
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

const sharp = (await import('sharp')).default;

async function makePng(path, color) {
  await sharp({ create: { width: 16, height: 16, channels: 3, background: color } })
    .png()
    .toFile(path);
}

const SCRIPT = new URL('../scripts/seed-art.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]):/, '$1:');

function run(cwd, src, extra = []) {
  return spawnSync(process.execPath, [SCRIPT, '--width', '64', ...extra], {
    cwd,
    env: { ...process.env, EMBER_ART_SRC: src },
    encoding: 'utf8',
  });
}

function fixture(existingWebps, sourceCards) {
  const root = mkdtempSync(join(tmpdir(), 'seedart-'));
  const src = join(root, 'src');
  const out = join(root, 'art-local');
  mkdirSync(src);
  mkdirSync(out);
  for (let i = 0; i < existingWebps; i++) writeFileSync(join(out, `EXA-${100 + i}.webp`), 'old');
  return { root, src, out, sourceCards };
}

const reportOf = (out) => {
  try { return JSON.parse(readFileSync(join(out, '.seed-report.json'), 'utf8')); }
  catch { return null; }
};

// ---- 1. shrink is refused, and nothing is touched ----
{
  const f = fixture(3, 2);
  for (const [i, id] of ['EXB-001', 'EXB-002'].entries()) await makePng(join(f.src, `${id}.png`), i ? 'red' : 'blue');
  const r = run(f.root, f.src);
  ok('shrink exits non-zero', r.status === 1, `status=${r.status}`);
  ok('shrink error names the guard', /refus|shrink|fewer/i.test(r.stderr), r.stderr.trim().slice(0, 120));
  ok('shrink leaves existing art untouched', ['EXA-100.webp', 'EXA-101.webp', 'EXA-102.webp'].every((n) => readdirSync(f.out).includes(n)), readdirSync(f.out).join(','));
}

// ---- 2. --allow-shrink proceeds ----
{
  const f = fixture(3, 2);
  for (const [i, id] of ['EXB-001', 'EXB-002'].entries()) await makePng(join(f.src, `${id}.png`), i ? 'red' : 'blue');
  const r = run(f.root, f.src, ['--allow-shrink']);
  ok('--allow-shrink exits 0', r.status === 0, (r.stderr || '').trim().slice(0, 120));
  ok('--allow-shrink writes the smaller set', readdirSync(f.out).filter((x) => x.endsWith('.webp')).length === 2, `${readdirSync(f.out).length} entries`);
}

// ---- 3. growth (or equal size) unaffected ----
{
  const f = fixture(1, 3);
  for (const [i, id] of ['EXB-001', 'EXB-002', 'EXB-003'].entries()) await makePng(join(f.src, `${id}.png`), ['blue', 'red', 'green'][i]);
  const r = run(f.root, f.src);
  ok('growth exits 0', r.status === 0, (r.stderr || '').trim().slice(0, 120));
  ok('growth writes all cards', readdirSync(f.out).filter((x) => x.endsWith('.webp')).length === 3, `${readdirSync(f.out).length} entries`);
}

// ---- 4. inferno keepers (staged + comfy shape) are recognised ----
{
  const f = fixture(0, 2);
  await makePng(join(f.src, 'inferno-001.png'), 'blue');
  await makePng(join(f.src, 'batch7_inferno-002_s7247_00001_.png'), 'red');
  const r = run(f.root, f.src);
  ok('inferno keepers exit 0', r.status === 0, (r.stderr || '').trim().slice(0, 120));
  ok('staged inferno-001 -> art-local/inferno-001.webp', readdirSync(f.out).includes('inferno-001.webp'), readdirSync(f.out).join(','));
  ok('comfy batch7_inferno-002 -> art-local/inferno-002.webp', readdirSync(f.out).includes('inferno-002.webp'), readdirSync(f.out).join(','));
  const rep = reportOf(f.out);
  const cards = (rep && rep.written) || [];
  ok('seed report lists inferno-001 and inferno-002', cards.map((w) => w.card).includes('inferno-001') && cards.map((w) => w.card).includes('inferno-002'), JSON.stringify(cards));
}

// ---- 5. mixed set: classic id + inferno id ----
{
  const f = fixture(0, 2);
  await makePng(join(f.src, 'EXB-001.png'), 'blue');
  await makePng(join(f.src, 'inferno-001.png'), 'red');
  const r = run(f.root, f.src);
  ok('mixed set exits 0', r.status === 0, (r.stderr || '').trim().slice(0, 120));
  const files = readdirSync(f.out);
  ok('mixed set writes EXB-001.webp', files.includes('EXB-001.webp'), files.join(','));
  ok('mixed set writes inferno-001.webp', files.includes('inferno-001.webp'), files.join(','));
}

// ---- 6. non-canonical id shapes are rejected (falsification) ----
{
  const f = fixture(0, 3);
  await makePng(join(f.src, 'EXB-001.png'), 'blue');
  await makePng(join(f.src, 'inferno-0001.png'), 'red');
  await makePng(join(f.src, 'INFERNO-001.png'), 'green');
  const r = run(f.root, f.src);
  ok('non-canonical ids exit 0 (they are ignored, not fatal)', r.status === 0, (r.stderr || '').trim().slice(0, 120));
  const files = readdirSync(f.out);
  ok('non-canonical ids produce no output file', !files.includes('inferno-0001.webp') && !files.includes('INFERNO-001.webp'), files.join(','));
  ok('valid EXB-001 still written', files.includes('EXB-001.webp'), files.join(','));
  const rep = reportOf(f.out);
  ok('inferno-0001.png and INFERNO-001.png listed as unrecognised', rep && rep.unrecognised.includes('inferno-0001.png') && rep.unrecognised.includes('INFERNO-001.png'), JSON.stringify(rep && rep.unrecognised));
}

// ---- 7. corrupt source frame: existing art-local untouched (#82) ----
// The old code rmSync'd art-local/ BEFORE sharp ran, so one corrupt frame
// destroyed the staged set and left a partial one.
{
  const f = fixture(2, 2);
  await makePng(join(f.src, 'EXB-001.png'), 'blue');
  writeFileSync(join(f.src, 'EXB-002.png'), 'not a png at all');
  const before = readdirSync(f.out).sort().map((n) => [n, readFileSync(join(f.out, n), 'utf8')]);
  const r = run(f.root, f.src, ['--allow-shrink']);
  ok('corrupt source exits non-zero', r.status === 1, `status=${r.status} ${r.stderr}`);
  const after = readdirSync(f.out).sort().map((n) => [n, readFileSync(join(f.out, n), 'utf8')]);
  ok('corrupt source leaves existing art byte-for-byte intact', JSON.stringify(after) === JSON.stringify(before),
    JSON.stringify(after));
  ok('no staging/backup litter left behind',
    readdirSync(f.root).every((n) => !n.includes('seed-staging') && !n.includes('seed-backup')),
    readdirSync(f.root).join(','));
}

console.log(failed ? `\nSEED-ART GUARD FAIL (${failed})` : '\nSEED-ART GUARD PASS');
process.exit(failed ? 1 : 0);
