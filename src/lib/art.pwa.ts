/**
 * PWA/Pages art manifest — DELIBERATELY EMPTY (board 5864, sideload-only ruling).
 *
 * This file exists so the public build has an art module that CANNOT resolve a single keeper
 * frame: there is no `import.meta.glob` here at all. vite.config.ts aliases `@art-manifest` to
 * this file whenever the mode is not `apk`.
 *
 * Why an alias and not a runtime check: `import.meta.glob` is expanded at TRANSFORM time and its
 * imports are emitted even when the surrounding branch is statically dead — a `VITE_ART` ternry
 * still put two .webp files into the Pages artifact on 2026-12-05. Removing the glob from the
 * module is the only version that cannot leak.
 */
export const ART: Record<string, () => Promise<{ default: string }>> = {};
