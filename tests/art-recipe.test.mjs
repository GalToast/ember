/**
 * recipeToCssVars contract.
 *
 * This module is the only place a recipe's numbers become presentation, so it is where 600 scenes
 * could drift: a bad pace becoming a 0s animation nobody sees, a NaN glow shipping as `NaN` in a style
 * attribute, a hold phase landing outside the loop. The tests pin the grammar, the clamps, and the
 * fallbacks — and they bundle the real .ts with esbuild, so they fail if the module stops type-checking
 * into something runnable.
 */
import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-art-recipe-bundle');
const ENTRY = path.join(OUT, 'art-recipe.mjs');

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

const recipe = (over = {}) => ({
  card_id: 'EXA-001',
  pose: 'all_fours',
  camera: 'full',
  props: [],
  motion: { envelope: 'standard', hold_beat: 'deepest', pace: 6.8 },
  anatomy: { openness: [0.4, 0.6], cum: false },
  heat_tokens: { glow: 0.9, rim: 0.8 },
  verified_frames: ['build', 'hold'],
  ...over,
});

await mkdir(OUT, { recursive: true });
await build({
  entryPoints: [path.join(ROOT, 'src/lib/art-recipe.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  write: true,
  outfile: ENTRY,
  logLevel: 'silent',
});
const m = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());

// --- grammar -----------------------------------------------------------------------------------
const vars = m.recipeToCssVars(recipe(), 8);
ok('duration comes from pace', vars['--art-duration'] === '6.8s', vars['--art-duration']);
ok('easing resolves for a known envelope', vars['--art-easing'] === 'cubic-bezier(0.42, 0, 0.58, 1)', vars['--art-easing']);
ok('build phase is 0%', vars['--art-build'] === '0%', vars['--art-build']);
ok('intensify phase is 38%', vars['--art-intensify'] === '38%', vars['--art-intensify']);
ok('hold phase is 72% by default', vars['--art-hold'] === '72%', vars['--art-hold']);
ok('release phase is 88%', vars['--art-release'] === '88%', vars['--art-release']);
ok('glow passes through', vars['--art-glow'] === '0.9', vars['--art-glow']);
ok('rim passes through', vars['--art-rim'] === '0.8', vars['--art-rim']);
ok('openness splits into two vars', vars['--art-open-a'] === '0.4' && vars['--art-open-b'] === '0.6');
ok('cum becomes a 0/1 flag', vars['--art-cum'] === '0');

// --- hold-beat shifts the peak, without breaking the order ---------------------------------------
const later = m.phasesFor(recipe({ motion: { envelope: 'standard', hold_beat: 'final', pace: 6 } }));
ok('a later hold beat moves the hold later', later.hold === 74, String(later.hold));
const early = m.phasesFor(recipe({ motion: { envelope: 'standard', hold_beat: 'mid', pace: 6 } }));
ok('an early hold beat stays after intensify', early.hold > early.intensify, `${early.hold} vs ${early.intensify}`);
const nonsense = m.phasesFor(recipe({ motion: { envelope: 'standard', hold_beat: 'wat', pace: 6 } }));
ok('an unknown hold beat falls back to the default phase', nonsense.hold === 72, String(nonsense.hold));
ok('hold is always before release', later.hold < later.release && early.hold < early.release);

// --- fallbacks rather than throws ---------------------------------------------------------------
const unknownEnv = m.envelopeToEasing('interpretive');
ok('unknown envelope is flagged, not silently accepted', unknownEnv.known === false);
ok('unknown envelope still yields a usable easing', unknownEnv.easing === m.DEFAULT_EASING);

// --- clamps: never emit NaN or a 0s animation ---------------------------------------------------
const bad = m.recipeToCssVars(recipe({
  motion: { envelope: 'standard', hold_beat: 'deepest', pace: NaN },
  heat_tokens: { glow: 9, rim: -3 },
  anatomy: { openness: [-1, 4], cum: true },
}));
ok('NaN pace becomes a visible default, not 0s', bad['--art-duration'] === '7s', bad['--art-duration']);
ok('glow clamps to 1', bad['--art-glow'] === '1', bad['--art-glow']);
ok('rim clamps to 0', bad['--art-rim'] === '0', bad['--art-rim']);
ok('openness clamps into [0,1]', bad['--art-open-a'] === '0' && bad['--art-open-b'] === '1', `${bad['--art-open-a']}/${bad['--art-open-b']}`);
ok('no CSS var is the string "NaN"', !Object.values(bad).some((v) => String(v).includes('NaN')), JSON.stringify(bad));

const slowest = m.recipeToCssVars(recipe({ motion: { envelope: 'slow', hold_beat: 'peak', pace: 900 } }));
ok('pace clamps at 60s', slowest['--art-duration'] === '60s', slowest['--art-duration']);

// --- heat scale ---------------------------------------------------------------------------------
ok('heatGlow is monotonic', m.heatGlow(4) < m.heatGlow(8) && m.heatGlow(8) < m.heatGlow(10));
ok('heatGlow caps at 1', m.heatGlow(50) === 1, String(m.heatGlow(50)));

// --- reduced motion keeps the heat, drops the movement -------------------------------------------
const rm = m.reducedMotionVars();
ok('reduced motion sets 0s duration', rm['--art-duration'] === '0s');
ok('reduced motion disables motion explicitly', rm['--art-motion'] === 'none');
ok('reduced motion does not clear the glow', !('--art-glow' in rm), JSON.stringify(rm));

// --- data attributes are sanitised (no selector injection) ---------------------------------------
const attrs = m.recipeDataAttrs(recipe({ pose: 'all_fours"} <x>', camera: 'FULL' }));
ok('pose attr is sanitised', attrs['data-pose'] === 'all_foursx', attrs['data-pose']);
ok('camera attr is lowercased', attrs['data-camera'] === 'full', attrs['data-camera']);

console.log(failed === 0 ? '\nART-RECIPE SELF-TEST PASS' : `\n${failed} art-recipe check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
