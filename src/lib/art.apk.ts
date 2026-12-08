/**
 * APK/sideload art manifest — the ONLY module that may reference keeper frames (board 5864).
 *
 * vite.config.ts aliases `@art-manifest` here for `--mode apk` only. `art-local/` is gitignored and
 * populated by scripts/seed-art.mjs from a source outside this public repo.
 */
export const ART: Record<string, () => Promise<{ default: string }>> =
  import.meta.glob('../../art-local/*.webp') as Record<string, () => Promise<{ default: string }>>;
