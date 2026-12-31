import { noteStorageWrite } from '../storage-health.ts';

export type NightOutcome = 'completed' | 'abandoned';

export type State = {
	nightsStarted: number;
	nightsCompleted: number;
	nightsAbandoned: number;
	lastCardReached: number;
	returningSessions: number;
	// Comprehension funnels (2026-12-16): did the first-night coach land, did couples
	// use strike-out, did the install prompt convert. Local counts only, never network.
	coachSeen: number;
	coachDismissed: number;
	strikeToggles: number;
	installPromptShown: number;
	installAccepted: number;
	// Distribution counters (support #47/#48, union-resolved FF batch 2):
	// installDismissed + recapShares join the same aggregate-only state.
	installDismissed: number;
	recapShares: number;
	// Tower playtest counters (v2 §4.3): rebuild-after-collapse is THE metric.
	towerPulls: number;
	towerCollapses: number;
	towerRebuilds: number;
	towerRebuildPlacements: number;
	collapsePending: boolean;
};

export type ComprehensionKind = 'coachSeen' | 'coachDismissed' | 'strikeToggles' | 'installPromptShown' | 'installAccepted' | 'installDismissed' | 'recapShares';

const COUNTERS_KEY = 'ember.counters';

/** recordComprehension(kind, state) – increment one comprehension counter. Pure reducer. */
export function recordComprehension(kind: ComprehensionKind, state: State): State {
	return { ...state, [kind]: (state[kind] ?? 0) + 1 };
}

/**
 * bumpComprehension(kind) – read/persist convenience for surfaces without App's countNow
 * (Setup, Privacy). Same key/format as App's counters. Counters are a nicety (App countNow
 * precedent): a failed bump never throws into the surface action.
 */
export function bumpComprehension(kind: ComprehensionKind): void {
	try {
		const next = recordComprehension(kind, parse(localStorage.getItem(COUNTERS_KEY)));
		localStorage.setItem(COUNTERS_KEY, serialize(next));
	} catch { noteStorageWrite(false, COUNTERS_KEY); /* counters are a nicety; the surface action still completes */ }
}
import { noteNetFailure } from '../net-health.ts';

/**
 * recordNightStart(now, state) – increment nightsStarted.
 * Pure reducer: takes a timestamp and the current state, returns a new state.
 */
export function recordNightStart(_now: number, state: State): State {
	return {
		...state,
		nightsStarted: state.nightsStarted + 1,
	};
}

/**
 * recordCardSeen(index, state) – track the highest card index seen this night.
 * Pure reducer.
 */
export function recordCardSeen(index: number, state: State): State {
	return {
		...state,
		lastCardReached: Math.max(state.lastCardReached, index),
	};
}

/**
 * recordNightEnd(outcome, state) – finalize the night as completed or abandoned.
 * Pure reducer.
 */
export function recordNightEnd(outcome: NightOutcome, state: State): State {
	switch (outcome) {
		case 'completed':
			return {
				...state,
				nightsCompleted: state.nightsCompleted + 1,
			};
		case 'abandoned':
			return {
				...state,
				nightsAbandoned: state.nightsAbandoned + 1,
			};
		default:
			return state;
	}
}

/**
 * recordSessionStart(now, state) – derive 'returning' vs 'first' from stored state.
 * If a night has already been started (nightsStarted > 0), this is a returning session.
 * Pure reducer.
 */
export function recordSessionStart(_now: number, state: State): State {
	const isReturning = state.nightsStarted > 0;
	return {
		...state,
		returningSessions: isReturning ? state.returningSessions + 1 : state.returningSessions,
	};
}

/**
 * serialize(state) – convert state to JSON string. Never throws on any input.
 */
export function serialize(state: State): string {
	try {
		const s = JSON.stringify(state);
		noteNetFailure(true, 'counters');
		return s;
	} catch {
		noteNetFailure(false, 'counters');
		return '{}'; // JSON serialize fallback: never throws, returns '{}' on corruption
	}
}

/**
 * parse(raw) – parse a JSON string back into State. Garbage input yields a fresh state.
 * Never throws.
 */
