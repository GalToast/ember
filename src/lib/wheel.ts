export type WheelSegmentId = 'H01' | 'H02' | 'H03' | 'H04' | 'H05' | 'H06' | 'H07' | 'H08' | 'H09' | 'H10' | 'H11' | 'H12' | 'H13' | 'H14';

export type WheelCategory = 'card' | 'move';

export interface WheelSegment {
	id: WheelSegmentId;
	label: string;
	category: WheelCategory;
	weight: number;
	decks?: string[];
	minLevel?: number;
	types?: string[];
	move?: string;
}

/* ---- 14 segments exactly as specified in WHEEL-DESIGN.md ---- */
export const WHEEL_SEGMENTS: WheelSegment[] = [
	{ id: 'H01', label: 'Turn Up the Heat', category: 'card', weight: 15 },
	{ id: 'H02', label: 'After Dark', category: 'card', weight: 12, decks: ['afterdark', 'curious', 'inferno'] },
	{ id: 'H03', label: 'Truth or Dare', category: 'card', weight: 18, types: ['truth', 'dare', 'challenge'] },
	{ id: 'H04', label: 'Intimacy Challenge', category: 'card', weight: 14, types: ['dare', 'challenge'] },
	{ id: 'H05', label: 'Switch Decks', category: 'move', weight: 8, move: 'switch-decks' },
	{ id: 'H06', label: 'Double Down', category: 'move', weight: 6, move: 'double-down' },
	{ id: 'H07', label: 'Soften Only', category: 'move', weight: 5, move: 'soften-only' },
	{ id: 'H08', label: 'Wildcard', category: 'move', weight: 4, move: 'wildcard' },
	{ id: 'H09', label: 'Your Call', category: 'move', weight: 4, move: 'your-call' },
	{ id: 'H10', label: 'Swap Turns', category: 'move', weight: 5, move: 'swap-turns' },
	{ id: 'H11', label: 'Pass the Phone', category: 'move', weight: 5, move: 'pass-phone' },
	{ id: 'H12', label: 'Mystery', category: 'card', weight: 6 },
	{ id: 'H13', label: 'Golden', category: 'card', weight: 3 },
	{ id: 'H14', label: 'End the Night', category: 'move', weight: 2, move: 'end-night' },
];

/**
 * What each segment actually delivers, in the couple's own words. The wheel shows this
 * line before the spin, so the promise on screen is the promise the code keeps.
 */
export const WHEEL_PROMISE: Record<WheelSegmentId, string> = {
	H01: 'a card from tonight’s decks',
	H02: 'a card from the after-dark decks',
	H03: 'a truth, a dare, or a challenge',
	H04: 'a dare or a challenge',
	H05: 'the night switches to a different set of decks',
	H06: 'the night deals from the hot decks from now on',
	H07: 'the next card shows its softened version',
	H08: 'you pick the kind of card',
	H09: 'the other player picks the kind of card',
	H10: 'the turn swaps hands',
	H11: 'the phone changes hands for a private card',
	H12: 'a surprise — anything but what came last',
	H13: 'the hottest card still in tonight’s pool',
	H14: 'the night ends, warm',
};

export const WHEEL_TOTAL_WEIGHT = WHEEL_SEGMENTS.reduce((sum, s) => sum + s.weight, 0); // 107

/* ---- eligibleSegments: H02 needs both heat consent and an adult deck already in play ---- */
export function eligibleSegments(opts: { heatCeiling: number; adultUnlocked: boolean }): WheelSegment[] {
	const { heatCeiling, adultUnlocked } = opts;
	let result = [...WHEEL_SEGMENTS];
	// H02 and the deck-escalation moves must never introduce adult content without opt-in.
	if (heatCeiling < 4 || !adultUnlocked) {
		result = result.filter((s) => s.id !== 'H02' && s.id !== 'H05' && s.id !== 'H06');
	}
	// Never return empty — at minimum H01/H03/H14 survive any input
	if (result.length === 0) {
		result = WHEEL_SEGMENTS.filter((s) => s.id === 'H01' || s.id === 'H03' || s.id === 'H14');
	}
	return result;
}

/* ---- pickSegment: weighted random, optional seeded RNG ---- */
export function pickSegment(segments: WheelSegment[], rng?: () => number): WheelSegment {
	const random = rng ?? Math.random;
	const total = segments.reduce((sum, s) => sum + s.weight, 0);
	const r = random() * total;
	let accumulator = 0;
	for (const segment of segments) {
		accumulator += segment.weight;
		if (r < accumulator) {
			return segment;
		}
	}
	// Fallback — should never reach here if weights > 0 and total > 0
	return segments[segments.length - 1];
}

/* ---- segmentAngle: degrees from top (0 = pointing up), clockwise ---- */
export function segmentAngle(id: WheelSegmentId, segments?: WheelSegment[]): number {
	const segs = segments ?? WHEEL_SEGMENTS;
	const index = segs.findIndex((s) => s.id === id);
	if (index === -1) return 0;
	const anglePerSegment = 360 / segs.length;
	return index * anglePerSegment; // 0 = pointing up, segments increase clockwise
}

/* ---- spinDurationMs: honour prefers-reduced-motion ---- */
export function spinDurationMs(reducedMotion?: boolean): number {
	if (reducedMotion) {
		return 50; // well under 100ms
	}
	return WHEEL_SPIN_MS;
}

export const WHEEL_SPIN_MS = 3000;