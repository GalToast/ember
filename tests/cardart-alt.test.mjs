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
import { existsSync, readFileSync } from 'node:fs';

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

// Subpath deploy fix (2026-12-28): vite.base='./' serves the PWA from /ember/ on
// GitHub Pages. Root-absolute '/deck-faces/...' resolved to galtoast.github.io/deck-faces/
// and 404'd on EVERY live card, leaving an empty engraved-plate band. Both call sites
// must stay relative to index.html so /ember/ and capacitor://localhost both resolve.
for (const file of ['CardArt.svelte', 'DeckPlate.svelte']) {
  const body = readFileSync(new URL(`../src/components/${file}`, import.meta.url), 'utf8');
  ok(`${file} deck-face plate src is base-relative`,
    /src="deck-faces\//.test(body) && !/src="\/deck-faces\//.test(body),
    'root-absolute /deck-faces/ 404s on /ember/ deploy');
}

// Plate completeness (2026-12-28): CardArt/DeckPlate interpolate deck from all
// DECK_META keys and heat from plateTier (2|6|9). A missing SVG 404s on every card
// of that deck (e.g. plate-mindfuck-h{2,6,9}.svg was absent for 400 mindfuck cards).
const game = readFileSync(new URL('../src/lib/game.svelte.ts', import.meta.url), 'utf8');
const deckMeta = game.slice(game.indexOf('export const DECK_META'), game.indexOf('};', game.indexOf('export const DECK_META')));
const decks = [...deckMeta.matchAll(/^\s+([a-z]+):\s*\{/gm)].map((m) => m[1]);
ok('DECK_META parsed for plate completeness (pin is not vacuous)', decks.length === 8, `found ${decks.length}`);
for (const deck of decks) {
  for (const tier of ['h2', 'h6', 'h9']) {
    ok(`plate-${deck}-${tier}.svg exists`,
      existsSync(new URL(`../public/deck-faces/plate-${deck}-${tier}.svg`, import.meta.url)),
      'missing plate SVG 404s on live cards');
  }
}

// Custom falls back to spark's plate (plate-custom duplicated spark bytes).
for (const file of ['CardArt.svelte', 'DeckPlate.svelte']) {
  const body = readFileSync(new URL(`../src/components/${file}`, import.meta.url), 'utf8');
  ok(`${file} maps custom deck to spark plate`,
    /plateDeck = \$derived\(deck === 'custom' \? 'spark' : deck\)/.test(body)
      && body.includes('plate-{plateDeck}-h{plateTier}.svg'), 'custom plate fallback missing');
}
ok('no duplicate plate-custom files ship',
  !['h2', 'h6', 'h9'].some((t) => existsSync(new URL(`../public/deck-faces/plate-custom-${t}.svg`, import.meta.url))));

console.log(failed ? `\nCARDART-ALT FAIL (${failed})` : '\nCARDART-ALT PASS');
process.exit(failed ? 1 : 0);
