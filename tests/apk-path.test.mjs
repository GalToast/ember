/**
 * Regression tests for the APK selector (`scripts/apk-path.mjs`) and the
 * "no APK" half of `scripts/verify-apk.mjs`.
 *
 * Why this exists: on 2026-11-09 the repo's own gate hard-coded
 * `apk/debug/app-debug.apk`, so it verified a *stale debug* artifact after a
 * release build and reported "missing index-xu-8vJth.js" on a valid release
 * APK. The installer and the verifier must resolve to the same file, and a
 * missing artifact must fail loudly — never print a green summary.
 *
 * Run: node tests/apk-path.test.mjs
 */
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

let pass = 0;
const fails = [];

function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name + (detail ? ` — ${detail}` : '')); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

function eq(name, got, want) {
  ok(name, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

// Run a script from a throwaway cwd so the artifact tree under test is ours.
function runIn(cwd, file, args = []) {
  try {
    const stdout = execFileSync(process.execPath, [file, ...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 30_000,
    });
    return { rc: 0, stdout, stderr: '' };
  } catch (err) {
    return {
      rc: typeof err.status === 'number' ? err.status : 1,
      stdout: err.stdout || '',
      stderr: err.stderr || String(err.message || err),
    };
  }
}

// Run a script and capture BOTH stdout and stderr on the success path.
function runCapture(cwd, file, args = []) {
  const r = spawnSync(process.execPath, [file, ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 30_000,
  });
  if (r.error) {
    return { rc: typeof r.status === 'number' ? r.status : 1, stdout: r.stdout || '', stderr: r.stderr || String(r.error.message || r.error) };
  }
  return { rc: typeof r.status === 'number' ? r.status : 1, stdout: r.stdout || '', stderr: r.stderr || '' };
}

// Minimal stored-entry ZIP writer: enough for verify-apk (local headers,
// central directory, EOCD). Used to build an archive whose central directory
// exceeds the old 66,000 B tail-scan window.
const CRC_TABLE = Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc32(buf){let c=0xffffffff;for(const b of buf)c=CRC_TABLE[(c^b)&0xff]^(c>>>8);return (c^0xffffffff)>>>0;}
function storedZip(entries) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt32LE(crc32(data), 14);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    local.push(lh, nameBuf, data);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt32LE(crc32(data), 16);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    central.push(ch, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cdBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cdBuf, eocd]);
}

const cases = {
  releaseOnly: {
    release: 'android/app/build/outputs/apk/release/app-release.apk',
    debug: null,
  },
  both: {
    release: 'android/app/build/outputs/apk/release/app-release.apk',
    debug: 'android/app/build/outputs/apk/debug/app-debug.apk',
  },
  debugOnly: {
    release: null,
    debug: 'android/app/build/outputs/apk/debug/app-debug.apk',
  },
};

function materialize(spec) {
  const dir = mkdtempSync(join(tmpdir(), 'ember-apkpath-'));
  mkdirSync(join(dir, 'scripts'), { recursive: true });
  copyFileSync(join(root, 'scripts', 'apk-path.mjs'), join(dir, 'scripts', 'apk-path.mjs'));
  copyFileSync(join(root, 'scripts', 'apk-path-lib.mjs'), join(dir, 'scripts', 'apk-path-lib.mjs'));
  for (const rel of ['release', 'debug']) {
    if (spec[rel]) {
      const file = join(dir, spec[rel]);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, 'not really an apk\n');
    }
  }
  return dir;
}

