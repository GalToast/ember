/**
 * Keeper-frame glob manifest — used by --mode apk; PWA uses static dist/art files instead
 * (owner ruling 2026-12-25 supersedes board 5864's sideload-only policy).
 *
 * vite.config.ts aliases `@art-manifest` here for `--mode apk` only. `art-local/` is gitignored and
 * populated by scripts/seed-art.mjs from a source outside this public repo.
 */
export const ART: Record<string, () => Promise<{ default: string }>> =
  import.meta.glob('../../art-local/*.webp') as Record<string, () => Promise<{ default: string }>>;
// APK uses the bundled glob above, never a fetched dist/art manifest.
export const artManifestEnabled = true;
export const resolveArtUrl: ((id: string) => Promise<string | null>) | null = null;
