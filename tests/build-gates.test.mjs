/**
 * Build/CI/PWA gate wiring (100-bug audit lane A): the scripts workflows call
 * must exist, provenance writers must merge not clobber, verify-apk must
 * check completeness, gradle must not silently debug-sign / collide
 * versionCodes / copy art from the wrong root, and check-chunks must run
 * from a path containing '#'.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0;
let fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`ok   ${name}`); }
  else { fail++; console.error(`FAIL ${name}${detail ? ` — ${detail}` : ''}`); }
};
const run = (args, opts = {}) => spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', ...opts });

// Every npm script the workflows invoke must exist (counts:check was missing
// and every master deploy died in the gates step).
{
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  for (const wf of ['ci.yml', 'deploy.yml']) {
    const yml = readFileSync(path.join(root, '.github/workflows', wf), 'utf8');
    for (const m of yml.matchAll(/npm run ([\w:-]+)/g)) {
      check(`${wf}: npm script '${m[1]}' exists`, Boolean(pkg.scripts[m[1]]));
    }
  }
  check('prebuild disk-guard wired', pkg.scripts.prebuild?.includes('disk-guard'));
  check('prebuild:apk disk-guard wired', pkg.scripts['prebuild:apk']?.includes('disk-guard'));
  check('postbuild:apk stamps SW + apk chunk budgets',
    pkg.scripts['postbuild:apk']?.includes('stamp-sw') && pkg.scripts['postbuild:apk']?.includes('check-chunks.mjs --apk'));
  const ci = readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8');
  check('ci runs test:rooms', ci.includes('npm run test:rooms'));
  check('ci art-journeys skip is not green', !/CARD_RC" -ne 3/.test(ci));
}

// Provenance merge: preview --record then write-build-info (postbuild order)
// must leave BOTH schemas in dist/.build-info.json.
{
  const dir = mkdtempSync(path.join(tmpdir(), 'ember-prov-'));
  try {
    mkdirSync(path.join(dir, 'dist/assets'), { recursive: true });
    writeFileSync(path.join(dir, 'dist/index.html'), '<script src="assets/index-abc.js"></script><link href="assets/index-abc.css">');
    writeFileSync(path.join(dir, 'dist/assets/index-abc.js'), 'x');
    const opts = { cwd: dir };
    check('preview --record exits 0', run([path.join(root, 'scripts/preview.mjs'), '--record'], opts).status === 0);
    check('write-build-info exits 0', run([path.join(root, 'scripts/write-build-info.mjs')], opts).status === 0);
    const info = JSON.parse(readFileSync(path.join(dir, 'dist/.build-info.json'), 'utf8'));
    check('merged provenance keeps preview fields', 'head' in info && 'dirty' in info && info.js === 'index-abc.js', JSON.stringify(info));
    check('merged provenance keeps build-info fields', 'commit' in info && 'entry' in info && 'asset_count' in info);
    // Reverse order too.
    check('preview --record again exits 0', run([path.join(root, 'scripts/preview.mjs'), '--record'], opts).status === 0);
    const info2 = JSON.parse(readFileSync(path.join(dir, 'dist/.build-info.json'), 'utf8'));
    check('reverse order keeps both schemas', 'commit' in info2 && 'head' in info2 && info2.js === 'index-abc.js');
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// verify-apk --staging completeness: entry-only staging must FAIL.
{
  const dir = mkdtempSync(path.join(tmpdir(), 'ember-verify-'));
  try {
    mkdirSync(path.join(dir, 'dist/assets'), { recursive: true });
    mkdirSync(path.join(dir, 'dist/art'), { recursive: true });
    writeFileSync(path.join(dir, 'dist/index.html'), '<script src="assets/index-abc.js"></script>');
    writeFileSync(path.join(dir, 'dist/assets/index-abc.js'), 'x'.repeat(10));
    writeFileSync(path.join(dir, 'dist/assets/chunk-def.js'), 'y'.repeat(10));
    writeFileSync(path.join(dir, 'dist/art/manifest.json'), '[]');
    const staging = path.join(dir, 'android/app/src/main/assets/public');
    mkdirSync(path.join(staging, 'assets'), { recursive: true });
    writeFileSync(path.join(staging, 'assets/index-abc.js'), 'x'.repeat(10));
    const env = { ...process.env, EMBER_REPO_ROOT: dir };
    const partial = run([path.join(root, 'scripts/verify-apk.mjs'), '--staging'], { env });
    check('entry-only staging FAILS completeness', partial.status === 1 && /missing dist file/.test(partial.stderr), partial.stderr);
    cpSync(path.join(dir, 'dist'), staging, { recursive: true });
    const full = run([path.join(root, 'scripts/verify-apk.mjs'), '--staging'], { env });
    check('complete staging passes', full.status === 0, full.stderr);
    writeFileSync(path.join(staging, 'assets/stale-old.js'), 'z');
    const stale = run([path.join(root, 'scripts/verify-apk.mjs'), '--staging'], { env });
    check('stale staging file FAILS', stale.status === 1 && /stale file/.test(stale.stderr), stale.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// Gradle pins: versionCode encoding, art root, no silent debug-sign.
{
  const gradle = readFileSync(path.join(root, 'android/app/build.gradle'), 'utf8');
  check('versionCode uses major*10000 (2.10.0 != 3.0.0)', /maj \* 10000 \+ min \* 100 \+ pat/.test(gradle));
  check('copyLocalArt reads repo-root art-local', gradle.includes("rootProject.file('../art-local')"));
  check('copyLocalArt is Sync (stale frames removed)', /task copyLocalArt\(type: Sync\)/.test(gradle));
  check('release without keystore fails loud', gradle.includes('refusing to silently debug-sign'));
  const rel = readFileSync(path.join(root, 'scripts/build-apk-release.sh'), 'utf8');
  check('release script runs signing-verify', rel.includes('signing-verify.mjs'));
}

// check-chunks isMain from a path containing '#' (was silent rc=0 no-op).
{
  const dir = mkdtempSync(path.join(tmpdir(), 'ember-#-'));
  try {
    mkdirSync(path.join(dir, 'scripts'), { recursive: true });
    cpSync(path.join(root, 'scripts/check-chunks.mjs'), path.join(dir, 'scripts/check-chunks.mjs'));
    const r = run([path.join(dir, 'scripts/check-chunks.mjs')], { cwd: dir });
    check('check-chunks runs (fails on missing dist) from #-path', r.status === 1 && /dist\/assets missing/.test(`${r.stdout}${r.stderr}`), `${r.status} ${r.stdout} ${r.stderr}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

console.log(`\nbuild-gates: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
