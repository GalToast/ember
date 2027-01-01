/**
 * Self-test for scripts/lint-recipes.mjs.
 *
 * The recipe file is the hand-off between the art pipeline and the engine, so its contract needs to
 * be proven in both directions: a conformant recipe passes, and each rule that matters can actually
 * fail. Fixtures are built here (own deck dir + own recipes dir) so the test does not depend on which
 * heat levels today's decks happen to contain.
 */
import { writeFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(import.meta.dirname, '..');
const LINTER = path.join(ROOT, 'scripts/lint-recipes.mjs');
const dir = mkdtempSync(path.join(os.tmpdir(), 'lint-recipes-'));
const decks = path.join(dir, 'decks');
const recipes = path.join(dir, 'recipes');
mkdirSync(decks, { recursive: true });
mkdirSync(recipes, { recursive: true });

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

// fixture decks: one low-heat and one high-heat card
writeFileSync(
  path.join(decks, 'testdeck.json'),
  JSON.stringify({ id: 'testdeck', cards: [
    { id: 't-low', deck: 'testdeck', type: 'dare', level: 2, text: 'x', love: false },
    { id: 't-mid', deck: 'testdeck', type: 'dare', level: 6, text: 'x', love: false },
    { id: 't-high', deck: 'testdeck', type: 'dare', level: 9, text: 'x', love: false },
  ] }),
);

const base = {
  card_id: 't-high',
  pose: 'all_fours',
  camera: 'full',
  props: [],
  motion: { envelope: 'standard', hold_beat: 'deepest', pace: 6.8 },
  anatomy: { openness: [0.4, 0.6], cum: true },
  heat_tokens: { glow: 0.94, rim: 0.8 },
  verified_frames: ['build', 'hold'],
};

const run = (file) => {
  try {
    return { code: 0, out: execFileSync('node', [LINTER, '--file', file, '--decks', decks], { encoding: 'utf8' }) };
  } catch (e) {
    return { code: e.status ?? 1, out: String(e.stdout || '') + String(e.stderr || '') };
  }
};

const write = (name, obj) => {
  const f = path.join(dir, name);
  writeFileSync(f, JSON.stringify(obj));
  return f;
};

const good = run(write('good.json', base));
ok('conformant recipe passes', good.code === 0 && /RECIPE CONTRACT PASS/.test(good.out), good.out.trim().split('\n').pop());

const cumLow = run(write('cum-low.json', { ...base, card_id: 't-mid' }));
ok('cum below heat 9 fails (pipeline heat table)', cumLow.code === 1 && /cum is not allowed below heat 9/.test(cumLow.out));

const cumCold = run(write('cum-cold.json', { ...base, card_id: 't-low' }));
ok('anatomy at heat 2 fails (heat 1-3 shows none)', cumCold.code === 1 && /heat 2 must show no anatomy/.test(cumCold.out));

const orphan = run(write('orphan.json', { ...base, card_id: 'nope-999' }));
ok('orphan card_id fails', orphan.code === 1 && /not a card in the deck data/.test(orphan.out));

const badPose = run(write('bad-pose.json', { ...base, pose: 'not_a_pose' }));
ok('unknown pose fails', badPose.code === 1 && /unknown pose/.test(badPose.out));

const noFrames = run(write('no-frames.json', { ...base, verified_frames: ['build'] }));
ok('single verified frame fails (blind art retired)', noFrames.code === 1 && /at least 2 frames/.test(noFrames.out));

const badRanges = run(write('bad-ranges.json', { ...base, heat_tokens: { glow: 5, rim: -1 }, motion: { ...base.motion, pace: 0 } }));
ok('out-of-range numbers fail', badRanges.code === 1 && /heat_tokens.glow/.test(badRanges.out) && /pace must be 1-60/.test(badRanges.out));

// duplicate detection needs two recipes in one dir
writeFileSync(path.join(recipes, 'a.json'), JSON.stringify(base));
writeFileSync(path.join(recipes, 'b.json'), JSON.stringify(base));
const dup = (() => {
  try {
    return { code: 0, out: execFileSync('node', [LINTER, '--dir', recipes, '--decks', decks], { encoding: 'utf8' }) };
  } catch (e) {
    return { code: e.status ?? 1, out: String(e.stdout || '') };
  }
})();
ok('duplicate recipes for one card fail', dup.code === 1 && /duplicate recipe for t-high/.test(dup.out), dup.out.slice(-120));

const missing = (() => {
  try {
    return { code: 0, out: execFileSync('node', [LINTER, '--dir', path.join(dir, 'absent'), '--decks', decks], { encoding: 'utf8' }) };
  } catch (e) {
    return { code: e.status ?? 1, out: String(e.stdout || '') + String(e.stderr || '') };
  }
})();
ok('absent recipes dir FAILS (no green-by-vacancy)', missing.code === 1 && /does not exist/.test(missing.out), missing.out.trim());

ok('coverage is reported as a number', /cards have a recipe/.test(dup.out), dup.out.trim().split('\n').slice(-3).join(' | '));

console.log(failed === 0 ? '\nLINT-RECIPES SELF-TEST PASS' : `\n${failed} lint-recipes check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
