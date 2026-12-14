/**
 * seed-art shrink guard (2026-12-13 incident, made impossible).
 *
 * seed-art.mjs rmSyncs art-local/ before seeding. On 2026-12-13 a 7-file
 * EMBER_ART_SRC silently shrank the staged set 193 → 7. The guard refuses when
 * the source would write FEWER cards than art-local currently holds, unless
 * --allow-shrink is passed. These tests spawn the real script against temp dirs
 * with real (tiny) PNGs and the real sharp from this checkout.
 */
import { mkdtempSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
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

console.log(failed ? `\nSEED-ART GUARD FAIL (${failed})` : '\nSEED-ART GUARD PASS');
process.exit(failed ? 1 : 0);
