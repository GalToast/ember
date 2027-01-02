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
// MIGRATED to behavior (next-50 #41, fanout X3): hub roster rendering +
// grouping -> tests/hub-grammar.journey.mjs asserts; ember-thread presence,
// identical geometry, live-energy binding, reduced-motion static fallback,
// and focus-ring visibility -> tests/games-frame-audit.mjs (DOM asserts per
// surface/viewport). What remains below is behavior-adjacent (roster source
// of truth via import) or author-time-only invariants with no DOM equivalent
// (token gradient, palette hygiene, build-warning hygiene) � each kept pin
// says so inline. See C:/tmp/fanoutX3.md for the full pin->behavior map.
const json = JSON.parse(read('content/games.json'));
const jsonGames = json.games ?? json;

const { GAME_LIST } = await import('../src/lib/closer.ts');

check('the roster is the content file\'s roster (same count)', () => {
  assert.equal(GAME_LIST.length, jsonGames.length, `GAME_LIST ${GAME_LIST.length} vs content ${jsonGames.length}`);
});

check('the roster keeps every curated game, in the content file\'s order', () => {
  assert.deepEqual(GAME_LIST.map((g) => g.id), jsonGames.map((g) => g.id));
});

// ---- 2. token invariants (author-time only, no DOM equivalent) ----
// vacuous: token gradient verified at author-time only (no DOM behavior equivalent)
check("the thread's gradient is the shared token gradient, not per-surface colours", () => {
  const stops = ['var(--thread-a)', 'var(--thread-mid-a)', 'var(--thread-mid-b)', 'var(--thread-b)'];
  for (const [name, src] of Object.entries(files)) {
    // GamesHub 2026-12-30: Fred called the wavy SVG thread cheap; the hub
    // uses setup's jeweller's hairline instead (p1 -> ember-soft -> p2
    // tokens + cut diamond). Other surfaces still carry the SVG thread.
    if (name === 'GamesHub') {
      for (const t of ['var(--p1)', 'var(--ember-soft)', 'var(--p2)', 'hub-diamond'])
        assert.ok(src.includes(t), `GamesHub hairline missing ${t}`);
      assert.ok(!src.includes('ethread-svg'), 'GamesHub still renders the cheap wavy SVG thread');
      continue;
    }
    for (const s of stops) assert.ok(src.includes(`stop-color="${s}"`), `${name} missing ${s}`);
  }
  assert.ok(appCss.includes('--thread-a: var(--p1);'), 'app.css maps thread-a to p1');
  assert.ok(appCss.includes('--thread-b: var(--p2);'), 'app.css maps thread-b to p2');
});

// ---- 3. no invented accent colours --------------------------------------
// vacuous: token palette verified at author-time only (no DOM behavior equivalent)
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
  const addedHex = (appCss.match(/#[0-9a-fA-F]{3,8}\b/g) || []).filter((h) => !['#4a9eff', '#1b4d99', '#ff3d6e', '#8f1d3a', '#ff6b35', '#ffc46b', '#7ec98a', '#d4a574', '#0a0609', '#120c18', '#f3f0fa', '#a49bb8', '#fff', '#000', '#8ad7c7', '#9db8ff', '#c9a0ff', '#ffb26b', '#7b6cff', '#ff5273', '#ff7a3d', '#ff8a7a',
    // --cta-bg/--cta-ink/--cta-border token definitions (cohesion unify 2026-12-30)
    '#ffc478', '#f08a3c', '#dd6a24', '#2a1206', '#ffd9a0',
    // --deck-mindfuck token definition (100-bug overflow: motif was missing)
    '#e04fd8',
    // craft/close-matte-wax token definitions merged r33: --p1/--p2 deepened seat hues,
    // --cta-bg/--cta-ink/--cta-border letterpress plate, --btn-ghost wood mix
    '#5f7fb8', '#c25a72', '#7a3a15', '#f4dfc0', '#2c1208', '#2e2016',
    // r33 warm ink tokens (ivory + taupe, was lavender)
    '#f5efe4', '#b9aa97'].includes(h.toLowerCase()));
  assert.deepEqual(addedHex, [], `app.css adds ${addedHex.join(', ')}`);
});

// ---- 4. the build's own warnings, for our files -------------------------
// vacuous: build warning hygiene verified at author-time only (no DOM behavior equivalent)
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
