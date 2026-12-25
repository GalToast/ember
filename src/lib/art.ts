/**
 * art.ts — keeper-frame resolution for the SIDELOAD (APK) build only.
 *
 * RULING UPDATE (Fred 2026-12-25): 'I think we should use images anywhere that they help'
 * supersedes board 5864's sideload-only policy — PWA/Pages now resolves the same lazy
 * per-card keeper art. art-local/ remains gitignored and never enters the public repo.
 *
 * HOW THE TWO BUILDS DIFFER
 * `VITE_ART` is replaced by a literal at build time (Vite env), so the ternary below collapses:
 *   npm run build / build:apk -> @art-manifest -> src/lib/art.apk.ts -> same lazy keeper glob
 * The alias (not a runtime ternary) decides resolution; assert-no-art.mjs guards git tracking.
 *
 * ASSETS COME FROM art-local/, WHICH IS GITIGNORED
 * `public/` is tracked in this repo, so art there would be committed to a public repository and
 * survive in history after deletion. art-local/ is populated by scripts/seed-art.mjs from a
 * source outside the working tree, and scripts/assert-no-art.mjs fails the Pages workflow if any
 * of it reaches the deployable artifact.
 */

type ArtMap = Record<string, () => Promise<{ default: string }>>;

// The ALIAS decides whether keeper art can exist in this build at all:
//   @art-manifest -> src/lib/art.apk.ts  (glob over ../../art-local/*.webp)   [--mode apk]
//   @art-manifest -> src/lib/art.pwa.ts  (empty object, NO glob)             [every other build]
// A runtime `VITE_ART` ternary was tried first and was NOT sufficient: import.meta.glob is
// expanded during transform, so the Pages build still emitted the .webp files (2026-12-05).
import { ART as ART_MODULE, resolveArtUrl as staticResolveArtUrl, artManifestEnabled } from '@art-manifest';

const ART: ArtMap = ART_MODULE;

/** Card id -> staged filename, e.g. 'EXJ-003' -> '../art-local/EXJ-003.webp' */
const BY_CARD: Record<string, () => Promise<{ default: string }>> = {};
for (const [path, load] of Object.entries(ART)) {
  // Staged files use the short upper-case id (EXA-001) except inferno, whose
  // deck id is already the filename id (inferno-001). Base decks (spark-001,
  // closer-001, slowburn-001, afterdark-001, curious-001, mindfuck-001) keep
  // their lowercase ids as filenames too. Accept all shapes.
  const m = path.match(/([^/\\]+)\.webp$/);
  if (m && /^(?:[A-Z]{3}-\d{3}|inferno-\d{3}|(?:spark|closer|slowburn|afterdark|curious|mindfuck)-\d{3})$/.test(m[1])) BY_CARD[m[1]] = load;
}

/**
 * Deck records prefix the short art id (`extreme-EXA-001` vs file `EXA-001.webp`;
 * same normalisation scripts/build-art-registry.mjs documents). Without it every
 * staged lookup misses and cards fall back to the procedural band.
 */
const keyFor = (cardId: string) => (BY_CARD[cardId] ? cardId : cardId.replace(/^extreme-/, ''));

/** True when this build is allowed to carry keeper art at all. */
export const artEnabled: boolean = artManifestEnabled ?? (Object.keys(BY_CARD).length > 0);

/** Does this card have a keeper frame in this build? */
export function hasArt(cardId: string): boolean {
  return Object.prototype.hasOwnProperty.call(BY_CARD, keyFor(cardId));
}

/**
 * Resolve a card's keeper frame, or null.
 * Lazy by design: the import only runs when a card with art is actually rendered, so a deck of
 * 600 cards does not pull 80 images at boot.
 */
export async function artUrl(cardId: string): Promise<string | null> {
  const id = keyFor(cardId);
  if (staticResolveArtUrl) return staticResolveArtUrl(id);
  const load = BY_CARD[id];
  if (!load) return null;
  try {
    const mod = await load();
    return mod.default;
  } catch {
    // A missing/broken frame must never break the card: fall back to the procedural band (lazy chunk fallback).
    return null;
  }
}