async function main() {
  // 1. Release present, debug absent → release path, --check green.
  {
    const dir = materialize(cases.releaseOnly);
    const out = runIn(dir, 'scripts/apk-path.mjs');
    eq('release-only: prints release path', out.stdout.trim(), join(dir, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'));
    eq('release-only: rc 0', out.rc, 0);
    const check = runIn(dir, 'scripts/apk-path.mjs', ['--check']);
    eq('release-only: --check rc 0', check.rc, 0);
    rmSync(dir, { recursive: true, force: true });
  }

  // 2. Both variants present → release wins even if debug is newer.
  {
    const dir = materialize(cases.both);
    const debugPath = join(dir, cases.both.debug);
    writeFileSync(debugPath, 'newer debug artifact\n');
    const out = runIn(dir, 'scripts/apk-path.mjs');
    eq('both: release wins over a newer debug',
      out.stdout.trim(), join(dir, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'));
    eq('both: rc 0', out.rc, 0);
    rmSync(dir, { recursive: true, force: true });
  }

  // 3. Only debug → debug path, --check green (fallback still usable).
  {
    const dir = materialize(cases.debugOnly);
    const out = runIn(dir, 'scripts/apk-path.mjs');
    eq('debug-only: prints debug path',
      out.stdout.trim(), join(dir, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'));
    eq('debug-only: rc 0', out.rc, 0);
    const check = runIn(dir, 'scripts/apk-path.mjs', ['--check']);
    eq('debug-only: --check rc 0', check.rc, 0);
    rmSync(dir, { recursive: true, force: true });
  }

  // 4. No variants → rc 1, and the message names the missing cause.
  {
    const dir = mkdtempSync(join(tmpdir(), 'ember-apkpath-'));
    mkdirSync(join(dir, 'scripts'), { recursive: true });
    copyFileSync(join(root, 'scripts', 'apk-path.mjs'), join(dir, 'scripts', 'apk-path.mjs'));
  copyFileSync(join(root, 'scripts', 'apk-path-lib.mjs'), join(dir, 'scripts', 'apk-path-lib.mjs'));
    const plain = runIn(dir, 'scripts/apk-path.mjs');
    eq('none: rc 0 without --check (non-asserting use)', plain.rc, 0);
    const check = runIn(dir, 'scripts/apk-path.mjs', ['--check']);
    eq('none: --check rc 1', check.rc, 1);
    ok('none: message names the build step',
      /no APK/.test(check.stderr), check.stderr.trim());
    rmSync(dir, { recursive: true, force: true });
  }

  // 5. The gate must fail when no APK exists, after dist/index.html is present.
  //    Position: a green summary with no artifact to inspect is a silent hole.
  {
    const dir = mkdtempSync(join(tmpdir(), 'ember-apkpath-'));
    mkdirSync(join(dir, 'scripts'), { recursive: true });
    copyFileSync(join(root, 'scripts', 'apk-path.mjs'), join(dir, 'scripts', 'apk-path.mjs'));
  copyFileSync(join(root, 'scripts', 'apk-path-lib.mjs'), join(dir, 'scripts', 'apk-path-lib.mjs'));
    copyFileSync(join(root, 'scripts', 'verify-apk.mjs'), join(dir, 'scripts', 'verify-apk.mjs'));
    mkdirSync(join(dir, 'dist'), { recursive: true });
    writeFileSync(join(dir, 'dist', 'index.html'),
      '<link rel="stylesheet" href="/assets/index-DZf2pR3U.css" />' +
      '<script type="module" src="/assets/index-xu-8vJth.js"></script>\n');
    const run = runIn(dir, 'scripts/verify-apk.mjs');
    eq('gate: no APK → exit 1', run.rc, 1);
    ok('gate: says there is no APK', /no APK/.test(run.stdout + run.stderr),
      (run.stdout + run.stderr).trim());
    rmSync(dir, { recursive: true, force: true });
  }

  // 6. Selector and gate must share ONE owner for artifact resolution.
  {
    const gate = readFileSync(join(root, 'scripts', 'verify-apk.mjs'), 'utf8');
    ok('gate: resolves the artifact through the shared lib',
      /from '\.\/apk-path-lib\.mjs'/.test(gate), 'no shared import found');
    const lib = readFileSync(join(root, 'scripts', 'apk-path-lib.mjs'), 'utf8');
    ok('lib: prefers release over debug',
      lib.indexOf('app-release.apk') < lib.indexOf('app-debug.apk'),
      'release not declared first');
    ok('lib: exports the resolver the gate imports',
      /export function apkPath\(/.test(lib), 'apkPath() not exported');
  }

  // Cwd-independence: verify-apk must read THIS tree's dist/ and APK even
  // when invoked from elsewhere. It used to walk the caller's cwd, printing
  // "no APK in android/app/build/outputs/apk/..." on a green release.
  // The decoy holds no android/ artifacts; only the script path is ours.
  {
    const dir = mkdtempSync(join(tmpdir(), 'ember-var-'));
    const decoy = mkdtempSync(join(tmpdir(), 'ember-var-decoy-'));
    mkdirSync(join(dir, 'scripts'), { recursive: true });
    mkdirSync(join(dir, 'android', 'app', 'src', 'main', 'assets', 'public', 'assets'), { recursive: true });
    try {
      copyFileSync(join(root, 'scripts', 'verify-apk.mjs'), join(dir, 'scripts', 'verify-apk.mjs'));
      copyFileSync(join(root, 'scripts', 'apk-path-lib.mjs'), join(dir, 'scripts', 'apk-path-lib.mjs'));
      mkdirSync(join(dir, 'dist', 'assets'), { recursive: true });
      writeFileSync(join(dir, 'dist', 'index.html'),
        '<link rel="stylesheet" href="/assets/index-BwBI-kAv.css" />' +
        '<script type="module" src="/assets/index-BAhKqkTU.js"></script>\n');
      // Staging mirrors what `cap sync` copies: the whole dist tree,
      // index.html included (completeness gate, bug #52).
      writeFileSync(join(dir, 'dist', 'assets', 'index-BAhKqkTU.js'), 'x');
      writeFileSync(join(dir, 'dist', 'assets', 'index-BwBI-kAv.css'), 'x');
      writeFileSync(join(dir, 'android', 'app', 'src', 'main', 'assets', 'public', 'index.html'),
        '<link rel="stylesheet" href="/assets/index-BwBI-kAv.css" />' +
        '<script type="module" src="/assets/index-BAhKqkTU.js"></script>\n');
      writeFileSync(join(dir, 'android', 'app', 'src', 'main', 'assets', 'public', 'assets', 'index-BAhKqkTU.js'), 'x');
      writeFileSync(join(dir, 'android', 'app', 'src', 'main', 'assets', 'public', 'assets', 'index-BwBI-kAv.css'), 'x');
      const st = runIn(decoy, join(dir, 'scripts', 'verify-apk.mjs'), ['--staging']);
      ok('--staging: rc 0 from an unrelated cwd with a valid dist tree', st.rc === 0,
        (st.stdout + st.stderr).slice(0, 160));
      ok('--staging: verdict names the fixture assets',
        /index-BAhKqkTU\.js: present/.test(st.stdout), st.stdout.slice(0, 160));
    } finally {
      rmSync(dir, { recursive: true, force: true });
      rmSync(decoy, { recursive: true, force: true });
    }
  }

  // 7. Large central directory: verify-apk must read the full CD via EOCD, not
  //    only the last 66,000 bytes. Measured 2026-12-20: the 900-art APK carries
  //    2,293 entries / 190,744 B CD; the tail-only scan missed index-*.js/css
  //    and reported a valid release APK as missing its bundle.
  {
    const dir = mkdtempSync(join(tmpdir(), 'ember-var-bigcd-'));
    try {
      mkdirSync(join(dir, 'scripts'), { recursive: true });
      mkdirSync(join(dir, 'dist', 'assets'), { recursive: true });
      const apkFile = join(dir, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
      mkdirSync(dirname(apkFile), { recursive: true });
      copyFileSync(join(root, 'scripts', 'verify-apk.mjs'), join(dir, 'scripts', 'verify-apk.mjs'));
      copyFileSync(join(root, 'scripts', 'apk-path-lib.mjs'), join(dir, 'scripts', 'apk-path-lib.mjs'));
      writeFileSync(join(dir, 'dist', 'index.html'),
        '<link rel="stylesheet" href="/assets/index-BigCd001.css" />' +
        '<script type="module" src="/assets/index-BigCd002.js"></script>\n');
      writeFileSync(join(dir, 'dist', 'assets', 'index-BigCd001.css'), 'x');
      writeFileSync(join(dir, 'dist', 'assets', 'index-BigCd002.js'), 'x');
      // postbuild provenance dotfile: aapt can never carry it into the APK,
      // so the gate must exempt it instead of failing every release build.
      writeFileSync(join(dir, 'dist', '.build-info.json'), '{}');
      // The index assets come FIRST in the archive, so their central-directory
      // entries sit far outside the last 66,000 bytes once the art set follows.
      const entries = [
        { name: 'assets/public/index.html', data: Buffer.from(
          '<link rel="stylesheet" href="/assets/index-BigCd001.css" />' +
          '<script type="module" src="/assets/index-BigCd002.js"></script>\n') },
        { name: 'assets/public/assets/index-BigCd001.css', data: Buffer.from('x') },
        { name: 'assets/public/assets/index-BigCd002.js', data: Buffer.from('x') },
      ];
      for (let i = 0; i < 1500; i++) {
        entries.push({ name: `assets/public/assets/art-${String(i).padStart(4, '0')}.webp`, data: Buffer.from('w') });
      }
      const cdBytes = entries.reduce((n, e) => n + 46 + Buffer.byteLength(e.name), 0);
      ok('big-CD fixture: central directory exceeds the old 66,000B tail window',
        cdBytes > 66_000, String(cdBytes));
      writeFileSync(apkFile, storedZip(entries));
      const run = runIn(dir, 'scripts/verify-apk.mjs');
      eq('big-CD: valid APK with a >66KB central directory → exit 0', run.rc, 0);
      ok('big-CD: verdict reports both index assets present in the APK',
        /index-BigCd001\.css: stored/.test(run.stdout) && /index-BigCd002\.js: stored/.test(run.stdout),
        (run.stdout + run.stderr).slice(0, 240));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  // 8. Cwd-independence regression: the CLI resolves the APK tree from its own
  //    location (import.meta.url), not from the caller's cwd, and prints an
  //    absolute path that is valid from anywhere. Measured 2026-12-21: running
  //    from another repo printed "no APK" (rc=1) on a green build.
  {
    const fixtureDir = mkdtempSync(join(tmpdir(), 'ember-apkpath-fixt-'));
    const outerCwd = mkdtempSync(join(tmpdir(), 'ember-outer-'));
    try {
      mkdirSync(join(fixtureDir, 'scripts'), { recursive: true });
      copyFileSync(join(root, 'scripts', 'apk-path.mjs'), join(fixtureDir, 'scripts', 'apk-path.mjs'));
      copyFileSync(join(root, 'scripts', 'apk-path-lib.mjs'), join(fixtureDir, 'scripts', 'apk-path-lib.mjs'));
      const releaseApk = join(fixtureDir, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
      const debugApk = join(fixtureDir, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
      mkdirSync(dirname(releaseApk), { recursive: true });
      writeFileSync(releaseApk, 'not really an apk\n');
      mkdirSync(dirname(debugApk), { recursive: true });
      writeFileSync(debugApk, 'not really an apk\n');
      const cli = join(fixtureDir, 'scripts', 'apk-path.mjs');

      // Release+debug: release wins and is printed as an absolute path rooted at the fixture.
      let out = runIn(outerCwd, cli);
      eq('cwd-outside release+debug: prints absolute release path from unrelated cwd',
        out.stdout.trim(), releaseApk);
      eq('cwd-outside release+debug: rc 0 from unrelated cwd', out.rc, 0);
      let check = runIn(outerCwd, cli, ['--check']);
      eq('cwd-outside release+debug: --check rc 0 from unrelated cwd', check.rc, 0);
      const cap = runCapture(outerCwd, cli, ['--check']);
      eq('cwd-outside release+debug: captured --check rc 0', cap.rc, 0);
      ok('cwd-outside release+debug: stderr note names the debug variant from an unrelated cwd',
        /also exists \(debug variant\)/.test(cap.stderr), cap.stderr.trim());
      ok('cwd-outside release+debug: note prints the absolute debug path',
        cap.stderr.includes(debugApk), cap.stderr.trim());

      // Debug-only: release absent, debug selected.
      rmSync(releaseApk);
      out = runIn(outerCwd, cli);
      eq('cwd-outside debug-only: prints absolute debug path from unrelated cwd',
        out.stdout.trim(), debugApk);
      eq('cwd-outside debug-only: rc 0 from unrelated cwd', out.rc, 0);
      check = runIn(outerCwd, cli, ['--check']);
      eq('cwd-outside debug-only: --check rc 0 from unrelated cwd', check.rc, 0);

      // No APK: --check must fail loudly from an unrelated cwd too.
      rmSync(debugApk);
      const none = runIn(outerCwd, cli);
      eq('cwd-outside no-APK: rc 0 without --check', none.rc, 0);
      check = runIn(outerCwd, cli, ['--check']);
      eq('cwd-outside no-APK: --check rc 1', check.rc, 1);
      ok('cwd-outside no-APK: message names the build step',
        /no APK/.test(check.stderr), check.stderr.trim());
    } finally {
      rmSync(fixtureDir, { recursive: true, force: true });
      rmSync(outerCwd, { recursive: true, force: true });
    }
  }

  // assert-apk-art: an APK-mode build from a tree with no art-local must fail
  // loud instead of silently shipping only the public spark/closer frames
  // (2026-12-30: clean S23 build clone, 1,609 staged frames missing in app).
  {
    const guard = join(root, 'scripts', 'assert-apk-art.mjs');
    const dir = mkdtempSync(join(tmpdir(), 'ember-artguard-'));
    const registry = join(dir, 'art-registry.json');
    writeFileSync(registry, JSON.stringify({ totals: { staged: 3 } }));
    const runGuard = (artDir, env = {}) => {
      const r = spawnSync(process.execPath, [guard, '--dir', artDir, '--registry', registry], {
        cwd: dir, encoding: 'utf8', timeout: 30_000,
        env: { ...process.env, EMBER_ALLOW_NO_ART: '', EMBER_REQUIRE_FULL_ART: '', ...env },
      });
      return { rc: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
    };
    try {
      const missing = runGuard(join(dir, 'no-such-art-local'));
      eq('art guard: missing art-local rc 1', missing.rc, 1);
      ok('art guard: missing art-local names the seed step', /seed-art/.test(missing.out), missing.out.trim());
      const emptyDir = join(dir, 'art-local');
      mkdirSync(emptyDir);
      eq('art guard: empty art-local rc 1', runGuard(emptyDir).rc, 1);
      eq('art guard: EMBER_ALLOW_NO_ART=1 rc 0', runGuard(emptyDir, { EMBER_ALLOW_NO_ART: '1' }).rc, 0);
      writeFileSync(join(emptyDir, 'EXA-001.webp'), 'x');
      const partial = runGuard(emptyDir);
      eq('art guard: partial set warns rc 0', partial.rc, 0);
      ok('art guard: partial set names the shortfall', /1\/3 staged/.test(partial.out), partial.out.trim());
      eq('art guard: partial + EMBER_REQUIRE_FULL_ART=1 rc 1',
        runGuard(emptyDir, { EMBER_REQUIRE_FULL_ART: '1' }).rc, 1);
      writeFileSync(join(emptyDir, 'EXA-002.webp'), 'x');
      writeFileSync(join(emptyDir, 'EXA-003.webp'), 'x');
      eq('art guard: full set rc 0', runGuard(emptyDir, { EMBER_REQUIRE_FULL_ART: '1' }).rc, 0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  console.log(`\n${pass} passed, ${fails.length} failed`);
  if (fails.length) {
    for (const f of fails) console.error('  ' + f);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
