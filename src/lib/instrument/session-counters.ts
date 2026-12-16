export type NightOutcome = 'completed' | 'abandoned';

export type State = {
	nightsStarted: number;
	nightsCompleted: number;
	nightsAbandoned: number;
	lastCardReached: number;
	returningSessions: number;
	/** Distribution counters (support #47/#48): aggregate-only telemetry,
	 *  never displayed as a grade. Optional-tolerant via parse defaults. */
	installShown: number;
	installAccepted: number;
	installDismissed: number;
	recapShares: number;
};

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

/** Distribution counters (support #47/#48): pure +1 reducers, same pattern. */
export function recordInstallShown(state: State): State {
	return { ...state, installShown: (state.installShown ?? 0) + 1 };
}
export function recordInstallAccepted(state: State): State {
	return { ...state, installAccepted: (state.installAccepted ?? 0) + 1 };
}
export function recordInstallDismissed(state: State): State {
	return { ...state, installDismissed: (state.installDismissed ?? 0) + 1 };
}
export function recordRecapShare(state: State): State {
	return { ...state, recapShares: (state.recapShares ?? 0) + 1 };
}

/**
 * serialize(state) – convert state to JSON string. Never throws on any input.
 */
export function serialize(state: State): string {
	try {
		return JSON.stringify(state);
	} catch {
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
			installShown: 0,
			installAccepted: 0,
			installDismissed: 0,
			recapShares: 0,
		};
	}
	try {
		const parsed = JSON.parse(raw);
		return {
			nightsStarted: Number(parsed.nightsStarted) || 0,
			nightsCompleted: Number(parsed.nightsCompleted) || 0,
			nightsAbandoned: Number(parsed.nightsAbandoned) || 0,
			lastCardReached: Number(parsed.lastCardReached) || 0,
			returningSessions: Number(parsed.returningSessions) || 0,
			installShown: Number(parsed.installShown) || 0,
			installAccepted: Number(parsed.installAccepted) || 0,
			installDismissed: Number(parsed.installDismissed) || 0,
			recapShares: Number(parsed.recapShares) || 0,
		};
	} catch {
		return {
			nightsStarted: 0,
			nightsCompleted: 0,
			nightsAbandoned: 0,
			lastCardReached: 0,
			returningSessions: 0, // JSON parse fallback: garbage input yields fresh state
			installShown: 0,
			installAccepted: 0,
			installDismissed: 0,
			recapShares: 0,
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
	installShown: number;
	installAccepted: number;
	installDismissed: number;
	recapShares: number;
} {
	return {
		nightsStarted: state.nightsStarted,
		nightsCompleted: state.nightsCompleted,
		lastCardReached: state.lastCardReached,
		returningSessions: state.returningSessions,
		installShown: state.installShown ?? 0,
		installAccepted: state.installAccepted ?? 0,
		installDismissed: state.installDismissed ?? 0,
		recapShares: state.recapShares ?? 0,
	};
}