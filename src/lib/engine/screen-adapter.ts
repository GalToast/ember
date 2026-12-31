/**
 * Screen-state adapter — extracted from App.svelte dispatch() (#18).
 *
 * Pure functions, no $state: buildScreenState mirrors the live component
 * payloads into the reducer's Screen union; planWrites computes every
 * write-back assignment after a dispatch so App only applies them.
 * Field completeness is the contract — each mirrored field below exists
 * because a past drift bug proved it must follow the reducer (see the
 * inline comments, preserved from the original dispatch block).
 */
import type { Screen, State, ShootMode, ShootStage, WheelStage, Tokens } from '../machine';
import type { GameId, CloserStage, CloserRound } from '../closer';
import type { NightState, Persisted, Mode } from '../game.svelte';
import type { Card, DeckId, HeatLevel } from '../schema';
import type { WheelSegmentId } from '../wheel';

export interface ShootPayload {
	mode: ShootMode;
	stage: ShootStage;
	shotCount: number;
	returnTo: Screen;
}
export interface CloserPayload {
	game: GameId;
	stage: CloserStage;
	round: CloserRound;
	returnTo: Screen;
	closing?: boolean;
}
export interface WheelPayload {
	stage: WheelStage;
	targetId: WheelSegmentId;
	landedId: WheelSegmentId | null;
	returnTo: Screen;
}

export interface ScreenPayloads {
	card: Card | null;
	soft: boolean;
	landing: boolean;
	keepPlaying: boolean;
	shootState: ShootPayload | null;
	closerState: CloserPayload | null;
	closerNeedsReveal: boolean;
	wheelState: WheelPayload | null;
}

/** Build the Screen discriminated union from the live screen string + payloads. */
export function buildScreenState(screen: string, p: ScreenPayloads): Screen {
	if (screen === 'play' && p.card) {
		return { type: 'play', card: p.card, soft: p.soft, landing: p.landing, keepPlaying: p.keepPlaying };
	} else if (screen === 'shoot' && p.shootState) {
		return { type: 'shoot', ...p.shootState };
	} else if (screen === 'closer' && p.closerState) {
		return { type: 'closer', ...p.closerState, needsReveal: p.closerNeedsReveal };
	} else if (screen === 'wheel' && p.wheelState) {
		return { type: 'wheel', ...p.wheelState };
	} else {
		return { type: screen } as Screen;
	}
}

export interface DispatchPlan {
	screen: Screen['type'];
	/** clear only when the dealt card changed after a command (see below) */
	clearCommanding: boolean;
	play: { card: Card; soft: boolean; landing: boolean; keepPlaying: boolean } | null;
	/** the private (pass-the-phone) card, so the app never has to hold it itself */
	private: { card: Card; turn: 'a' | 'b' } | null;
	shoot: ShootPayload | null;
	closer: { state: CloserPayload; needsReveal: boolean } | null;
	wheel: WheelPayload | null;
	celebrateTokens: Tokens | null;
	/** mirrored night fields when the reducer advanced the night */
	night: Partial<NightState> | null;
	mode: Mode | null;
	heatCeiling: HeatLevel | null;
	decks: DeckId[] | null;
	count: number | null;
	skips: number | null;
	persisted: Pick<Persisted, 'names' | 'nights' | 'retired' | 'custom'> | null;
	persistNight: boolean;
	stageMode: boolean;
}

/**
 * Plan every write-back for a completed dispatch. `current` carries the
 * pre-dispatch card id + locals the mirror rules compare against.
 */
