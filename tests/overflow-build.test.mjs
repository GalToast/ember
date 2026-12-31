/**
 * Overflow build/CI/PWA/Android regressions (100-bug audits, overflow lists).
 * Each block pins one item that was still real at 205feba; items already
 * fixed by fix200/fix300 are pinned in tests/build-gates.test.mjs.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`ok   ${name}`); }
  else { fail++; console.error(`FAIL ${name}${detail ? ` — ${detail}` : ''}`); }
};
const run = (args, opts = {}) => spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', ...opts });
const read = (f) => readFileSync(path.join(root, f), 'utf8');

// Documented npm commands exist; sharp declared; engines pinned.
{
  const pkg = JSON.parse(read('package.json'));
  for (const s of ['hooks:install', 'seed-art', 'lint:copy']) check(`npm script ${s} exists`, Boolean(pkg.scripts[s]));
  check('sharp is a declared devDependency (seed-art imports it)', Boolean(pkg.devDependencies.sharp));
  check('engines.node pinned (no silent node drift)', Boolean(pkg.engines?.node));
  const lock = JSON.parse(read('package-lock.json'));
  check('lock root agrees on sharp+engines',
    lock.packages[''].devDependencies.sharp === pkg.devDependencies.sharp &&
    lock.packages[''].engines?.node === pkg.engines.node);
}

// signing-verify: alias-scoped cert, keyPassword honoured, not Windows-only.
{
  const src = read('scripts/signing-verify.mjs');
  check('storeCert scopes keytool to -alias', src.includes("argv.push('-alias', keyAlias)"));
  check('keyPassword passed, not storePassword twice', src.includes('props.keyPassword || props.storePassword') && src.includes('releaseProps.keyPassword || releaseProps.storePassword'));
  check('apksigner/keytool names are platform-aware', src.includes("process.platform === 'win32' ? 'apksigner.bat' : 'apksigner'") && src.includes('keytool${EXE}'));
}

// preview: bad port rejected, --stop honest, CSS compared.
{
  const bad = run(['scripts/preview.mjs', '--port', 'abc']);
  check('preview --port abc exits 2 (no crash/no-op)', bad.status === 2, `${bad.status} ${bad.stderr}`);
  const stop = run(['scripts/preview.mjs', '--port', '49999', '--stop']);
  check('preview --stop on free port exits 0 saying so', stop.status === 0 && /nothing on :49999/.test(stop.stdout), `${stop.status} ${stop.stdout}${stop.stderr}`);
  const src = read('scripts/preview.mjs');
  check('preview compares served CSS to dist CSS', src.includes('servedCss !== want.css'));
  check('preview --stop failure exits nonzero', src.includes('process.exit((await stopOnPort()) ? 0 : 1)'));
  const action = read('.github/actions/preview-journeys/action.yml');
  check('preview-journeys verifies preview answered before journeys',
    action.includes('vite preview never answered') && action.includes('--strictPort'));
}

// disk-guard floor validation.
for (const v of ['-5', 'abc', '0']) {
  const r = run(['scripts/disk-guard.mjs'], { env: { ...process.env, DISK_FLOOR_GB: v } });
  check(`disk-guard DISK_FLOOR_GB=${v} refused`, r.status === 1 && /not a floor/.test(r.stderr), `${r.status} ${r.stderr}`);
}

// ports registry: shared env no longer self-collides; collisions/invalid throw.
{
  const imp = (env) => run(['-e', `import(${JSON.stringify(path.join(root, 'scripts/ports.mjs'))}).then(m=>console.log(m.GATED_PORT, m.SHOOT_PORT))`],
    { env: { ...process.env, ...env } });
  const shared = imp({ EMBER_JOURNEY_PORT: '4300' });
  check('EMBER_JOURNEY_PORT no longer collides gated/shoot', shared.status === 0 && shared.stdout.trim() === '4300 4180', shared.stdout + shared.stderr);
  const collide = imp({ EMBER_SHOOT_PORT: '4179' });
  check('canonical port collision throws', collide.status !== 0 && /must be distinct/.test(collide.stderr), collide.stderr);
  const invalid = imp({ PREVIEW_PORT: 'abc' });
  check('invalid port env throws', invalid.status !== 0 && /not a port/.test(invalid.stderr), invalid.stderr);
}

// check-suite-budgets honours --check-ledger.
{
  const dir = mkdtempSync(path.join(tmpdir(), 'ember-budgets-'));
  try {
    const bad = path.join(dir, 'bad.json');
    writeFileSync(bad, JSON.stringify({ suites: [{ name: 'x', measured_seconds: 5, proposed_budget_seconds: 99 }] }));
    const r = run(['scripts/check-suite-budgets.mjs', '--check-ledger', bad], { cwd: dir });
    check('--check-ledger reads the named ledger (bad one fails)', r.status === 1 && r.stderr.includes('x'), `${r.status} ${r.stderr}`);
    const unknown = run(['scripts/check-suite-budgets.mjs', '--nope']);
    check('unknown argument fails instead of being ignored', unknown.status === 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// install-git-hooks anchors to its own repo, not the caller's cwd repo.
{
  const dir = mkdtempSync(path.join(tmpdir(), 'ember-hooks-'));
  try {
    const a = path.join(dir, 'a'), b = path.join(dir, 'b');
    for (const repo of [a, b]) {
      mkdirSync(path.join(repo, 'scripts/git-hooks'), { recursive: true });
      spawnSync('git', ['init', '-q', repo]);
    }
    cpSync(path.join(root, 'scripts/install-git-hooks.mjs'), path.join(a, 'scripts/install-git-hooks.mjs'));
    writeFileSync(path.join(a, 'scripts/git-hooks/pre-push'), '#!/bin/sh\nexit 0\n');
    // Strip inherited GIT_CONFIG_* (some sandboxes inject core.hooksPath=/dev/null).
    const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_CONFIG')));
    const r = run([path.join(a, 'scripts/install-git-hooks.mjs')], { cwd: b, env: { ...cleanEnv, GIT_CONFIG_GLOBAL: path.join(dir, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1' } });
    check('hooks install into script repo when run from another repo',
      r.status === 0 && existsSync(path.join(a, '.git/hooks/pre-push')) && !existsSync(path.join(b, '.git/hooks/pre-push')),
      `${r.status} ${r.stdout}${r.stderr}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// build-apk-release: dry-run needs no toolchain; keystore path from properties.
{
  const src = read('scripts/build-apk-release.sh');
  check('keystore path parsed from storeFile', src.includes('STORE_FILE=$(sed'));
  const r = spawnSync('bash', ['scripts/build-apk-release.sh', '--dry-run'], { cwd: root, encoding: 'utf8' });
  check('build-apk --dry-run exits 0 without JDK/art/keystore', r.status === 0 && /dry-run/.test(r.stdout), `${r.status} ${r.stdout}${r.stderr}`);
}

// pre-push: fail-closed, judges pushed refs, dirty tree irrelevant.
{
  const dir = mkdtempSync(path.join(tmpdir(), 'ember-prepush-'));
  try {
    const git = (args, opts = {}) => spawnSync('git', args, { cwd: dir, encoding: 'utf8', ...opts });
    git(['init', '-q', '-b', 'main']);
    git(['config', 'user.email', 't@t']); git(['config', 'user.name', 't']);
    mkdirSync(path.join(dir, 'scripts'), { recursive: true });
    mkdirSync(path.join(dir, 'docs'), { recursive: true });
    writeFileSync(path.join(dir, 'scripts/count-registry.mjs'), 'console.log(JSON.stringify({tests:{unit:1},decks:{total:1}}));\n');
    writeFileSync(path.join(dir, 'scripts/check-status.mjs'), 'process.exit(0);\n');
    writeFileSync(path.join(dir, 'scripts/run-unit-tests.mjs'), 'process.exit(0);\n');
    writeFileSync(path.join(dir, 'docs/counts-registry.json'), JSON.stringify({ tests: { unit: 1 }, decks: { total: 1 } }));
    git(['add', '-A']); git(['commit', '-qm', 'one']);
    const sha = git(['rev-parse', 'HEAD']).stdout.trim();
    writeFileSync(path.join(dir, 'dirty.txt'), 'uncommitted\n');
    const hook = path.join(root, 'scripts/git-hooks/pre-push');
    const good = spawnSync('sh', [hook], { cwd: dir, encoding: 'utf8', input: `refs/heads/main ${sha} refs/heads/main ${'0'.repeat(40)}\n` });
    check('pre-push passes clean pushed commit despite dirty tree', good.status === 0, `${good.status} ${good.stdout}${good.stderr}`);
    const del = spawnSync('sh', [hook], { cwd: dir, encoding: 'utf8', input: `refs/heads/main ${'0'.repeat(40)} refs/heads/main ${sha}\n` });
    check('pre-push deletion ref is a no-op pass', del.status === 0, `${del.status} ${del.stdout}${del.stderr}`);
    // Break counts in a second commit; pushing THAT sha must block even
    // though HEAD then moves back to the good commit.
    writeFileSync(path.join(dir, 'docs/counts-registry.json'), JSON.stringify({ tests: { unit: 2 }, decks: { total: 1 } }));
    git(['add', '-A']); git(['commit', '-qm', 'bad counts']);
    const badSha = git(['rev-parse', 'HEAD']).stdout.trim();
    git(['reset', '-q', '--hard', sha]);
    const bad = spawnSync('sh', [hook], { cwd: dir, encoding: 'utf8', input: `refs/heads/x ${badSha} refs/heads/x ${'0'.repeat(40)}\n` });
    check('pre-push blocks bad pushed commit even when HEAD is good', bad.status === 1, `${bad.status} ${bad.stdout}${bad.stderr}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  const src = read('scripts/git-hooks/pre-push');
  check('pre-push has no fail-open exit 0 on missing script/repo', !/count-registry\.mjs \] \|\| exit 0/.test(src) && !/show-toplevel\)" \|\| exit 0/.test(src));
}

// isMain #-path: runner must actually run, not silently exit 0.
{
  const dir = mkdtempSync(path.join(tmpdir(), 'ember-#-'));
  try {
    mkdirSync(path.join(dir, 'scripts'), { recursive: true });
    cpSync(path.join(root, 'scripts/run-unit-tests.mjs'), path.join(dir, 'scripts/run-unit-tests.mjs'));
    const r = run([path.join(dir, 'scripts/run-unit-tests.mjs'), '--check'], { cwd: dir });
    check('run-unit-tests runs from #-path', /no orphan unit tests/.test(r.stdout), `${r.status} ${r.stdout}${r.stderr}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// FLAG_SECURE race: native default-on before WebView, JS always applies pref.
{
  const java = read('android/app/src/main/java/com/fredcouples/ember/MainActivity.java');
  check('FLAG_SECURE set natively before super.onCreate',
    java.indexOf('FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);\n    super.onCreate') > 0);
  check('main.ts always applies secure pref (explicit false clears native default)',
    read('src/main.ts').includes("setSecure(window.localStorage.getItem('ember.secure') === '1')"));
}

// Dead vite import gone; manifest/icon payload shrunk.
{
  check('vite.config has no dead pwa-art-allowlist import', !read('vite.config.ts').includes('computePwaArtAllowlist'));
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  let payload = 0;
  for (const icon of manifest.icons) payload += statSync(path.join(root, 'public', icon.src)).size;
  for (const shot of manifest.screenshots) {
    payload += statSync(path.join(root, 'public', shot.src)).size;
    check(`screenshot ${shot.src} exists as webp`, shot.type === 'image/webp' && existsSync(path.join(root, 'public', shot.src)));
  }
  check(`manifest icon+screenshot payload ${payload}B < 200KB (was ~1.36MB)`, payload < 200_000);
}

console.log(fail === 0 ? `\nOVERFLOW BUILD PASS (${pass} checks)` : `\nOVERFLOW BUILD FAIL (${fail}/${pass + fail})`);
process.exit(fail === 0 ? 0 : 1);
