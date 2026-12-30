/**
 * Build/CI/PWA gate wiring (100-bug audit lane A): the scripts workflows call
 * must exist, provenance writers must merge not clobber, verify-apk must
 * check completeness, gradle must not silently debug-sign / collide
 * versionCodes / copy art from the wrong root, and check-chunks must run
 * from a path containing '#'.
 */
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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


// ---------------------------------------------------------------------------
// fix200 lane G: bugs #81, #84-#94 (build/CI/Android)
// ---------------------------------------------------------------------------

// #84: every net suite + net journey runs somewhere, by discovery.
{
  const listed = run([path.join(root, 'scripts/run-rooms-tests.mjs'), '--list']);
  const onDisk = readdirSync(path.join(root, 'tests/net')).filter((f) => f.endsWith('.test.mjs')).sort();
  check('run-rooms-tests discovers every tests/net suite',
    listed.status === 0 && onDisk.every((f) => listed.stdout.includes(`tests/net/${f}`)),
    listed.stdout);
  for (const f of ['cascade-room', 'pulse-room', 'room-redaction-fuzz', 'room-reset', 'rooms.server']) {
    check(`formerly-orphaned ${f} suite is in the rooms run`, listed.stdout.includes(`tests/net/${f}.test.mjs`));
  }
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  check('test:rooms is the discovering runner, not a hardcoded chain',
    pkg.scripts['test:rooms'] === 'node scripts/run-rooms-tests.mjs');
  const qa = readFileSync(path.join(root, 'scripts/rooms-qa.mjs'), 'utf8');
  check('rooms-qa discovers net journeys (no hardcoded list)',
    /readdirSync\('tests\/net'\)/.test(qa) && !qa.includes("'tests/net/two-phones.journey.mjs'"));
}

