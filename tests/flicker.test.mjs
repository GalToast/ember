/**
 * Flicker regression pins (2026-12-30, Fred: "we have some flickering bugs").
 * Static source contracts for the proven causes; each pin names the flash
 * it prevents so a revert fails loudly instead of re-shipping the blink.
 */
import { readFileSync } from 'node:fs';
let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else { failed++; console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`); }
};
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const app = read('src/App.svelte');
const card = read('src/components/Card.svelte');
const art = read('src/components/CardArt.svelte');
const css = read('src/app.css');
const html = read('index.html');
const backdrop = read('src/components/EmberBackdrop.svelte');
const browse = read('src/components/Browse.svelte');
const mesh = read('src/components/Mesh.svelte');

// 1. Undo bar overlays; in-flow shrank/expanded the card on every deal.
ok('undobar is absolute overlay (card geometry never moves)',
  /\.undobar \{[^}]*position: absolute/.test(app));
// 2. Cached art paints first frame on remount (sync peek, no null reset).
ok('CardArt sync-peeks resolved art cache', /peekCardArt\(cardId\)/.test(art));
ok('CardArt never resets artSrc to null in effect', !/artSrc = null/.test(art));
ok('art arrival notifies fit loop', /ember:art-ready/.test(art) && /ember:art-ready/.test(card));
// 3. Soft/bomb/command compose with deal instead of replacing animation-name.
for (const cls of ['soft', 'bomb', 'command']) {
  ok(`.card.deal.${cls} composes deal + sweep`,
    new RegExp(`\\.card\\.deal\\.${cls} \\{ animation: card-deal-juice`).test(card));
}
ok('no bare .card.soft/.bomb/.command animation replacement',
  !/\.card\.(soft|bomb|command) \{ animation:/.test(card));
// 4. Heat aura ships off and does not reset band under its fade.
ok('heat-aura ships class=off', /id="heat-aura" class="off"/.test(html));
ok('heat aura clears by fade only', /classList\.toggle\('off', !card\);\s*\n\s*if \(!card\) return;/.test(app));
// 5. No discrete background transition pop on #app.
ok('#app has no background transition', !/transition: background/.test(css));
// 6. One-shot entrances do not retain will-change/fill-forwards layers.
ok('enter/pop fill backwards, no permanent will-change (.deal keeps its animation will-change)',
  !/\.enter \{[^}]*will-change/.test(css) && !/\.pop \{[^}]*will-change/.test(css) && /\.deal \{[^}]*animation: deal/.test(css));
// 7. Vibe zoom transitions via scale, not inside keyframes.
ok('hero zoom is transitioned scale property', /scale: var\(--hero-zoom\)/.test(backdrop)
  && !/@keyframes hero-drift \{[^}]*--hero-zoom/.test(backdrop));
ok('hero image preloaded', /rel="preload" as="image" href="\.\/hero-entry\.webp"/.test(html));
// 8. Invisible backdrop blur over animated mesh removed.
ok('Browse card has the glass backdrop-filter', /backdrop-filter: blur\(28px\) saturate\(140%\)/.test(browse));
// 9. Dead Mesh interval gone.
ok('Mesh has no interval churn', !/setInterval/.test(mesh));
// 10. Timer effect untracks its own reads; persist throttled.
ok('Card timer effect untracks remaining reads', /return untrack\(\(\) => \{/.test(card));
ok('timer persist throttled to 10s', /seconds % 10 === 0/.test(app));
// 11. Lazy screens preload on idle (no Warming-up flash on first visit).
ok('lazy screens preload on idle', /requestIdleCallback/.test(app) && /loadLazy\(k\)/.test(app));
// 12. Fit loop guards: RO size threshold + dispatch only on change.
ok('fit RO ignores sub-pixel/observe fire', /Math\.abs\(r\.width - lastW\) < 1/.test(card));
ok('fit dispatch only when --fit changes', /prevFit !== String\(k\)/.test(card));

const towerPhys = read('src/components/minigames/TowerPhysics.svelte');
const pulseRoom = read('src/components/PulseRoom.svelte');
const towerPull = read('src/components/minigames/TowerPull.svelte');
const cascade = read('src/components/minigames/Cascade.svelte');
const blind = read('src/components/minigames/BlindDraw.svelte');
ok('TowerPhysics phys is not deep $state (canvas reset loop)', !/let phys[^=]*= \$state/.test(towerPhys));
ok('PulseRoom beat tick deduped by clickAt', /scheduledClickAt/.test(pulseRoom));
ok('TowerPull dragging has no transform transition', /\.block\.dragging \{[^}]*transition: box-shadow/.test(towerPull));
ok('Cascade window-fill has no width transition', !/\.window-fill \{[^}]*transition:/.test(cascade));
ok('BlindDraw glimpse gates on boolean', /const flashing = \$derived/.test(blind));

if (failed) { console.log(`${failed} flicker pin(s) failed`); process.exit(1); }
console.log('all flicker pins pass');
