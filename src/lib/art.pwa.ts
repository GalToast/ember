/**
 * PWA/Pages art manifest — static lazy keeper frames (owner ruling 2026-12-25, supersedes 5864).
 *
 * Fred: "I think we should use images anywhere that they help." vite.config.ts's
 * `ember:pwa-art-files` plugin copies gitignored art-local/*.webp into dist/art/ and writes
 * dist/art/manifest.json of staged ids. This module fetches that tiny manifest ONCE on first
 * card render and resolves `./art/<id>.webp` for cards that actually have a frame.
 *
 * No `import.meta.glob` here: that would emit 1,415 dynamic-import stubs into the index chunk
 * (measured 341,967B vs the 204,000B first-paint cap). Per-card images load lazily on demand;
 * art-less cards fall back to the deck+heat poster in CardArt.svelte.
 */
export const ART: Record<string, () => Promise<{ default: string }>> = {};
export const artManifestEnabled = true;

let manifest: Promise<Set<string>> | null = null;
function loadManifest(): Promise<Set<string>> {
  if (!manifest) {
    manifest = fetch('./art/manifest.json')
      .then((r) => (r.ok ? r.json() : []))
      .then((ids: string[]) => new Set(ids))
      .catch(() => new Set<string>());
  }
  return manifest;
}

export async function resolveArtUrl(cardId: string): Promise<string | null> {
  const ids = await loadManifest();
  return ids.has(cardId) ? `./art/${cardId}.webp` : null;
}