// #85/#94: deploy env parity, master rooms gate, least-privilege, pins, timeouts.
{
  const deploy = readFileSync(path.join(root, '.github/workflows/deploy.yml'), 'utf8');
  const ci = readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8');
  check('deploy journeys build carries VITE_VAPID_PUBLIC (env parity with shipped)',
    /VITE_ROOMS_URL=http:\/\/127\.0\.0\.1:8891 VITE_VAPID_PUBLIC=/.test(deploy));
  check('deploy gates run test:rooms on master', deploy.includes('npm run test:rooms'));
  check('deploy asserts shipped art gate', deploy.includes('assert-no-art.mjs dist'));
  check('deploy smoke-serves the shipped bundle', deploy.includes('shipped bundle identity'));
  const topPerms = deploy.split('concurrency:')[0];
  check('deploy top-level permissions are read-only (no pages/id-token)',
    /permissions:\s*\n\s+contents: read\s*\n/.test(topPerms) && !topPerms.includes('pages: write'));
  check('journey job holds no deploy credentials',
    /journeys:[\s\S]*?permissions:\s*\n\s+contents: read\n/.test(deploy));
  for (const [name, yml] of [['deploy', deploy], ['ci', ci]]) {
    const uses = [...yml.matchAll(/uses:\s+([^\s#]+)/g)].map((m) => m[1])
      .filter((u) => !u.startsWith('./'));
    check(`${name}.yml actions pinned to full SHAs`,
      uses.length > 0 && uses.every((u) => /@[0-9a-f]{40}$/.test(u)), uses.join(','));
    const jobs = [...yml.matchAll(/runs-on:/g)].length;
    const timeouts = [...yml.matchAll(/timeout-minutes:/g)].length;
    check(`${name}.yml every job has a timeout`, timeouts >= jobs, `${timeouts} timeouts / ${jobs} jobs`);
  }
  const setupNode = readFileSync(path.join(root, '.github/actions/setup-node-ci/action.yml'), 'utf8');
  check('setup-node-ci action pinned to SHA', /setup-node@[0-9a-f]{40}/.test(setupNode));
}

// #91: Android CI + instrumented test package.
{
  const ci = readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8');
  check('ci has an android job running gradlew', /android:[\s\S]*gradlew testDebugUnitTest/.test(ci));
  check('ci runs instrumented tests on an emulator', ci.includes('connectedDebugAndroidTest'));
  const inst = readFileSync(path.join(root,
    'android/app/src/androidTest/java/com/fredcouples/ember/ExampleInstrumentedTest.java'), 'utf8');
  check('instrumented test asserts the real applicationId',
    inst.includes('package com.fredcouples.ember;') && inst.includes('"com.fredcouples.ember"')
    && !inst.includes('com.getcapacitor.app'));
}

// #90: allowDebugRelease value, not presence. #92: back state not static.
// #89: release script fail-fast + verified copy before READY.
{
  const gradle = readFileSync(path.join(root, 'android/app/build.gradle'), 'utf8');
  check('allowDebugRelease=false does not debug-sign (value checked)',
    gradle.includes("project.property('allowDebugRelease').toString().toBoolean()"));
  const main = readFileSync(path.join(root,
    'android/app/src/main/java/com/fredcouples/ember/MainActivity.java'), 'utf8');
  check('backReady/nightLive are instance state, reset in onCreate',
    !/static volatile boolean (backReady|nightLive)/.test(main)
    && /onCreate[\s\S]*?backReady = false;/.test(main)
    && /onDestroy[\s\S]*?backReady = false;/.test(main));
  const rel = readFileSync(path.join(root, 'scripts/build-apk-release.sh'), 'utf8');
  check('release script is set -euo pipefail', rel.includes('set -euo pipefail'));
  check('release script mkdir+cp are guarded, READY after sha verify',
    rel.includes('mkdir -p "$OUT" ||') && rel.includes('cp "$APK" "$DEST" ||')
    && rel.indexOf('DEST_SHA') < rel.indexOf('echo "APK READY'));
  const syntax = spawnSync('bash', ['-n', path.join(root, 'scripts/build-apk-release.sh')], { encoding: 'utf8' });
  check('release script parses (bash -n)', syntax.status === 0, syntax.stderr);
}

// #81: worktree-prune must not classify ignored secrets/art as clean.
{
  const dir = mkdtempSync(path.join(tmpdir(), 'ember-wtprune-'));
  try {
    const git = (args, cwd) => {
      const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
      if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
      return r.stdout.trim();
    };
    const main = path.join(dir, 'main');
    mkdirSync(main);
    git(['init', '-q', '-b', 'main'], main);
    git(['config', 'user.email', 't@t'], main);
    git(['config', 'user.name', 't'], main);
    writeFileSync(path.join(main, '.gitignore'), 'art-local/\nnode_modules/\n*.keystore\n');
    writeFileSync(path.join(main, 'f.txt'), 'x');
    git(['add', '.'], main);
    git(['commit', '-qm', 'init'], main);
    git(['init', '-q', '--bare', path.join(dir, 'remote.git')], dir);
    git(['remote', 'add', 'origin', path.join(dir, 'remote.git')], main);
    git(['push', '-q', 'origin', 'main'], main);
    const wt = path.join(dir, 'wt');
    git(['worktree', 'add', '-q', wt, 'HEAD'], main);
    const { classify, isSafe, ignoredBlockers } = await import(
      new URL('../scripts/worktree-prune.mjs', import.meta.url).href);

    mkdirSync(path.join(wt, 'art-local'));
    writeFileSync(path.join(wt, 'art-local', 'EXA-001.webp'), 'keeper');
    writeFileSync(path.join(wt, 'ember-release.keystore'), 'secret');
    const blocked = classify({ path: wt, head: git(['rev-parse', 'HEAD'], wt), locked: false }, main);
    check('ignored art/keystore block pruning by name',
      blocked.ignoredBlockers.some((b) => b.includes('art-local'))
      && blocked.ignoredBlockers.some((b) => b.includes('keystore'))
      && !isSafe(blocked, main), JSON.stringify(blocked));
    check('ignoredBlockers enumerates ignored paths', ignoredBlockers(wt).length >= 2);

    rmSync(path.join(wt, 'art-local'), { recursive: true, force: true });
    rmSync(path.join(wt, 'ember-release.keystore'), { force: true });
    mkdirSync(path.join(wt, 'node_modules'));
    writeFileSync(path.join(wt, 'node_modules', 'x.js'), 'x');
    const safe = classify({ path: wt, head: git(['rev-parse', 'HEAD'], wt), locked: false }, main);
    check('regenerable ignored (node_modules) does not block a remote-backed clean tree',
      safe.clean && safe.remoteBacked && isSafe(safe, main), JSON.stringify(safe));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// #86: verify-apk content hash — same-size stale must fail (staging + APK).
{
  const dir = mkdtempSync(path.join(tmpdir(), 'ember-verify-hash-'));
  try {
    mkdirSync(path.join(dir, 'dist/assets'), { recursive: true });
    writeFileSync(path.join(dir, 'dist/index.html'), '<script src="assets/index-abc.js"></script>');
    writeFileSync(path.join(dir, 'dist/assets/index-abc.js'), 'A'.repeat(64));
    const staging = path.join(dir, 'android/app/src/main/assets/public');
    cpSync(path.join(dir, 'dist'), staging, { recursive: true });
    const env = { ...process.env, EMBER_REPO_ROOT: dir };
    check('identical staging passes hash verify',
      run([path.join(root, 'scripts/verify-apk.mjs'), '--staging'], { env }).status === 0);
    writeFileSync(path.join(staging, 'assets/index-abc.js'), 'B'.repeat(64)); // same size
    const stale = run([path.join(root, 'scripts/verify-apk.mjs'), '--staging'], { env });
    check('same-size different-content staging FAILS',
      stale.status === 1 && /content mismatch/.test(stale.stderr), stale.stderr);

    // Minimal stored-entry zip as the APK.
    const crcTable = Array.from({ length: 256 }, (_, n) => {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      return c >>> 0;
    });
    const crc32 = (buf) => {
      let c = 0xffffffff;
      for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
      return (c ^ 0xffffffff) >>> 0;
    };
    const zip = (entries) => {
      const locals = []; const centrals = []; let off = 0;
      for (const { name, data } of entries) {
        const nameBuf = Buffer.from(name); const crc = crc32(data);
        const lh = Buffer.alloc(30);
        lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4);
        lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22);
        lh.writeUInt16LE(nameBuf.length, 26);
        locals.push(lh, nameBuf, data);
        const ch = Buffer.alloc(46);
        ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6);
        ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24);
        ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt32LE(off, 42);
        centrals.push(ch, nameBuf);
        off += 30 + nameBuf.length + data.length;
      }
      const cd = Buffer.concat(centrals);
      const eocd = Buffer.alloc(22);
      eocd.writeUInt32LE(0x06054b50, 0);
      eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
      eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(off, 16);
      return Buffer.concat([...locals, cd, eocd]);
    };
    const apkDir = path.join(dir, 'android/app/build/outputs/apk/release');
    mkdirSync(apkDir, { recursive: true });
    const apkEntries = (js) => [
      { name: 'assets/public/index.html', data: Buffer.from('<script src="assets/index-abc.js"></script>') },
      { name: 'assets/public/assets/index-abc.js', data: Buffer.from(js) },
    ];
    writeFileSync(path.join(apkDir, 'app-release.apk'), zip(apkEntries('B'.repeat(64))));
    const staleApk = run([path.join(root, 'scripts/verify-apk.mjs')], { env });
    check('same-size stale APK bundle FAILS hash verify',
      staleApk.status === 1 && /content mismatch/.test(staleApk.stderr), staleApk.stderr);
    writeFileSync(path.join(apkDir, 'app-release.apk'), zip(apkEntries('A'.repeat(64))));
    const goodApk = run([path.join(root, 'scripts/verify-apk.mjs')], { env });
    check('identical APK passes hash verify', goodApk.status === 0, goodApk.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// #87: preview provenance — built-dirty accepted after tree cleaned.
{
  const dir = mkdtempSync(path.join(tmpdir(), 'ember-preview-prov-'));
  const { createServer } = await import('node:http');
  const indexHtml = '<script src="assets/index-abc.js"></script>';
  const server = createServer((req, res) => { res.writeHead(200); res.end(indexHtml); });
  try {
    const git = (args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
    git(['init', '-q', '-b', 'main']);
    git(['config', 'user.email', 't@t']); git(['config', 'user.name', 't']);
    writeFileSync(path.join(dir, '.gitignore'), 'dist/\n');
    writeFileSync(path.join(dir, 'f.txt'), 'x');
    git(['add', '.']); git(['commit', '-qm', 'init']);
    const head = git(['rev-parse', '--short', 'HEAD']).stdout.trim();
    mkdirSync(path.join(dir, 'dist/assets'), { recursive: true });
    writeFileSync(path.join(dir, 'dist/index.html'), indexHtml);
    writeFileSync(path.join(dir, 'dist/assets/index-abc.js'), 'x');
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    // Async spawn: the fixture HTTP server lives in THIS process, so a
    // spawnSync would block its event loop and the fetch would time out.
    const preview = (extra = []) => new Promise((resolve) => {
      const child = spawn(process.execPath,
        [path.join(root, 'scripts/preview.mjs'), '--port', String(port), '--check', ...extra],
        { cwd: dir, encoding: 'utf8' });
      let stdout = ''; let stderr = '';
      child.stdout.on('data', (d) => { stdout += d; });
      child.stderr.on('data', (d) => { stderr += d; });
      child.on('close', (status) => resolve({ status, stdout, stderr }));
    });
    writeFileSync(path.join(dir, 'dist/.build-info.json'),
      JSON.stringify({ head, dirty: 3, js: 'index-abc.js' }));
    const dirtyBuilt = await preview();
    check('built-from-dirty dist rejected even with clean tree now',
      dirtyBuilt.status === 8 && /BUILT FROM A DIRTY TREE/.test(dirtyBuilt.stderr),
      `${dirtyBuilt.status} ${dirtyBuilt.stderr}`);
    check('--allow-dirty still overrides explicitly', (await preview(['--allow-dirty'])).status === 0);
    writeFileSync(path.join(dir, 'dist/.build-info.json'),
      JSON.stringify({ head, dirty: 0, js: 'index-abc.js' }));
    check('clean-built dist at HEAD is FRESH', (await preview()).status === 0);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

console.log(`\nbuild-gates: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