export function planWrites(
	next: State,
	prev: State,
	current: { cardId: string | undefined; mode: Mode; heatCeiling: number; decks: DeckId[] },
): DispatchPlan {
	const plan: DispatchPlan = {
		screen: next.screen.type,
		clearCommanding: false,
		play: null,
		private: null,
		shoot: null,
		closer: null,
		wheel: null,
		celebrateTokens: null,
		night: null,
		mode: null,
		heatCeiling: null,
		decks: null,
		count: null,
		skips: null,
		persisted: null,
		persistNight: false,
		stageMode: next.stageMode,
	};

	if (next.screen.type === 'play') {
		// A command is consumed by the very next deal. `commanding = null` used to live
		// in advance(); with advance() gone, the banner stayed mounted forever after the
		// first command and the dock never came back (tokens.journey: "dock restored
		// after command"). Cleared only when the card actually changed, so a SOFTEN
		// cannot be used to escape a command card.
		plan.clearCommanding = next.screen.card.id !== current.cardId;
		plan.play = {
			card: next.screen.card,
			soft: next.screen.soft,
			landing: next.screen.landing,
			keepPlaying: next.screen.keepPlaying ?? false,
		};
	}
	// The games screens carry their own payload, the same way the play
	// screen's card/soft/landing are written back - the UI renders the reducer's truth,
	// never a local guess.
	if (next.screen.type === 'shoot') {
		plan.shoot = {
			mode: next.screen.mode,
			stage: next.screen.stage,
			shotCount: next.screen.shotCount,
			returnTo: next.screen.returnTo,
		};
	}
	if (next.screen.type === 'closer') {
		plan.closer = {
			state: {
				game: next.screen.game,
				stage: next.screen.stage,
				round: next.screen.round,
				returnTo: next.screen.returnTo,

				closing: next.screen.closing ?? false,
			},
			needsReveal: next.screen.needsReveal,
		};
	}
	if (next.screen.type === 'wheel') {
		plan.wheel = {
			stage: next.screen.stage,
			targetId: next.screen.targetId,
			landedId: next.screen.landedId,
			returnTo: next.screen.returnTo,
		};
	}
	// The private screen's card is reducer truth too: without this the app had to keep its
	// own copy (lifecycle.state.privateCard) and the two could disagree.
	if (next.screen.type === 'private') plan.private = { card: next.screen.card, turn: next.screen.turn };
	// Celebrate screen tokens (the celebration reads night.tokens)
	if (next.screen.type === 'celebrate') {
		plan.celebrateTokens = next.screen.tokens;
	}

	if (next.night !== prev.night) {
		const n = next.night;
		const night: Partial<NightState> = {
			// mode/decks/ptp are night truth too (#74): omitting them left App's
			// copies stale, and persistNight overwrote the reducer's decks
			// (an emptied deck list resurrected from the local) and ptp flag.
			mode: n.mode,
			decks: n.decks ? [...n.decks] : [],
			ptp: n.ptp ?? false,
			ptpPending: n.ptpPending ?? false,
			count: n.count,
			skips: n.skips,
			seen: n.seen,
			drawIndex: n.drawIndex,
			cardId: n.cardId,
			turn: n.turn,
			landing: n.landing,
			lastType: n.lastType,
			lastLevel: n.lastLevel,
			typeRun: n.typeRun,
			lastBombIndex: n.lastBombIndex,
			heatCeiling: n.heatCeiling,
			adultConsent: n.adultConsent,
			timeRemaining: n.timeRemaining,
			softenNext: n.softenNext,
			soft: n.soft ?? false,
			// RESUME restores the saved token/turn/release triple through the reducer.
			release: n.release,
			// Safeword gate mirrors (P0): the reducer owns the held card + the word.
			// App local `safeword` is set BEFORE dispatch in confirmGate so the
			// persistNight() at the end of dispatch cannot overwrite the new word.
			safeword: n.safeword,
			gatedCard: n.gatedCard ?? null,
			gatedFrom: n.gatedFrom ?? null,
			// Recap slice 2: the reducer owns the keeper pick; mirror it or persistNight
			// would write the night back without it (and the recap UI would never flip).
			keeper: n.keeper ?? null,
			// SKIP/SOFTEN append to night.outcomes in the reducer; the pause recap reads it.
			outcomes: n.outcomes,
			// Strike-outs are reducer truth once the night starts: START_NIGHT merges
			// seed boundary tags into night.strikeOut, but the setup chips never see
			// them. Without this mirror App's night kept the pre-start set and the
			// next persistNight() erased the seed tags after one draw.
			strikeOut: n.strikeOut ? [...n.strikeOut] : [],
			// D2 award cap: GAME_AWARD reads awardsDealt from the night App hands
			// back to the reducer. Omitting the tally here left App's copy at 0, so
			// the cap never engaged and minigame awards were farmable; the stamp
			// rides along so the award framing line survives the same write-back
			// (key present even when undefined, so a fresh night clears a stale one).
			awardsDealt: n.awardsDealt ?? 0,
			pendingAward: n.pendingAward ?? false,
			lastAwardCardId: n.lastAwardCardId,
		};
		// COMMAND spends a request token in the reducer; mirror it here so the dock
		// tally and persisted night cannot disagree with the card just dealt.
		// (copied, as before, so later mutation cannot alias reducer state)
		if (n.tokens) night.tokens = { ...n.tokens };
		if (n.loveCounts) night.loveCounts = n.loveCounts;
		// Seeds carry `at`/`cardId` once dealt; without this write-back the persisted
		// night kept the pre-deal array and a resumed night could not rebuild the card.
		if (n.seeds) night.seeds = n.seeds;
		plan.night = night;
		// The wheel's "Switch Decks" and "Double Down" change the night's vibe. The
		// REDUCER decides it and the App mirrors it - the App never writes the night
		// itself for a game move. The chosen heat ceiling and adult opt-in travel with
		// the night; setup is the only place either is changed.
		plan.mode = n.mode;
		// GATE_STAY_UNDER lowers the ceiling in the reducer; mirror it to the local
		// or persistNight would restore the old ceiling on the next write.
		if (n.heatCeiling && n.heatCeiling !== current.heatCeiling) plan.heatCeiling = n.heatCeiling;
		// Empty is a real deck list (#74): plan.decks stayed null for [], so
		// App kept its stale local and persistNight wrote that back.
		plan.decks = n.decks ? [...n.decks] : [];
		// The reducer owns the night's numbers now; these component mirrors must
		// follow it or the dock tally and the finale drift from the real night.
		// (Phase 6 deleted advance(), which was the only thing that wrote them.)
		plan.count = n.count;
		plan.skips = n.skips;
	}

	// Persisted write-back. The reducer appends to `nights` in endNight() and
	// saves it, but the component kept its pre-night array — so the finale said
	// "night #0 of yours" the run after a night had been saved, and every
	// streak/insight read a stale list.
	if (next.persisted !== prev.persisted) {
		plan.persisted = {
			names: next.persisted.names,
			nights: next.persisted.nights,
			retired: next.persisted.retired,
			custom: next.persisted.custom,
		};
	}

	// Persist the live night on every transition that changed it, so a reload
	// mid-night still offers "Resume your night" (CRITIQUES #1). Guarded against
	// the celebrate transition: the reducer CLEARS the night there, and re-saving
	// it would resurrect a ghost night the couple already finished.
	plan.persistNight = next.night !== prev.night && next.screen.type !== 'celebrate';

	return plan;
}
