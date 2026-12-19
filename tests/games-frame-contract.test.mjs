/**
 * Ember games-frame contract — the invariants this UI slice must not break.
 * Run: node --experimental-strip-types --no-warnings tests/games-frame-contract.test.mjs
 *
 * Why a unit test and not only the browser audit: the browser audit proves ONE build
 * on TWO viewports, and it needs a preview server. This file proves the parts that must
 * stay true no matter what: the roster is still the content file's roster, the ember
 * thread is still ONE signature (the same geometry and the same token gradient in all
 * four surfaces), reduced motion still has a static fallback, and no new accent colour
 * has been invented anywhere in the slice.
 */

import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

let failed = 0;
const check = (name, fn) => {
  try {
    fn();
    console.log('ok   ' + name);
  } catch (e) {
    failed++;
    console.log('FAIL ' + name + ' — ' + (e && e.message));
  }
};

const read = (p) => readFileSync(p, 'utf8');
const SURFACES = {
  GamesHub: 'src/components/GamesHub.svelte',
  Closer: 'src/components/Closer.svelte',
  Wheel: 'src/components/Wheel.svelte',
  Shoot: 'src/components/Shoot.svelte',
};
const files = Object.fromEntries(Object.entries(SURFACES).map(([k, p]) => [k, read(p)]));
const appCss = read('src/app.css');

// ---- 1. the roster --------------------------------------------------------
// The hub renders GAME_LIST, which closer.ts derives from content/games.json. The
// roster is the one thing this slice may never reshape: the count and the ids must
// still come from the content file, not from a copy in a component.
const json = JSON.parse(read('content/games.json'));
const jsonGames = json.games ?? json;

const { GAME_LIST } = await import('../src/lib/closer.ts');

check('the roster is the content file\'s roster (same count)', () => {
  assert.equal(GAME_LIST.length, jsonGames.length, `GAME_LIST ${GAME_LIST.length} vs content ${jsonGames.length}`);
});

check('the roster keeps every curated game, in the content file\'s order', () => {
  assert.deepEqual(GAME_LIST.map((g) => g.id), jsonGames.map((g) => g.id));
});

check('the hub renders every roster row (no local filter of the rack)', () => {
  const hub = files.GamesHub;
  assert.ok(/import\s+\{\s*GAME_LIST\s*\}/.test(hub), 'hub imports GAME_LIST');
  assert.ok(/byGroup\(group\.id\)/.test(hub), 'hub groups the roster it was given');
  assert.ok(!/GAME_LIST\.(filter|slice)\(/.test(hub), 'hub does not filter/slice the roster');
});

// ---- 2. one thread, four surfaces ----------------------------------------
const THREAD_D = 'M0 15 C 22 8, 38 8, 50 13 S 78 18, 100 15';

check('every surface carries exactly one ember thread', () => {
  for (const [name, src] of Object.entries(files)) {
    const n = (src.match(/data-testid="ember-thread"/g) || []).length;
    assert.equal(n, 1, `${name} has ${n} ember-thread nodes`);
  }
});

check('the thread is the SAME thread everywhere (identical geometry)', () => {
  for (const [name, src] of Object.entries(files)) {
    const paths = src.match(/class="ethread-line"[^>]*d="([^"]+)"/) || [];
    assert.equal(paths[1], THREAD_D, `${name} draws a different curve`);
  }
});

check("the thread's gradient is the shared token gradient, not per-surface colours", () => {
  const stops = ['var(--thread-a)', 'var(--thread-mid-a)', 'var(--thread-mid-b)', 'var(--thread-b)'];
  for (const [name, src] of Object.entries(files)) {
    for (const s of stops) assert.ok(src.includes(`stop-color="${s}"`), `${name} missing ${s}`);
  }
  assert.ok(appCss.includes('--thread-a: var(--p1);'), 'app.css maps thread-a to p1');
  assert.ok(appCss.includes('--thread-b: var(--p2);'), 'app.css maps thread-b to p2');
});

