/**
 * Shoot game — pure logic module (no Svelte runes, no DOM).
 * Importable by `node --experimental-strip-types` for unit tests.
 * Zero dependencies.
 */

export type ShootMode = 'target' | 'hunt' | 'partner';
export type ShootStage = 'camera' | 'fallback' | 'card';

/** A target the player taps to "shoot". */
export interface Target {
  /** Center X in CSS pixels (relative to the game area) */
  x: number;
  /** Center Y in CSS pixels (relative to the game area) */
  y: number;
  /** Radius in CSS pixels — touch target diameter = 2 * r */
  r: number;
  /** Prompt text shown when this target is hit */
  prompt: string;
  /** Visual kind — used by the component to pick a shape/emoji */
  kind: 'heart' | 'shape' | 'object';
  /** Unique ID for this target instance */
  id: string;
}

/** Shot count per mode (how many hits before the round ends). */
export const SHOTS_PER_MODE: Record<ShootMode, number> = {
  target: 4,
  hunt: 5,
  partner: 3,
};

/** Prompt catalogue — one per target kind, reused across modes. */
const PROMPTS: Record<Target['kind'], string[]> = {
  heart: [
    'shoot the thing that makes you smile',
    'shoot the spot where you\'d leave a note',
    'shoot something that feels like home',
    'shoot the color that calms you',
    'shoot a place you\'d kiss',
  ],
  shape: [
    'shoot something round',
    'shoot something square',
    'shoot something triangular',
    'shoot the longest line you see',
    'shoot the smallest shape',
  ],
  object: [
    'shoot the nearest pillow',
    'shoot something soft',
    'shoot something that smells like them',
    'shoot the most worn thing in the room',
    'shoot a thing you\'d miss',
  ],
};

/**
 * Generate a random ID for a target.
 */
function makeId(): string {
  return `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Prompts for a round, one per target, DISTINCT (overflow: prompts were
 * picked independently per target, so a round could deal the same prompt
 * twice — and they were invisible anyway, aria-label only). Each kind's
 * catalogue is shuffled and dealt without replacement; kinds cycle, so
 * no kind is asked for more prompts than its catalogue holds at the
 * shipped shot counts, and the wrap is only a guard.
 */
function promptDeck(count: number): string[] {
  const kinds: Target['kind'][] = ['heart', 'shape', 'object'];
  const decks = new Map<Target['kind'], string[]>();
  for (const kind of kinds) {
    const deck = [...PROMPTS[kind]];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    decks.set(kind, deck);
  }
  const used = new Map<Target['kind'], number>();
  return Array.from({ length: count }, (_, i) => {
    const kind = kinds[i % kinds.length];
    const deck = decks.get(kind)!;
    const at = used.get(kind) ?? 0;
    used.set(kind, at + 1);
    return deck[at % deck.length];
  });
}

/**
 * Generate targets for a mode.
 * @param mode - The shoot mode
 * @param count - Number of targets to generate
 * @param viewport - Viewport size { width, height } in CSS pixels (used for layout)
 * @returns Array of Target objects positioned within the viewport
 */
export function makeTargets(
  mode: ShootMode,
  count: number,
  viewport: { width: number; height: number }
): Target[] {
  const targets: Target[] = [];
  const kinds: Target['kind'][] = ['heart', 'shape', 'object'];
  const prompts = promptDeck(count);

  // Safe area margins — keep targets away from notches and system UI
  const safeX = Math.max(40, viewport.width * 0.08);
  const safeY = Math.max(60, viewport.height * 0.12);
  const maxX = viewport.width - safeX;
  const maxY = viewport.height - safeY;

  // Minimum separation between target centers (so they don't overlap)
  const minSep = 100;

  for (let i = 0; i < count; i++) {
    let x: number, y: number, r: number;
    let attempts = 0;

    // Target radius: 35-55px (diameter 70-110px — meets >=70px requirement)
    r = 35 + Math.random() * 20;

    // Find a non-overlapping position
    do {
      x = safeX + Math.random() * (maxX - safeX - r * 2);
      y = safeY + Math.random() * (maxY - safeY - r * 2);
      attempts++;
    } while (
      attempts < 50 &&
      targets.some((t) => Math.hypot(t.x - x, t.y - y) < minSep)
    );

    const kind = kinds[i % kinds.length] as Target['kind'];
    targets.push({
      x,
      y,
      r,
      prompt: prompts[i],
      kind,
      id: makeId(),
    });
  }

  return targets;
}

/**
 * Point-in-circle hit test.
 * @param px - Pointer X in CSS pixels (relative to same coordinate system as target)
 * @param py - Pointer Y in CSS pixels
 * @param target - Target to test against
 * @returns true if the point is inside the target's circle
 */
export function hitTest(px: number, py: number, target: Target): boolean {
  const dx = px - target.x;
  const dy = py - target.y;
  return dx * dx + dy * dy <= target.r * target.r;
}

/**
 * Get the shot count required for a mode to end the round.
 */
export function shotsToRoundEnd(mode: ShootMode): number {
  return SHOTS_PER_MODE[mode];
}

/**
 * Get all available prompts for a kind (for testing).
 */
export function getPromptsForKind(kind: Target['kind']): readonly string[] {
  // PROMPTS has all Target['kind'] keys; this is a type-level artifact
  return PROMPTS[kind];
}

/**
 * Validate a target object (for testing).
 */
export function isValidTarget(t: unknown): t is Target {
  return (
    typeof t === 'object' &&
    t !== null &&
    typeof (t as Target).x === 'number' &&
    typeof (t as Target).y === 'number' &&
    typeof (t as Target).r === 'number' &&
    typeof (t as Target).prompt === 'string' &&
    ['heart', 'shape', 'object'].includes((t as Target).kind) &&
    typeof (t as Target).id === 'string'
  );
}