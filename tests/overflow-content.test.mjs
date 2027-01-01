/**
 * Overflow content/art/scripts regressions (100-bug audits 2026-12-30,
 * overflow sections). Items already fixed by fix200/fix300 are pinned by
 * their own suites; this file covers the ones that were still live at
 * 205feba:
 *   - PWA runtime guard admitted slowburn (adult deck) ids
 *   - art-registry shrink guard was length-only (same-length orphan swap)
 *   - lint-art failed every plate on the xmlns namespace string, and
 *     lint:art pointed at a nonexistent dir (checked nothing real)
 *   - art_spec strings had no validator at all
 *   - 352KB unreferenced deck-face files + duplicate plate-custom shipped
 *   - deck blurb shipped dead (schema denies it, no consumer)
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { auditSpecs, SPEC_GAP_BASELINE } from '../scripts/lint-art-spec.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else { failed++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};
const run = (args, opts = {}) => {
  const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', ...opts });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
};

// ---- PWA runtime guard: spark/closer only, never slowburn ----
{
  const src = readFileSync(path.join(ROOT, 'src/lib/art.pwa.ts'), 'utf8');
  const m = src.match(/const PUBLIC_ID = (\/[^;\n]+\/[a-z]*);/);
  ok('art.pwa PUBLIC_ID found', !!m);
  const re = m ? eval(m[1]) : /$^/;
  ok('guard admits spark/closer', re.test('spark-001') && re.test('closer-100'));
  ok('guard rejects slowburn (adult, consent-gated)', !re.test('slowburn-001'));
  ok('guard rejects afterdark/extreme shapes', !re.test('afterdark-001') && !re.test('EXA-001'));
}

// ---- registry shrink guard: identity, not length ----
{
  const root = mkdtempSync(path.join(tmpdir(), 'overflow-registry-'));
  try {
    mkdirSync(path.join(root, 'content/decks'), { recursive: true });
    mkdirSync(path.join(root, 'docs'), { recursive: true });
    mkdirSync(path.join(root, 'art-local'), { recursive: true });
    writeFileSync(path.join(root, 'content/decks/spark.json'), JSON.stringify({
      id: 'spark', adult: false, cards: [{ id: 'spark-001' }, { id: 'spark-002' }],
    }));
    const prior = JSON.stringify({
      totals: { staged: 2, corpus: 0 }, staged: ['spark-001', 'spark-002'], corpus: [],
    });
    writeFileSync(path.join(root, 'docs/art-registry.json'), prior);
    // Same length, wrong ids: the orphan swap that used to pass.
    writeFileSync(path.join(root, 'art-local/ZZZ-999.webp'), 'x');
    writeFileSync(path.join(root, 'art-local/ZZZ-998.webp'), 'x');
    const r = run([path.join(ROOT, 'scripts/build-art-registry.mjs')], {
      cwd: root, env: { ...process.env, ART_CORPUS_SRC: path.join(root, 'no-corpus') },
    });
    ok('same-length orphan swap refuses', r.code === 1 && /loses 2 prior id/.test(r.out), r.out.slice(0, 240));
    ok('registry untouched after refusal',
      readFileSync(path.join(root, 'docs/art-registry.json'), 'utf8') === prior);
  } finally { rmSync(root, { recursive: true, force: true }); }
}

// ---- lint-art: xmlns is not an external reference; plates pass contract ----
{
  const dir = mkdtempSync(path.join(tmpdir(), 'overflow-lint-art-'));
  try {
    const f = path.join(dir, 'plate.svg');
    writeFileSync(f, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" aria-hidden="true"><path d="M0 0h10v10H0z"/></svg>');
    const r = run([path.join(ROOT, 'scripts/lint-art.mjs'), f]);
    ok('xmlns namespace is not an external reference', r.code === 0, r.out.slice(0, 200));
    const ext = path.join(dir, 'ext.svg');
    writeFileSync(ext, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" aria-hidden="true"><image href="https://example.com/x.png"/></svg>');
    const r2 = run([path.join(ROOT, 'scripts/lint-art.mjs'), ext]);
    ok('real external reference still fails', r2.code === 1 && /external reference/.test(r2.out), r2.out.slice(0, 200));
  } finally { rmSync(dir, { recursive: true, force: true }); }
  const plates = run([path.join(ROOT, 'scripts/lint-art.mjs'), '--dir', 'public/deck-faces', '--max-elements', '600']);
  ok('all shipped plates pass the art contract', plates.code === 0 && /24 scene\(s\) checked/.test(plates.out),
    plates.out.slice(-240));
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  ok('lint:art points at real targets (plates + specs)',
    pkg.scripts['lint:art'].includes('public/deck-faces') && pkg.scripts['lint:art'].includes('lint-art-spec'),
    pkg.scripts['lint:art']);
}

// ---- art_spec validator ----
{
  const good = { id: 'spark-001', art_spec: 'SVG viewBox 0 0 200 120: two silhouettes; @keyframes x 2s; no readable words' };
  const a = auditSpecs([good]);
  ok('complete spec: no errors, no gaps', a.errors.length === 0 && Object.values(a.gaps).every((n) => n === 0),
    JSON.stringify(a));
  const b = auditSpecs([
    good,
    { id: 'spark-002', art_spec: '' },
    { id: 'spark-003', art_spec: 'SVG viewBox 0 0 200 120: scene {best line}' },
    { id: 'spark-004', art_spec: good.art_spec },
  ]);
  ok('empty/placeholder/duplicate specs fail',
    b.errors.some((e) => e.includes('missing or empty'))
    && b.errors.some((e) => e.includes('placeholder'))
    && b.errors.some((e) => e.includes('duplicate')), JSON.stringify(b.errors));
  const cli = run([path.join(ROOT, 'scripts/lint-art-spec.mjs')]);
  ok('corpus specs pass with ratcheted legacy gaps', cli.code === 0, cli.out.slice(0, 240));
  ok('gap baseline is the measured 283/20/1480',
    SPEC_GAP_BASELINE.noKeyframes === 283 && SPEC_GAP_BASELINE.noViewBox === 20
    && SPEC_GAP_BASELINE.noNoTextClause === 1480, JSON.stringify(SPEC_GAP_BASELINE));
}

// ---- deck-faces inventory: exactly the 24 referenced plates ----
{
  const files = readdirSync(path.join(ROOT, 'public/deck-faces')).sort();
  const decks = ['afterdark', 'closer', 'curious', 'extreme', 'inferno', 'mindfuck', 'slowburn', 'spark'];
  const want = decks.flatMap((d) => ['h2', 'h6', 'h9'].map((t) => `plate-${d}-${t}.svg`)).sort();
  ok('public/deck-faces ships only referenced plates (no unreferenced/duplicate files)',
    JSON.stringify(files) === JSON.stringify(want), files.join(','));
  const pins = JSON.parse(readFileSync(path.join(ROOT, 'scripts/pwa-image-pins.json'), 'utf8'));
  ok('no stale pins for deleted deck-face files',
    !Object.keys(pins).some((k) => /authored-curious|plate-custom|deck-faces\/.*\.webp/.test(k)),
    Object.keys(pins).filter((k) => k.includes('deck-faces')).join(','));
}

// ---- deck blurb + art_spec stripped at build ----
{
  const vite = readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
  ok('vite strip plugin deletes art_spec and deck blurb',
    vite.includes('delete card.art_spec') && vite.includes('delete deck.blurb'));
}

console.log(failed ? `\nOVERFLOW-CONTENT FAIL (${failed})` : '\nOVERFLOW-CONTENT PASS');
process.exit(failed ? 1 : 0);