check('the thread reacts to the surface\'s live state (energy is bound, not hard-coded)', () => {
  for (const [name, src] of Object.entries(files)) {
    assert.ok(/--thread-energy:\{energy\}/.test(src), `${name} does not bind --thread-energy`);
    assert.ok(/const energy = \$derived\(/.test(src), `${name} has no derived energy`);
  }
  // and each surface derives its energy from something that actually changes
  assert.ok(/drained/.test(files.Closer) && /secondsLeft/.test(files.Closer), 'closer energy follows the timer');
  assert.ok(/data-turn=\{turn\}/.test(files.Closer), 'closer thread shows whose beat it is');
  assert.ok(/spinning && !landed/.test(files.Wheel), 'wheel energy follows the spin');
  assert.ok(/progress/.test(files.Shoot) && /shotCount/.test(files.Shoot), 'shoot energy follows the round');
});

check('reduced motion keeps a static, lit thread (no invisible fallback)', () => {
  const at = appCss.indexOf('/* still lit, still connected');
  assert.ok(at > 0, 'static fallback block present');
  const block = appCss.slice(at);
  assert.ok(/\.ethread-spark \{ animation: none !important; stroke-dashoffset: 50px; \}/.test(block), 'spark stops but stays visible');
  // the resting thread itself must never be hidden behind an animation-only reveal
  assert.ok(/\.ethread-line \{[^}]*opacity: calc\(var\(--thread-rest\)/.test(appCss), 'thread has a non-animated base opacity');
});

// ---- 3. keyboard focus ---------------------------------------------------
check('every surface leaves focus rings to the app\'s own :focus-visible rule', () => {
  for (const [name, src] of Object.entries(files)) {
    // strip comments first: the Shoot fix explains the old bug in prose
    const code = src.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/outline:\s*none/.test(code), `${name} removes the focus ring somewhere`);
  }
  assert.ok(/button:focus-visible \{ outline: 2px solid var\(--ember-soft\)/.test(appCss), 'global ring intact');
});

// ---- 4. no invented accent colours --------------------------------------
check('no raw accent colour was introduced in the slice (tokens only)', () => {
  for (const [name, src] of Object.entries(files)) {
    const hex = src.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
    assert.deepEqual(hex, [], `${name} introduces ${hex.join(', ')}`);
    const rgb = src.match(/\brgba?\((?![^)]*255,\s*255,\s*255)[^)]*\)/g) || [];
    assert.deepEqual(rgb, [], `${name} introduces ${rgb.join(', ')}`);
  }
  // Allowlist = the app.css TOKEN PALETTE (each is a --custom-property
  // definition, not a stray colour in a rule). Deck swatches, the deck-spark
  // family, and --bad (room/game error text, audit 2026-12-14) are tokens too.
  const addedHex = (appCss.match(/#[0-9a-fA-F]{3,8}\b/g) || []).filter((h) => !['#4a9eff', '#1b4d99', '#ff3d6e', '#8f1d3a', '#ff6b35', '#ffc46b', '#7ec98a', '#d4a574', '#0a0609', '#120c18', '#f3f0fa', '#a49bb8', '#fff', '#000', '#8ad7c7', '#9db8ff', '#c9a0ff', '#ffb26b', '#7b6cff', '#ff5273', '#ff7a3d', '#ff8a7a'].includes(h.toLowerCase()));
  assert.deepEqual(addedHex, [], `app.css adds ${addedHex.join(', ')}`);
});

// ---- 5. the build's own warnings, for our files -------------------------
check('no self-closing non-void HTML tags in the slice (build warnings we own)', () => {
  for (const [name, src] of Object.entries(files)) {
    const bad = src.match(/<(div|video|span|p|section|button)[^>]*\/>/g) || [];
    assert.deepEqual(bad, [], `${name} still self-closes: ${bad.join(' ')}`);
  }
});

// ---- 6. hub tile intros are not clamped ---------------------------------
check('game tile intros are never line-clamped (full text stays visible)', () => {
  const rule = files.GamesHub.match(/\.chip-intro\s*\{([^}]*)\}/);
  assert.ok(rule, 'GamesHub defines .chip-intro');
  const css = rule[1];
  assert.ok(!/-webkit-line-clamp|line-clamp\s*:/.test(css), '.chip-intro still clamps lines');
  assert.ok(!/overflow\s*:\s*hidden/.test(css), '.chip-intro still hides overflow');
  assert.ok(!/-webkit-box/.test(css), '.chip-intro still uses -webkit-box');
});

if (failed) {
  console.log(`\n${failed} games-frame contract check(s) FAILED`);
  process.exit(1);
}
console.log('\nAll games-frame contract checks passed.');
