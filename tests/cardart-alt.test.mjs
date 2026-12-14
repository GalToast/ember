/**
 * CardArt decorative-image contract (next-50 B12).
 *
 * The keeper-art <img> in CardArt.svelte is decorative by design: alt="" +
 * aria-hidden="true", so a screen reader never announces the frame — and never
 * leaks the keeper filename (EXI-044.webp etc.), whose mere announcement would
 * describe explicit art the couple may not want spoken aloud.
 *
 * PWA/preview journeys can never cover this: the art branch only renders in the
 * APK build (art-manifest is empty for PWA), so a DOM assertion would pass
 * vacuously on zero <img> elements. This source-contract pin fails loudly if
 * the markup changes — including the vacuous case (no <img> found), which
 * forces a human to re-decide the contract instead of silently losing it.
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
const imgs = src.match(/<img\b[^>]*>/g) || [];

ok('CardArt renders at least one <img> (pin is not vacuous)', imgs.length >= 1, `found ${imgs.length}`);
for (const [i, tag] of imgs.entries()) {
  ok(`img[${i}] is decorative: alt=""`, /\balt=""/.test(tag), tag);
  ok(`img[${i}] is aria-hidden`, /\baria-hidden="true"/.test(tag), tag);
  ok(`img[${i}] has no dynamic alt (no filename can reach AT)`, !/\balt=\{/.test(tag), tag);
}

console.log(failed ? `\nCARDART-ALT FAIL (${failed})` : '\nCARDART-ALT PASS');
process.exit(failed ? 1 : 0);
