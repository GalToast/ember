import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';
import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { computePwaArtAllowlist } from './scripts/pwa-art-allowlist.mjs';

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
 * OWNER RULING 2026-12-25 (supersedes board 5864 sideload-only): Fred — "I think we should
 * use images anywhere that they help". `@art-manifest` resolves to src/lib/art.apk.ts for
 * ALL builds, so PWA/Pages renders the same lazy per-card keeper frames as the APK.
 *
 * A runtime `import.meta.env.VITE_ART` ternary was tried in 2026-12-05 and was NOT enough:
 * `import.meta.glob` expands at transform time, so conditional dead branches still emitted
 * .webp files. The alias now always includes the glob by construction.
 *
 * Policy guard retained: scripts/assert-no-art.mjs still fails deploy.yml if art-local/ is
 * ever git-tracked (public repo), and vite.config.ts refuses to inline art-local/ as data URIs.
 */
/**
 * Owner ruling 2026-12-25: PWA serves the same lazy keeper frames as the APK, WITHOUT
 * `import.meta.glob` (which would inline all 1,415 dynamic-import stubs into the index chunk,
 * measured 341,967B > 204,000B cap). Instead, copy art-local/*.webp into dist/art/ and emit
 * a tiny manifest.json; src/lib/art.pwa.ts fetches it once and resolves ./art/<id>.webp lazily.
 * First-paint JS stays unchanged; each card loads only its own single image.
 */
function pwaArtFilesPlugin(): Plugin {
  return {
    name: 'ember:pwa-art-files',
    closeBundle() {
      const src = resolve(process.cwd(), 'art-local');
      const out = resolve(process.cwd(), 'dist', 'art');
      if (!existsSync(src)) return;
      const list = computePwaArtAllowlist(process.cwd());
      mkdirSync(out, { recursive: true });
      for (const id of list.allowed) {
        copyFileSync(resolve(src, `${id}.webp`), resolve(out, `${id}.webp`));
      }
      writeFileSync(resolve(out, 'manifest.json'), JSON.stringify(list.allowed));
      writeFileSync(resolve(out, 'audit.json'), JSON.stringify({
        totals: list.totals,
        countsByDeckHeat: list.countsByDeckHeat,
        excludedCounts: Object.fromEntries(
          Object.entries(list.excluded).map(([reason, ids]) => [reason, ids.length]),
        ),
        excludedIds: list.excluded,
      }, null, 2));
      this.info(`pwa-art-files: copied ${list.allowed.length} NON-EXPLICIT frames into dist/art/ (excluded ${list.totals.excluded})`);
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [stripArtSpecPlugin(), svelte(), ...(mode === 'apk' ? [] : [pwaArtFilesPlugin()])],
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
