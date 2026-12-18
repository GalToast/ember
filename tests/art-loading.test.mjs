/**
 * CardArt art-image loading contract (PERF0 #25, 2026-12-18).
 *
 * Static source contract — no browser, no slow CI journey:
 *   - grid art  (art-img):    loading="lazy" + decoding="async", decorative (alt="" aria-hidden)
 *   - stage art  (art-stage-img): decoding="async" (off-main-thread decode) and
 *     loading="lazy" (the image sits in a closed dialog, offscreen, until the
 *     user opens the stage — it must not be fetched eagerly)
 *   - no  in CardArt may load eagerly: every  carries loading="lazy"
 *
 * Fails loudly — including the vacuous case (expected tag missing) — so a
 * markup change forces a human to re-decide the contract instead of silently
 * losing it. PWA/preview runs can never exercise the art branch (art-manifest
 * is empty for PWA by construction), so this source pin is the coverage.
 */
import { readFileSync } from 'node:fs';

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

const src = readFileSync(new URL('../src/components/CardArt.svelte', import.meta.url), 'utf8');
const tagFor = (cls) => {
  const re = new RegExp(`<img\\b[^>]*\\bclass="${cls}"[^>]*>`);
  const m = src.match(re);
  return m ? m[0] : null;
};

const grid = tagFor('art-img');
const stage = tagFor('art-stage-img');

ok('grid art  exists (art-img)', !!grid);
ok('stage art  exists (art-stage-img)', !!stage);

const checkTag = (tag, which) => {
  if (!tag) return;
  ok(`${which} loading="lazy" (offscreen images are not fetched eagerly)`, /\bloading="lazy"/.test(tag), tag);
  ok(`${which} decoding="async" (decodes off the main thread)`, /\bdecoding="async"/.test(tag), tag);
  ok(`${which} decorative: alt=""`, /\balt=""/.test(tag), tag);
  ok(`${which} decorative: aria-hidden="true"`, /\baria-hidden="true"/.test(tag), tag);
  ok(`${which} has a src binding`, /\bsrc=\{/.test(tag), tag);
  ok(`${which} has no dynamic alt (no filename reaches AT)`, !/\balt=\{/.test(tag), tag);
};

checkTag(grid, 'grid art-img');
checkTag(stage, 'stage art-stage-img');

// No regressive eager loading: every  in CardArt carries loading="lazy".
const imgs = src.match(/<img\b[^>]*>/g) || [];
ok(
  `every  in CardArt is loading=lazy (none eager)`,
  imgs.length >= 1 && imgs.every((t) => /\bloading="lazy"/.test(t)),
  `found ${imgs.length} img(s): ${imgs.join(' | ').slice(0, 200)}`,
);

console.log(failed ? `\nART-LOADING FAIL (${failed})` : '\nART-LOADING PASS');
process.exit(failed ? 1 : 0);
