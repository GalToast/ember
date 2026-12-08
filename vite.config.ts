import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';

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
  plugins: [svelte()],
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