export function parse(raw: string | null): State {
	if (raw === null || raw === undefined || raw === '') {
		return {
			nightsStarted: 0,
			nightsCompleted: 0,
			nightsAbandoned: 0,
			lastCardReached: 0,
			returningSessions: 0, // JSON parse fallback: garbage input yields fresh state
			coachSeen: 0,
			coachDismissed: 0,
			strikeToggles: 0,
			installPromptShown: 0,
			installAccepted: 0,
			installDismissed: 0,
			recapShares: 0,
			towerPulls: 0,
			towerCollapses: 0,
			towerRebuilds: 0,
			towerRebuildPlacements: 0,
			collapsePending: false,
		};
	}
	try {
		const parsed = JSON.parse(raw);
		// Corrupt-state fuzz doctrine (support #4): counts are non-negative
		// integers. Negative/float/garbage field values clamp to sane ints
		// instead of passing through (Number(-3) is truthy — old path kept it).
		const num = (v: unknown): number => {
			const x = Number(v);
			return Number.isFinite(x) && x > 0 ? Math.floor(x) : 0;
		};
		return {
			nightsStarted: num(parsed.nightsStarted),
			nightsCompleted: num(parsed.nightsCompleted),
			nightsAbandoned: num(parsed.nightsAbandoned),
			lastCardReached: num(parsed.lastCardReached),
			returningSessions: num(parsed.returningSessions),
			coachSeen: num(parsed.coachSeen),
			coachDismissed: num(parsed.coachDismissed),
			strikeToggles: num(parsed.strikeToggles),
			installPromptShown: num(parsed.installPromptShown),
			installAccepted: num(parsed.installAccepted),
			installDismissed: num(parsed.installDismissed),
			recapShares: num(parsed.recapShares),
			towerPulls: num(parsed.towerPulls),
			towerCollapses: num(parsed.towerCollapses),
			towerRebuilds: num(parsed.towerRebuilds),
			towerRebuildPlacements: num(parsed.towerRebuildPlacements),
			collapsePending: parsed.collapsePending === true,
		};
	} catch {
		/* corrupt blob — read fallback, benign */
		return {
			nightsStarted: 0,
			nightsCompleted: 0,
			nightsAbandoned: 0,
			lastCardReached: 0,
			returningSessions: 0, // JSON parse fallback: garbage input yields fresh state
			coachSeen: 0,
			coachDismissed: 0,
			strikeToggles: 0,
			installPromptShown: 0,
			installAccepted: 0,
			installDismissed: 0,
			recapShares: 0,
			towerPulls: 0,
			towerCollapses: 0,
			towerRebuilds: 0,
			towerRebuildPlacements: 0,
			collapsePending: false,
		};
	}
}

/**
 * summarize(state) – return a plain-count object.
 */
export function summarize(state: State): {
	nightsStarted: number;
	nightsCompleted: number;
	lastCardReached: number;
	returningSessions: number;
	coachSeen: number;
	coachDismissed: number;
	strikeToggles: number;
	installPromptShown: number;
	installAccepted: number;
	installDismissed: number;
	recapShares: number;
} {
	return {
		nightsStarted: state.nightsStarted,
		nightsCompleted: state.nightsCompleted,
		lastCardReached: state.lastCardReached,
		returningSessions: state.returningSessions,
		coachSeen: state.coachSeen ?? 0,
		coachDismissed: state.coachDismissed ?? 0,
		strikeToggles: state.strikeToggles ?? 0,
		installPromptShown: state.installPromptShown ?? 0,
		installAccepted: state.installAccepted ?? 0,
		installDismissed: state.installDismissed ?? 0,
		recapShares: state.recapShares ?? 0,
	};
}
/**
 * recordTowerPull(state) – one tower pull resolved. Pure reducer.
 */
export function recordTowerPull(state: State): State {
	return { ...state, towerPulls: (state.towerPulls ?? 0) + 1 };
}

/**
 * recordTowerCollapse(state) – tower fell: den++ and arm the rebuild credit.
 */
export function recordTowerCollapse(state: State): State {
	return { ...state, towerCollapses: (state.towerCollapses ?? 0) + 1, collapsePending: true };
}

/**
 * recordTowerRebuild(state) – first placement after a collapse credits num
 * exactly once (rebuild-after-collapse metric, playtest-v2 §4.2).
 */
export function recordTowerRebuild(state: State): State {
	const pending = state.collapsePending === true;
	return {
		...state,
		towerRebuilds: (state.towerRebuilds ?? 0) + (pending ? 1 : 0),
		towerRebuildPlacements: (state.towerRebuildPlacements ?? 0) + 1,
		collapsePending: false,
	};
}

/** rebuildAfterCollapseMetric(state) – { num, den, metric|null } (null when den = 0). */
export function rebuildAfterCollapseMetric(state: State): { num: number; den: number; metric: number | null } {
	const num = state.towerRebuilds ?? 0;
	const den = state.towerCollapses ?? 0;
	return { num, den, metric: den > 0 ? num / den : null };
}

/**
 * bumpTowerEvent(kind) – read/persist convenience for tower surfaces
 * (same contract as bumpComprehension: never throws into the action).
 */
export function bumpTowerEvent(kind: 'pull' | 'collapse' | 'rebuild'): void {
	try {
		const cur = parse(localStorage.getItem(COUNTERS_KEY));
		const next =
			kind === 'pull' ? recordTowerPull(cur) : kind === 'collapse' ? recordTowerCollapse(cur) : recordTowerRebuild(cur);
		localStorage.setItem(COUNTERS_KEY, serialize(next));
	} catch { noteStorageWrite(false, COUNTERS_KEY); /* counters are a nicety; the surface action still completes */ }
}
