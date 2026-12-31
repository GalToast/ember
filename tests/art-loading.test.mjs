/**
 * CardArt art-image loading contract (PERF0 #25, 2026-12-18).
 *
 * Static source contract — no browser, no slow CI journey:
 *   - hero art  (art-img):    loading="eager" + fetchpriority="high" + decoding="async",
 *     decorative (alt="" aria-hidden) — re-decided 2026-12-29: art-img is the
 *     CURRENT card's art (the LCP element, preloaded/decoded via preloadCardArt),
 *     not an offscreen grid thumbnail; lazy here caused the art-flash bug.
 *   - stage art  (art-stage-img): decoding="async" (off-main-thread decode) and
 *     loading="lazy" (the image sits in a closed dialog, offscreen, until the
 *     user opens the stage — it must not be fetched eagerly)
 *   - hero art-img + hero engraving load eagerly (both visible first frame;
 *     lazy engraving popped in after the plate — flicker fix 2026-12-30);
 *     the stage img carries loading="lazy"
 *
 * Fails loudly — including the vacuous case (expected tag missing) — so a
 * markup change forces a human to re-decide the contract instead of silently
 * losing it. PWA/preview runs can never exercise the art branch (art-manifest
 * is empty for PWA by construction), so this source pin is the coverage.
 */
import { readFileSync } from 'node:fs';
import ts from 'typescript';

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

