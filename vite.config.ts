import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';

/**
 * D10 artstrip (fanout 2026-12-19) — deck JSON ships `art_spec` to the browser
 * even though no runtime code reads it: the field is consumed only by
 * disk-side scripts (scripts/lint-copy.mjs, gen-art-prompts.mjs,
 * build-staging-queue.mjs, count-registry.mjs) and tests. It is ~842 KB of the
 * ~1.85 MB deck payload. This plugin deletes `art_spec` from every card in
 * `content/decks/*.json` at transform time, BEFORE vite's built-in json plugin
 * converts the module, so built chunks never contain the field. Source files
 * are untouched; disk-side scripts keep reading the full JSON.
 *
 * Ordering: `enforce: 'pre'` puts this plugin in Vite's prePlugins bucket,
 * which runs ahead of the core jsonPlugin (verified in vite 6.4.5
 * resolvePlugins: [...prePlugins, ..., jsonPlugin(config.json, isBuild), ...]).
 * Returning stripped JSON text lets vite:json do the normal conversion.
 *
 * Scope is deliberately narrow: only ids whose path ends in
 * content/decks/<name>.json (query strings ignored). Covers both the dynamic
 * DECK_LOADERS imports in src/lib/game.svelte.ts and the static spark.json
 * imports in TowerPull/TowerPullAsync.
 */
const DECK_JSON_RE = /\/content\/decks\/[^/]+\.json$/;

function stripArtSpecPlugin(): Plugin {
  return {
    name: 'ember:strip-art-spec',
    enforce: 'pre',
    transform(code, id) {
      const clean = id.split('?')[0].replace(/\\/g, '/');
      if (!DECK_JSON_RE.test(clean)) return null;
      let deck: any;
      try {
        deck = JSON.parse(code);
      } catch {
        return null; // not parseable — let vite:json surface the real error
      }
      if (!deck || !Array.isArray(deck.cards)) return null;
      let removed = 0;
      for (const card of deck.cards) {
        if (card && typeof card === 'object' && 'art_spec' in card) {
          delete card.art_spec;
          removed++;
        }
      }
      if (removed === 0) return null;
      if (typeof this.info === 'function') {
        this.info(`strip-art-spec: removed art_spec from ${removed} cards in ${clean}`);
      }
      return JSON.stringify(deck);
    },
  };
}

/**
 * A4 / board 5864 — the sideload-only ruling is enforced by WHICH MODULE the build can see.
 *
 * `@art-manifest` resolves to:
 *   --mode apk        -> src/lib/art.apk.ts   (glob over ../../art-local/*.webp)
 *   every other build -> src/lib/art.pwa.ts   (empty object; contains no glob at all)
 *
 * A runtime `import.meta.env.VITE_ART` ternary was tried first and was NOT enough: `import.meta.glob`
 * is expanded at transform time, so the Pages build still emitted the keeper .webp files even
 * though nothing referenced them. The alias removes the glob from the module graph entirely.
 *
 * Belt and braces: scripts/assert-no-art.mjs runs in deploy.yml before the artifact is uploaded.
 */
export default defineConfig(({ mode }) => ({
  plugins: [stripArtSpecPlugin(), svelte()],
  base: './',
  resolve: {
    alias: {
      '@art-manifest': fileURLToPath(
        new URL(mode === 'apk' ? './src/lib/art.apk.ts' : './src/lib/art.pwa.ts', import.meta.url),
      ),
    },
  },
  build: {
    target: 'es2022',
    // Keeper frames must never be inlined as data: URIs — an inlined explicit frame still ships,
    // and the artifact gate cannot see it by walking for files.
    assetsInlineLimit: (filePath) => (filePath.includes('art-local') ? false : undefined),
  },
}));
