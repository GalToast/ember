import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

// #348: svelte-check needs an explicit config even though Vite is configured.
// vitePreprocess keeps TypeScript in <script lang="ts"> aligned with the Vite build.
export default {
  preprocess: vitePreprocess(),
};