const checkTag = (tag, which, loading = 'lazy') => {
  if (!tag) return;
  ok(`${which} loading="${loading}"`, new RegExp(`\\bloading="${loading}"`).test(tag), tag);
  ok(`${which} decoding="async" (decodes off the main thread)`, /\bdecoding="async"/.test(tag), tag);
  ok(`${which} decorative: alt=""`, /\balt=""/.test(tag), tag);
  ok(`${which} decorative: aria-hidden="true"`, /\baria-hidden="true"/.test(tag), tag);
  ok(`${which} has a src binding`, /\bsrc=\{/.test(tag), tag);
  ok(`${which} has no dynamic alt (no filename reaches AT)`, !/\balt=\{/.test(tag), tag);
};

checkTag(grid, 'hero art-img', 'eager');
ok('hero art-img fetchpriority=high', !!grid && /\bfetchpriority="high"/.test(grid), grid || '');
checkTag(stage, 'stage art-stage-img');

// No regressive eager loading: hero art + engraving eager; stage lazy.
const imgs = src.match(/<img\b[^>]*>/g) || [];
ok(
  `exactly two eager imgs in CardArt (hero + engraving), rest loading=lazy`,
  imgs.length >= 1
    && imgs.filter((t) => /\bloading="eager"/.test(t)).length === 2
    && imgs.filter((t) => !/\bloading="eager"/.test(t)).every((t) => /\bloading="lazy"/.test(t)),
  `found ${imgs.length} img(s): ${imgs.join(' | ').slice(0, 200)}`,
);

// Resolver contract: exercise the real src/lib/art.ts against a mocked APK
// manifest so inferno filenames cannot silently regress behind the Vite alias.
const artSource = readFileSync(new URL('../src/lib/art.ts', import.meta.url), 'utf8');
// 2026-12-25 PWA art: @art-manifest now also exports staticResolveArtUrl/artManifestEnabled.
const artImport = /import\s*\{[^}]*\}\s*from\s*['"]@art-manifest['"];?/g;
const instrumentedArt = artSource.replace(artImport, (stmt) =>
  /\bART\s+as\s+ART_MODULE\b/.test(stmt)
    ? 'const ART_MODULE = globalThis.__EMBER_TEST_ART__, staticResolveArtUrl = null, artManifestEnabled = false;'
    : 'const staticResolveArtUrl = null, artManifestEnabled = false;',
);
ok('art resolver can be exercised with a mocked APK manifest', instrumentedArt !== artSource);

const compiledArt = ts.transpileModule(instrumentedArt, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
ok('art resolver transpiles', !compiledArt.diagnostics?.length,
  compiledArt.diagnostics?.map((d) => d.messageText).join('; '));

const load = (id) => async () => ({ default: `test://${id}` });
globalThis.__EMBER_TEST_ART__ = {
  '../../art-local/EXA-001.webp': load('EXA-001'),
  '../../art-local/EXN-001.webp': load('EXN-001'),
  '../../art-local/inferno-001.webp': load('inferno-001'),
  '../../art-local/inferno-200.webp': load('inferno-200'),
  '../../art-local/spark-001.webp': load('spark-001'),
  '../../art-local/closer-001.webp': load('closer-001'),
  '../../art-local/slowburn-001.webp': load('slowburn-001'),
  '../../art-local/afterdark-001.webp': load('afterdark-001'),
  '../../art-local/curious-001.webp': load('curious-001'),
  '../../art-local/mindfuck-001.webp': load('mindfuck-001'),
  '../../art-local/not-a-card.webp': load('not-a-card'),
};
try {
  const artModule = { exports: {} };
  new Function('exports', 'module', 'require', compiledArt.outputText)(
    artModule.exports,
    artModule,
    (id) => { throw new Error(`unexpected import in resolver test: ${id}`); },
  );
  const art = artModule.exports;

  ok('upper-case staged id resolves (EXA-001)', art.hasArt('EXA-001'));
  ok('any XXX-### staged id resolves (EXN-001)', art.hasArt('EXN-001'));
  ok('extreme-prefixed deck id resolves (extreme-EXA-001)', art.hasArt('extreme-EXA-001'));
  ok('inferno card id resolves (inferno-001)', art.hasArt('inferno-001'));
  ok('inferno card id resolves (inferno-200)', art.hasArt('inferno-200'));
  ok('base-deck id resolves (spark-001)', art.hasArt('spark-001'));
  ok('base-deck id resolves (closer-001)', art.hasArt('closer-001'));
  ok('base-deck id resolves (slowburn-001)', art.hasArt('slowburn-001'));
  ok('base-deck id resolves (afterdark-001)', art.hasArt('afterdark-001'));
  ok('base-deck id resolves (curious-001)', art.hasArt('curious-001'));
  ok('base-deck id resolves (mindfuck-001)', art.hasArt('mindfuck-001'));
  ok('unrelated staged filename does not resolve', !art.hasArt('not-a-card'));
  ok('malformed base-deck id does not resolve (spark-0001)', !art.hasArt('spark-0001'));
  ok('malformed base-deck id does not resolve (spark-abc)', !art.hasArt('spark-abc'));
  ok('unstaged inferno card id does not resolve', !art.hasArt('inferno-999'));
  ok('inferno resolver returns the staged asset',
    await art.artUrl('inferno-001') === 'test://inferno-001');
} finally {
  delete globalThis.__EMBER_TEST_ART__;
}

// Registry contract: the committed registry must retain all 1609 staged entries
// (2026-12-30 grade+stage wave: 1610 corpus frames, minus quarantined afterdark-073
// unstaged from the registry — ratified 2026-12-24 veto, see quarantine check below)
// and report that every staged frame is reachable through the resolver.
const registry = JSON.parse(
  readFileSync(new URL('../docs/art-registry.json', import.meta.url), 'utf8'),
);
const staged = new Set(registry.staged);
ok('registry staged total is 1609', registry.totals.staged === 1609, String(registry.totals.staged));
ok('registry resolvable total is 1609', registry.totals.resolvable === 1609, String(registry.totals.resolvable));
ok('registry retains 1609 unique staged entries', staged.size === 1609, String(staged.size));
ok('198 non-quarantined inferno deck ids resolve to staged entries',
  registry.decks.inferno.ids.length === 200
    && registry.decks.inferno.ids.filter((id) => staged.has(id)).length === 198);
ok('quarantined veto frames do not resolve (ratified 2026-12-24 quarantine)',
  !staged.has('afterdark-130') && !staged.has('afterdark-073')
    && !staged.has('inferno-117') && !staged.has('inferno-134'));
ok('all 600 staged extreme deck ids resolve to staged entries',
  registry.decks.extreme.ids.filter((id) => staged.has(id.replace(/^extreme-/, ''))).length === 600);
const resolvableCount = Object.values(registry.decks)
  .flatMap((deck) => deck.ids)
  .filter((id) => staged.has(id) || staged.has(id.replace(/^extreme-/, ''))).length;
ok('resolver count over registry deck ids is 1609', resolvableCount === 1609, String(resolvableCount));

console.log(failed ? `\nART-LOADING FAIL (${failed})` : '\nART-LOADING PASS');
process.exit(failed ? 1 : 0);
