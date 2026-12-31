/**
 * PWA/Pages art manifest — NON-EXPLICIT lazy keeper frames only.
 *
 * Hard gate (Fred 2026-12-25, muse-vm 1798180796515 / 1798180796520):
 * explicit / anatomical / heat-10 / extreme-deck keeper frames stay in the
 * sideloaded APK only. Public PWA (GitHub Pages) gets NON-EXPLICIT art only.
 *
 * vite.config.ts's `ember:pwa-art-files` copies ONLY the fail-closed allow-list
 * computed by scripts/pwa-art-allowlist.mjs into dist/art/ and writes
 * dist/art/manifest.json + audit.json; scripts/assert-no-art.mjs fails the
 * deploy if any banned frame reaches dist/art or the manifest. The runtime
 * pattern guard below is defense-in-depth against a stale or hand-edited manifest.
 *
 * No `import.meta.glob` here: that would emit 1,415 dynamic-import stubs into
 * the index chunk (measured 341,967B vs the 204,000B first-paint cap). Per-card
 * images load lazily on demand; art-less cards fall back to the deck+heat poster
 * in CardArt.svelte.
 */
export const ART: Record<string, () => Promise<{ default: string }>> = {};
export const artManifestEnabled = true;

// Public decks only (spark, closer — scripts/pwa-art-allowlist.mjs
// PUBLIC_PWA_DECKS). Slow Burn is adult:true (consent-gated) and its frames
// are excluded by the allow-list; the runtime guard must not re-admit them
// from a stale or hand-edited manifest (overflow: guard allowed slowburn).
const PUBLIC_ID = /^(?:spark|closer)-\d{3}$/i;

let manifest: Promise<Set<string>> | null = null;
function loadManifest(): Promise<Set<string>> {
  if (!manifest) {
    manifest = fetch('./art/manifest.json')
      .then((r) => { if (!r.ok) throw new Error('manifest'); return r.json(); })
      .then((ids: string[]) => new Set(ids.filter((id) => typeof id === 'string' && PUBLIC_ID.test(id))))
      .catch(() => { manifest = null; return new Set<string>(); }); // retry next card, don't disable art all session
  }
  return manifest;
}

export async function resolveArtUrl(cardId: string): Promise<string | null> {
  if (!PUBLIC_ID.test(cardId)) return null;
  const ids = await loadManifest();
  return ids.has(cardId) ? `./art/${cardId}.webp` : null;
}
