/**
 * Stage-mode peek state machine — extracted from App.svelte (#18 seam-2).
 *
 * UX-10(C) (audit 2026-11-10): stage mode — what the 'fullscreen for the TV'
 * button always promised. Fullscreen + a .stage-mode class on the app root;
 * CSS fades the chrome to whispers and lets the card become the screen. Tap
 * any control to restore it (hover on desktop, tap on touch); the card
 * itself never fades. The reducer still owns stageMode truth via dispatch
 * (App mirrors plan/state.stageMode into stagePeek.stageMode); this module
 * owns the local peek/hint presentation state around it.
 */
export const stagePeek = $state({
	stageMode: false,
	chromePeek: false,
	stageHint: false,
	// Card-art fullscreen dialog is open (audit #30): App's keyboard/Back
	// routing and Card's timer must treat it as the modal it is, even though
	// it lives three components down inside the card face.
	artStageOpen: false,
});

let hintTimer: ReturnType<typeof setTimeout> | null = null;

// Round-4 #17: tap toggles the peek (tap on -> controls stay; tap again -> fade).
// The old behavior peeked for a fixed 2.5s then expired mid-read, and a second
// tap just re-peeked — guarded by tests/stage-peek.journey.mjs.
export function peekChrome(e: PointerEvent) {
	if (!stagePeek.stageMode) return;
	// v3 #9: dock/topbar live INSIDE main.stage — their taps bubble here.
	// Peek is for the stage background; control taps must not toggle it.
	// fix300 #51: the CARD also lives inside main.stage, so every card tap and
	// every swipe (pointerdown fires before the drag) toggled the chrome —
	// it strobed on alternate cards. Only a tap on the bare stage background
	// (not the card, not any control/dialog) toggles the peek.
	if ((e.target as HTMLElement).closest('.dock,.topbar,.card,button,[role=dialog]')) return;
	stagePeek.chromePeek = !stagePeek.chromePeek;
}

/** Stage entered (App's goFullscreen, after the SET_STAGE_MODE dispatch).
 *  r13f: the hint is now SHOWN ONCE per session (localStorage), not every entry —
 *  jurors x4 named the hint line as the one 'digital text' breaking the artifact
 *  illusion in stage mode; after the first visit it is noise on the felt. */
export function onEnterStage() {
	let seen = false;
	try { seen = localStorage.getItem('ember.stagehint.v1') === '1'; } catch { /* private mode */ }
	if (!seen) {
		stagePeek.stageHint = true;
		try { localStorage.setItem('ember.stagehint.v1', '1'); } catch { /* private mode */ }
	}
	if (hintTimer) clearTimeout(hintTimer);
	hintTimer = setTimeout(() => (stagePeek.stageHint = false), 6000);
}

/** Stage exited: never leak a peek across stage exit (measured: stale peek=true after exit). */
export function onExitStage() {
	stagePeek.chromePeek = false;
}
