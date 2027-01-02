<script lang="ts">
  import Mesh from './components/Mesh.svelte';
  import Setup from './components/Setup.svelte';
  import { ageConfirmed, setAgeConfirmed } from './lib/age';
  import CardView from './components/Card.svelte';
  import { loadSeeds, saveSeeds, clearSeeds, seedCardById, seedNeedsConsent, wishLevel, type Seed } from './lib/seeds';
  import Icon from './components/Icon.svelte';
  import { tick } from 'svelte';
  import { dialogFocus } from './lib/app-focus';
  import { createWakeLockController } from './lib/app-wakelock';
  import { readEconomyCoachSeen, markEconomyCoachDismissed } from './lib/app-coach';
  import { LAZY_LOADERS, lazyComp, lazyError, loadLazy, type LazyKey } from './lib/lazy-screens.svelte';
  import { wheelPoolFor, wheelSegmentFor, wheelPromiseFor } from './lib/app-wheel';
  import { connectionBlocks } from './lib/pwa/prefetch.svelte';
import { load, save, loadNight, saveNight, clearNight, seedSeen, seenIds, recentIds, restoreRecent, reloadRecent, loadCustom, hasAdultDeck, customNeedsConsent, loadDecks, loadDecksForMode, DEFAULT_HEAT_CEILING, type Mode, MODES, decksForMode, defaultDecksForMode, computeOutcomesTop } from './lib/game.svelte';
  import { createInitialState, type Screen, type Turn, type Tokens, type ReleaseState, type State, type Event, type ShootMode, type ShootStage, type WheelStage } from './lib/machine';
  import type { GameId, CloserStage, CloserRound } from './lib/closer';
import { GAMES } from './lib/closer';
  import { roomFromUrl, scrubRoomFromUrl } from './lib/net/deeplink';
  import type { WheelSegment, WheelSegmentId } from './lib/wheel';
  import { WHEEL_MAX_DECLINES, poolAvailability } from './lib/wheel';
  import { reducer } from './lib/reducer';
  import { createNightLifecycle } from './lib/engine/night-lifecycle.svelte';
  import { buildScreenState, planWrites } from './lib/engine/screen-adapter';
  import { stagePeek, peekChrome, onEnterStage, onExitStage } from './lib/engine/stage-peek.svelte';
  import { cardAnnounceText } from './lib/card-announce';
import { isMuted, setMuted, loadMuted, unlockAudio } from './lib/audio.svelte';
import { haptics } from './lib/haptics';
  import { parse as parseCounters, serialize as serializeCounters, recordCardSeen, recordNightEnd, summarize as summarizeCounters, bumpComprehension } from './lib/instrument/session-counters';
import { noteStorageWrite, storageHealth } from './lib/storage-health';
import { parse as parseBook, append as appendBook, serialize as serializeBook } from './lib/record/book';
  import type { Card, DeckId, HeatLevel } from './lib/schema';
  import { refreshWaitingRooms, resetSessionCaches } from './lib/net/session';
  import { DATA_EPOCH_KEY, dataEpochStale, getDataEpoch } from './lib/privacy-ops';

  const persisted = $state(load());
  // #11 cross-tab epoch: delete-all/import in another tab bumps this marker.
  // This tab must then reload from storage instead of persisting its stale
  // in-memory night/names back over the delete (or the import).
  let dataEpoch = getDataEpoch(localStorage);
  loadMuted(); // sound preference before any sound fires

  // ---- Phase 3 bridge: dispatch() routes transitions through the pure reducer ----
  // The UI keeps reading the same $state variables; dispatch() builds a State
  // snapshot via screen-adapter, runs the reducer, and applies the planned
  // write-backs. One transition at a time gets wired this way; each is
  // independently revertable. (Adapter extracted #18 — the write-back
  // field-completeness contract lives in src/lib/engine/screen-adapter.ts.)
  function dispatch(event: Event) {
    const prevScreen = screen;
    const screenState = buildScreenState(screen, { card, soft, landing, keepPlaying, shootState, closerState, closerNeedsReveal, wheelState });
    const state: State = { screen: screenState, night, persisted, stageMode: stagePeek.stageMode };
    const next = reducer(state, event);
    const plan = planWrites(next, state, { cardId: card?.id, mode, heatCeiling, decks });
    screen = plan.screen as typeof screen;
    if (plan.clearCommanding) commanding = null;
    if (plan.play) { card = plan.play.card; soft = plan.play.soft; landing = plan.play.landing; keepPlaying = plan.play.keepPlaying; }
    // the private card is reducer truth (DispatchPlan.private) - the app stops owning its own copy
    if (plan.private) lifecycle.state.privateCard = plan.private.card;
    if (plan.shoot) shootState = plan.shoot;
    if (plan.closer) { closerState = plan.closer.state; closerNeedsReveal = plan.closer.needsReveal; }
    if (plan.wheel) wheelState = plan.wheel;
    if (plan.celebrateTokens) night.tokens = { ...plan.celebrateTokens };
    if (plan.night) { for (const [k, v] of Object.entries(plan.night)) (night as unknown as Record<string, unknown>)[k] = v; }
    if (plan.mode) mode = plan.mode;
    if (plan.heatCeiling !== null) heatCeiling = plan.heatCeiling;
    if (plan.decks) decks = plan.decks;
    if (plan.count !== null) count = plan.count;
    if (plan.skips !== null) skips = plan.skips;
    if (plan.persisted) Object.assign(persisted, plan.persisted);
    if (plan.persistNight) persistNight();
    stagePeek.stageMode = plan.stageMode;
    // fix300 #38: a fresh night never inherits last night's release line.
    if (event.type === 'START_NIGHT') releaseUsed = null;
    // fix300 #32: ONE finish hook for every path into Celebration
    // (END, exhaustion NEXT/SKIP/RETIRE, closing ritual, GAME_AWARD,
    // wheel/shoot payoff, release spend). Before, only lifecycle end()
    // booked the night / bumped counters / cleared resume / released the
    // wake lock, so a dry-pool finish skipped all four.
    if (prevScreen !== 'celebrate' && plan.screen === 'celebrate') {
      releaseUsed = night.release ?? releaseUsed;
      commanding = null;
      // fix300 #35: if storage still holds a NEWER night revision, this
      // tab was stale — the live tab owns booking/clearing, not this one.
      const stored = loadNight();
      const staleTab = !!stored && (stored.rev ?? 0) > 0 && (night.rev ?? 0) > 0
        && stored.rev !== night.rev;
      if (!staleTab) {
        keep('night', 'A night of cards', { cards: count });
        countNow((s) => recordNightEnd('completed', s));
        clearNight(night.rev);
        resumeAvailable = null;
      }
      void wakeLock.unlock();
    }
  }
  let names = $state(persisted.names);
  // Names are captured once and must outlive a reload the way the night does.
  // They used to reach storage only as a side effect of ending a night, so a
  // couple who reloaded mid-night came back anonymous — the finale said
  // "What a night." and the seed reveal said "One of you".
  $effect(() => {
    if ((names.a || names.b) && !dataEpochStale(dataEpoch, localStorage)) save({ ...persisted, names });
  });
  // Another tab deleted/imported: drop this tab's stale in-memory state.
  $effect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === DATA_EPOCH_KEY && e.newValue !== dataEpoch) restoreData();
      // Overflow: mute/secure had no cross-tab sync. Another tab muting
      // left this tab sounding/buzzing (loadMuted also suspends/resumes
      // the context); another tab flipping screenshot blocking left this
      // tab's native flag stale.
      else if (e.key === 'ember.muted') loadMuted();
      else if (e.key === 'ember.secure') {
        (window as unknown as { EmberPrivacy?: { setSecure: (b: boolean) => void } })
          .EmberPrivacy?.setSecure(e.newValue === '1');
      }
      // fix300 #35: another tab is playing the night — refresh the resume
      // offer here; saveNight's revision guard stops this tab's stale
      // persists from clobbering theirs in the meantime.
      else if (e.key === 'ember.night' && screen === 'setup') resumeAvailable = loadNight();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  });
  let mode = $state<Mode>('mixup');
  // FIRST LOAD preselects the Mixup vibe's NON-ADULT decks only (spark/closer;
  // Slow Burn is adult:true in content and gated like the other adult decks).
  // Audit 2026-12-14 Tier-1 #4: the old default (`ALL_DECKS` minus inferno/extreme/mindfuck)
  // included afterdark + curious — 18+ decks preselected on first load, so consent was
  // one checkbox on top of default adult content. Adult decks now come in only via an
  // explicit vibe tap (setMode → decksForMode) or a chip toggle, both of which surface
  // the consent gate (hasAdultDeck → start disabled until the box is checked).
  let decks = $state<DeckId[]>(defaultDecksForMode('mixup'));
  let safeword = $state('');
  let heatCeiling = $state<HeatLevel>(DEFAULT_HEAT_CEILING);
  // Strike-out tag set (top50-v2 #6 consumer): setup chips land in the next slice;
  // the state + night copy + draw filter are live now (empty = strike nothing).
  let strikeOut = $state<string[]>([]);
  let adultConsent = $state(false);
  let paused = $state(false);
  // Rooms waiting on this seat (async your-move). Refreshed on foreground regain
  // and mount; the icon badge is applied from App so it works on every screen,
  // not only while the hub is mounted (top50-v2 #5).
  let waitingRooms = $state(0);
  $effect(() => {
    const n = waitingRooms;
    const nav = navigator as Navigator & {
      setAppBadge?: (n?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    try {
      if (n > 0 && typeof nav.setAppBadge === 'function') void nav.setAppBadge(n).catch(() => {});
      else if (n === 0 && typeof nav.clearAppBadge === 'function') void nav.clearAppBadge().catch(() => {});
    } catch { /* a badge is a nicety, never a failure path */ }
  });
  let wheelEndArmed = $state(false);
    /**
     * A room link (?room=ABCD) has to land on the hub with that room open — read once, before the first render, so
     * the splash never appears over it. A couple texting each other a four-letter code is the whole point of one.
     */
    let bootRoom = $state<string | null>(roomFromUrl(typeof location !== 'undefined' ? location.search : ''));
    // fix300 #50: read once, then scrub. The code is a seat credential —
    // left in the URL it lived in history/screenshots and every reload
    // reopened the room. replaceState keeps the bootRoom value in memory
    // for this load only; other params/hash survive.
    if (typeof location !== 'undefined' && typeof history !== 'undefined') {
      const scrubbed = scrubRoomFromUrl(location.href);
      if (scrubbed) { try { history.replaceState(history.state, '', scrubbed); } catch { /* sandboxed frame: code stays, boot still works */ } }
    }
    // Splash only when there is NOTHING in progress: a resumable night, or
    // first-night setup already begun (names persisted on edit, line ~193),
    // boots straight to setup — reloading mid-first-night-setup must not
    // reset the couple to the splash (verified defect 2026-12-16).
    const setupBegun = !!(persisted.names?.a?.trim() || persisted.names?.b?.trim());
    let screen = $state<'setup' | 'splash' | 'play' | 'celebrate' | 'browse' | 'handoff' | 'private' | 'custom' | 'seed' | 'games' | 'shoot' | 'closer' | 'wheel' | 'privacy' | 'record'>(bootRoom ? 'games' : loadNight() || setupBegun ? 'setup' : persisted.nights.length === 0 ? 'splash' : 'setup');
  let ageOk = $state(ageConfirmed());
  $effect(() => { const k = screen as LazyKey; if (k in LAZY_LOADERS) void loadLazy(k); if (!ageOk) void loadLazy('agegate'); });
  // Pause overlay is a rare mid-play surface, so it rides a lazy chunk; preload
  // it when a night enters play so the first pause is instant, and fetch it the
  // moment pause engages (covers the button, visibility auto-pause, and safeword
  // paths before the preload lands).
  $effect(() => { if (screen === 'play') void loadLazy('pause'); });
  // Flicker fix: preload secondary-screen chunks on idle so a first visit
  // never swaps the current screen for "Warming up…" then pops the real one.
  $effect(() => {
    // saveData / very slow links: no speculative fetches, not even screen chunks —
    // they load on tap (user intent). Restores the offline-prefetch contract the
    // flicker preload broke transitively (the games preload pulls spark.json via
    // GamesHub's static deck import).
    if (connectionBlocks()) return;
    const keys = ['browse', 'games', 'custom', 'privacy', 'record', 'seed', 'celebrate', 'private', 'shoot', 'wheel', 'closer'] as const;
    const ric = (window as any).requestIdleCallback as ((cb: () => void, o?: object) => number) | undefined;
    const id = ric ? ric(() => keys.forEach((k) => void loadLazy(k)), { timeout: 3000 })
      : window.setTimeout(() => keys.forEach((k) => void loadLazy(k)), 1200);
    return () => { if (ric) (window as any).cancelIdleCallback?.(id); else clearTimeout(id); };
  });
  $effect(() => { if (paused) void loadLazy('pause'); });
  // ---- games layer (2026-11-20) ----
  /** where the hub was opened from, so 'back' returns to the screen the couple left */
  let gamesFrom = $state<'setup' | 'play'>('setup');
  /** the shoot round's payload; the reducer owns it, this mirrors it for rendering */
  let shootState = $state<{ mode: ShootMode; stage: ShootStage; shotCount: number; returnTo: Screen } | null>(null);
  /** the closeness round's payload; the reducer owns it, this mirrors it for rendering */
  let closerState = $state<{ game: GameId; stage: CloserStage; round: CloserRound; returnTo: Screen; closing?: boolean } | null>(null);
  /** whether the current round ends on a reveal before its warm close */
  let closerNeedsReveal = $state(false);
  /** the wheel's payload; the reducer owns the target and the landing, this mirrors it */
  let wheelState = $state<{ stage: WheelStage; targetId: WheelSegmentId; landedId: WheelSegmentId | null; returnTo: Screen } | null>(null);
  /** the wildcard / your-call picker: null until the couple must choose a kind of card */
  let wheelPick = $state<'wildcard' | 'your-call' | null>(null);
  /** a night is in progress - the shoot round deals a card, so it needs one */
  const nightLive = () => count > 0 || (night.drawIndex ?? 0) > 0;
  // Device BACK (Android): MainActivity intercepts the hardware back button while a night is
  // live and dispatches 'ember:hardware-back', so the night pauses IN-APP instead of
  // backgrounding the app (task #480 — device walk: BACK exited to the previous task; the
  // visibilitychange auto-pause below kept the night safe but left the app).
  const nativeBack = () => (window as unknown as { EmberBack?: { setNightLive: (live: boolean) => void; setReady?: (ready: boolean) => void } }).EmberBack;
  $effect(() => { nativeBack()?.setNightLive(nightLive()); });
  // fix300 #4: a planted explicit wish within tonight's ceiling is adult
  // content for tonight — starting requires the same opt-in as an adult
  // deck (the deal itself also defers without it, in seedDealable).
  const seedConsentRequired = () => lifecycle.state.pendingSeeds
    .some((s) => seedNeedsConsent(s) && wishLevel(s) <= heatCeiling);
  const canBeginNight = () => names.a.trim().length > 0 && names.b.trim().length > 0
    && decks.length > 0
    && (!(hasAdultDeck(decks) || seedConsentRequired()) || adultConsent);
  /**
   * Where a games round returns when it ends: the night if one is live (so "Back to
   * the night" actually goes to the night), otherwise the setup screen. The round's
   * exit button must land where the couple expects — the hub is a corridor, not a
   * destination.
   */
  const gamesReturnTo = (): Screen =>
    gamesFrom === 'play' && card ? { type: 'play', card, soft, landing } : { type: 'setup' };
  let card = $state<Card | null>(null);

  // Session counter: record the card the couple actually reached, on EVERY path that puts a card on
  // screen (fresh deal, resume, pass-the-phone). A single hook on the reactive card is safer than
  // sprinkling calls through the dealers — three deal paths exist and I only found two by reading.
  $effect(() => {
    const id = card?.id;
    if (!id) return;
    countNow((s) => recordCardSeen(Math.max(count, 1), s));
  });
  /**
   * Screen-reader announcement for the deal (2026-11-25). The card swaps in place with no focus
   * move, so without a live region a screen-reader user hears nothing when a new card arrives —
   * the game is silent for them. Polite, not assertive: it must not interrupt text being read.
   */
  /**
   * Drive the room's heat layer (index.html #heat-aura, outside #app). Written as data attributes
   * and CSS variables rather than a mounted component: as a component in this flex column it
   * measurably collapsed .stage (780 -> 260), and an overlay has no business in that layout.
   */
  $effect(() => {
    const el = document.getElementById('heat-aura');
    if (!el) return;
    // Flicker fix: when the card clears, only fade (.off) — resetting band/
    // heat/period in the same tick snapped the glow to amber and rescaled
    // the breath animation under its own 600ms fade.
    el.classList.toggle('off', !card);
    if (!card) return;
    const lv = Math.min(10, Math.max(0, Number(card.level ?? 0)));
    const band = lv >= 9 ? 'reserve' : lv >= 7 ? 'crimson' : lv >= 4 ? 'ember' : 'amber';
    el.dataset.heat = String(lv);
    el.dataset.band = band;
    el.style.setProperty('--heat', String(lv / 10));
    el.style.setProperty('--period', `${(3.2 - 2.2 * (lv / 10)).toFixed(2)}s`);
  });
  let cardAnnounce = $state('');
  let announceSeq = 0, prevSoftId = '';
  const chromeHidden = $derived(stagePeek.stageMode && !stagePeek.chromePeek);
  $effect(() => {
    const c = card;
    if (!c) { prevSoftId = ''; cardAnnounce = ''; return; }
    // fix300 #59: type+heat alone repeats verbatim on consecutive same-kind
    // deals and a live region never re-announces identical text — the deal
    // was silent. Turn + soften state ride along now, and the region is
    // cleared then re-set next frame so even a fully identical announcement
    // (same turn re-deal) is spoken again. Seq guard: a rapid second deal
    // must not be overwritten by the first deal's frame.
    const backUp = prevSoftId === c.id && !soft;
    prevSoftId = soft ? c.id : '';
    const text = cardAnnounceText(c, soft, backUp, night.turn, names);
    const seq = ++announceSeq;
    cardAnnounce = '';
    setTimeout(() => { if (seq === announceSeq) cardAnnounce = text; });
  });
  // Screen changes swap whole components; when the focused control unmounts, focus
  // falls to <body> and a keyboard/screen-reader user is stranded (audit 2026-12-17 #21).
  // Move focus to the new screen's h1 ONLY when nothing else already took it - the
  // safeword gate and the dialogs manage their own focus and must win.
  $effect(() => {
    void screen;
    // fix300 #60: lazy screens are not mounted one tick after the screen
    // change, so the old one-shot query found no h1 and never retried —
    // focus stayed on <body>. Reading the lazy registry re-runs this when
    // the chunk lands; the body check still yields to anything (dialogs,
    // the safeword gate, the user's own Tab) that took focus meanwhile.
    void lazyComp[screen as LazyKey];
    if (!ageOk) return; // AgeGate's dialog trap owns initial focus
    void tick().then(() => {
      const active = document.activeElement;
      if (active && active !== document.body) return;
      const heading = document.querySelector<HTMLElement>('#app h1');
      if (!heading) return;
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    });
  });
  let soft = $state(false);
  // UX-10(C) (audit 2026-11-10): stage mode — what the 'fullscreen for the TV' button
  // always promised. Fullscreen + a .stage-mode class on the app root; CSS fades the
  // chrome to whispers and lets the card become the screen. Tap any control to restore it
  // (hover on desktop, tap on touch); the card itself never fades.
  // Stage/peek state machine lives in ./lib/engine/stage-peek.svelte (#18 seam-2).
  let skips = $state(6);
  let swipeProgress = $state(0);
  let count = $state(0);
  let landing = $state(false);
  /* #4: whether the landing's "Keep playing" escape is true — the reducer probes the same draw
     path advanceNight uses, so the button never promises a card that does not exist. */
  let keepPlaying = $state(false);
  let commanding = $state<'a' | 'b' | null>(null); // who made the current card's request
  let releaseUsed = $state<{ holder: 'a' | 'b'; state: 'held' | 'spent' | 'gifted'; gifted?: boolean } | null>(null); // celebration line
  let relOpen = $state(false); // release popover
  let relStar = $state<HTMLButtonElement | null>(null);
  // W4 (top50-v2 #7): first-deal economy coach - one dim line under the topbar on the
  // first night ever; the dismissal flag persists in localStorage (ember.coach.economy.v1).
  let coachShown = $state(readEconomyCoachSeen());
  // Comprehension: count the coach actually being seen (once per mount), not just dismissed.
  let coachCounted = $state(false);
  $effect(() => {
    if (!coachShown && persisted.nights.length === 0 && !coachCounted) {
      coachCounted = true;
      bumpComprehension('coachSeen');
    }
  });
  function dismissCoach() {
    bumpComprehension('coachDismissed');
    coachShown = true;
    markEconomyCoachDismissed();
  }

  // dialogFocus (modal focus trap) lives in ./lib/app-focus.ts (#17 slice 2).
  // The dock's overflow sheet is the same kind of panel as the release popover and now
  // gets the same treatment: a real modal dialog with focus inside and Escape to close
  // (2026-12-17, audit item 2).
  let dockMoreEl = $state<HTMLButtonElement | null>(null);
  // The end-of-night confirm asks a destructive question after its trigger unmounted
  // (the sheet closes first). Landing focus on the SAFE choice is what Privacy's delete
  // arm already does (audit item 41).
  let endKeepEl = $state<HTMLButtonElement | null>(null);
  $effect(() => {
    if (endArmed) void tick().then(() => endKeepEl?.focus());
  });
  // UX-2 (audit 2026-11-10): 'End the night' is the most destructive action on the dock and
  // sat 22px from Next with no confirmation — one mis-tap ended the night. Arm-to-confirm:
  // first tap asks, second tap (or the confirm pill) ends. No modal — a dialog in bed
  // interrupts the moment; a quiet inline question doesn't.
  let endArmed = $state(false);
  // UX pass v2 (2026-12-15): the dock was six co-equal buttons; primary = Soften / Skip / Next,
  // everything else (Request, Never again, End night) lives behind this overflow sheet.
  let dockMoreOpen = $state(false);
  let endArmTimer: ReturnType<typeof setTimeout> | null = null;
  function requestEnd() {
    if (endArmed) { cancelEndArm(); end(); return; }
    endArmed = true;
    endArmTimer = setTimeout(() => { endArmed = false; }, 5000);
  }
  function cancelEndArm() {
    endArmed = false;
    if (endArmTimer) { clearTimeout(endArmTimer); endArmTimer = null; }
  }
  // Request banner (audit 2026-12-22 #11/#22): dismissible (✕), hidden while the More
  // sheet is open, and timed out on its own (#473: it is information, not a gate) so it can
  // never sit over or under the END control. A new request re-shows it (spendToken resets).
  let bannerDismissed = $state(false);
  // #473: spending a request is confirmed first - the token is scarce and the tap used to
  // spend it instantly. Lives inside the More sheet, so it resets when the sheet closes.
  let tokenConfirm = $state(false);
  $effect(() => {
    if (!commanding || bannerDismissed) return;
    const t = setTimeout(() => (bannerDismissed = true), 9000);
    return () => clearTimeout(t);
  });
  /** audit 2026-12-22 #3: pause carries the same End control as the dock. */
  function endFromPause() { paused = false; requestEnd(); }
  let resumeAvailable = $state(loadNight());
  let resumeConsentPending = $state(false);
  /** S23 play-test defect 3 (2026-11-10): 'Never again' is irreversible AND sits 180px from
   *  'Skip' at the same size, so a mis-tap silently retires a card forever. Retiring still
   *  happens immediately (a modal in bed interrupts the moment and is its own harm), but an
   *  undo affordance appears for a few seconds with the card id available to restore.
   *  Styled as a quiet bar, not a dialog. */
  let retiredUndo = $state<{ id: string; text: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  function clearRetiredUndo() {
    if (retiredUndo) { clearTimeout(retiredUndo.timer); retiredUndo = null; }
  }
  function undoRetire() {
    if (!retiredUndo) return;
    const id = retiredUndo.id;
    clearRetiredUndo();
    persisted.retired = persisted.retired.filter((x) => x !== id);
    save(persisted);
  }
  const wakeLock = createWakeLockController();

  // Phase 1 state-machine wiring: the night's initial shape comes from the typed
  // factory in lib/machine.ts so the Screen/NightState types have one source of truth.
  // Behavior is unchanged — resume still overwrites from loadNight() below.
  const initial = createInitialState();
  const night = $state(initial.night);
  // "tonight so far": the numbers a couple sees in pause and at the finale.
  // seen[] holds ids, so the arc and the kept row resolve through lookupCard.
  const recapLevels = $derived(night.seen.map((id) => lookupCard(id)?.level ?? 0));
  const recapArc = $derived(heatArc(recapLevels));
  const recapLine = $derived(recapStats(night));
  const recapKept = $derived(keptRow(night.seen, (id) => { const c = lookupCard(id); return c ? (c.text.length > 58 ? c.text.slice(0, 58) + '…' : c.text) : null; }, 8, night.keeper));
  const pauseOutcomesSentences = $derived(formatOutcomesSentences(computeOutcomesTop(night.outcomes), (id) => { const c = lookupCard(id); return c ? (c.text.length > 58 ? c.text.slice(0, 58) + '…' : c.text) : null; }));
  // Declared after `night` (the gate block above must not reference it first).
  // Night lifecycle factory (#18 seam-3): App-owned scalars via accessors,
  // App-local helpers via callbacks; lifecycle-owned state lives in the module.
  const lifecycle = createNightLifecycle({
    get mode() { return mode; }, set mode(v) { mode = v; },
    get decks() { return decks; }, set decks(v) { decks = v; },
    get heatCeiling() { return heatCeiling; }, set heatCeiling(v) { heatCeiling = v; },
    get adultConsent() { return adultConsent; }, set adultConsent(v) { adultConsent = v; },
    get safeword() { return safeword; }, set safeword(v) { safeword = v; },
    get strikeOut() { return strikeOut; }, set strikeOut(v) { strikeOut = v; },
    get screen() { return screen; }, set screen(v) { screen = v; },
    get count() { return count; }, set count(v) { count = v; },
    get card() { return card; }, set card(v) { card = v; },
    get soft() { return soft; }, set soft(v) { soft = v; },
    get landing() { return landing; }, set landing(v) { landing = v; },
    get skips() { return skips; }, set skips(v) { skips = v; },
    get resumeAvailable() { return resumeAvailable; }, set resumeAvailable(v) { resumeAvailable = v; },
    get resumeConsentPending() { return resumeConsentPending; }, set resumeConsentPending(v) { resumeConsentPending = v; },
    get commanding() { return commanding; }, set commanding(v) { commanding = v; },
    get keepPlaying() { return keepPlaying; }, set keepPlaying(v) { keepPlaying = v; },
    lockScreen: () => wakeLock.lock(),
    unlockScreen: () => wakeLock.unlock(),
    night, persisted,
    dispatch, persistNight, unlockAudio, countNow, keep, lookupCard, next,
  });
  const { onStartNight, begin, ptpStartPoolOk, startPtp, nextPrivate, confirmGate, stayUnderGate, gateEnd, privateDone, handoffDone, endPtp, resume, end } = lifecycle;

  const gateCardNow = $derived(night.gatedCard);
  // Safeword gate focus (#46): a modal dialog must take focus on open and
  // keep Tab inside itself (the release dialog at relOpen already does this;
  // the gate did neither — keyboard focus stayed behind the modal).
  $effect(() => {
    if (gateCardNow) {
      void tick().then(() =>
        document.querySelector<HTMLInputElement>('[data-testid="safeword-gate-input"]')?.focus());
    }
  });
  const cardPlayer = $derived(commanding ?? (night.turn === 'a' ? 'b' : 'a'));

  function persistNight() {
    if (dataEpochStale(dataEpoch, localStorage)) { restoreData(); return; }
    night.decks = [...decks];
    night.mode = mode;
    night.heatCeiling = heatCeiling;
    // Union, never replace: night.strikeOut carries seed boundary tags merged
    // in at START_NIGHT that the setup chips (strikeOut) never contained.
    // Copying the chips alone erased those boundaries on the first persist.
    night.strikeOut = [...new Set([...(night.strikeOut ?? []), ...strikeOut])];
    night.adultConsent = adultConsent;
    // in pass-the-phone the dealt card lives in privateCard (public `card` stays null);
    // while a handoff is pending BOTH are null — keep the last persisted cardId so the
    // night never looks dead mid-handoff (resume lands on the handoff screen)
    // While gated, `card` mirrors the HELD card — persisting its id would resume
    // straight onto it. Keep the last dealt cardId until SET_SAFEWORD releases.
    // In pass-the-phone the reducer's cardId is truth (#74): at handoff both
    // the public card (stale) and privateCard (cleared) would regress it to
    // an earlier card. Keep night.cardId while gated or in PTP.
    const nextCardId = (night.gatedCard || lifecycle.state.ptp)
      ? night.cardId
      : (card?.id ?? lifecycle.state.privateCard?.id ?? null);
    // fix200 #63: never erase a stored cardId just because no public card is
    // mounted right now (resume dispatch persisted before the lookup and
    // wiped the id it was about to resolve).
    if (nextCardId !== null) night.cardId = nextCardId;
    night.ptp = lifecycle.state.ptp;
    night.count = count;
    night.skips = skips;
    night.safeword = safeword;
    night.landing = landing;
    night.soft = soft;
    night.tokens = night.tokens ?? { a: 3, b: 3 };
    night.turn = night.turn ?? 'a';
    const saved = saveNight(night);
    // fix300 #31: planted seeds clear only once a REAL night (a card has
    // dealt) carrying them is stored. A silent Wheel/Shoot ghost night
    // (count 0) keeps them planted, so skip/exit/reload cannot lose them.
    if (saved && count > 0 && lifecycle.state.pendingSeeds.length > 0
      && (night.seeds?.length ?? 0) >= lifecycle.state.pendingSeeds.length) {
      clearSeeds();
      lifecycle.state.pendingSeeds = [];
    }
  }
  function keep(kind: 'night' | 'game' | 'life', title: string, counts: { [k: string]: number }) {
    try {
      const raw = localStorage.getItem('ember.book');
      const book = parseBook(raw);
      const entry = { at: Date.now(), kind, title, counts };
      const next = appendBook(book, entry);
      localStorage.setItem('ember.book', serializeBook(next));
      noteStorageWrite(true, 'ember.book');
    } catch {
      // never throw - book failure cannot break a night; but a lost record
      // entry IS a storage failure, so Privacy's diagnostics must say so.
      noteStorageWrite(false, 'ember.book');
    }
  }

  async function goFullscreen() {
    // UX-10(C): the toggle is driven by OUR state, not document.fullscreenElement — the
    // fullscreen API can fail or lose its element (headless runners, iOS Safari) and a
    // fullscreenElement-keyed toggle then desyncs: second tap re-requests fullscreen and
    // stage mode becomes a roach motel. stageMode leads; the API is best-effort garnish.
    try {
      if (!stagePeek.stageMode) {
        if (!document.fullscreenElement) await document.documentElement.requestFullscreen().catch(() => {});
        dispatch({ type: 'SET_STAGE_MODE', value: true });
        onEnterStage();
      } else {
        if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
        dispatch({ type: 'SET_STAGE_MODE', value: false });
        onExitStage();
      }
    } catch { /* benign: fullscreen unsupported/denied — stage mode state still flips below */ }
  }

  // Safeword gate is modal (dock inert), but guard the handlers too: a synthetic or
  // keyboard path must never deal past a held level-7+ card (safeword-gate journey).
  function next() { if (gateCardNow) return; if (landing && !keepPlaying) return; if (screen === 'play') armSwipeUndo('Next card'); haptics.next(); dispatch({ type: 'NEXT' }); }

  function togglePause() { paused = !paused; }

  $effect(() => {
    const recheckRooms = () => {
      void refreshWaitingRooms()
        .then((n) => { waitingRooms = n; })
        .catch(() => { /* regain recheck is best-effort */ });
    };
    const onVisibility = () => {
      if (document.hidden && screen === 'play' && nightLive()) paused = true;
      if (!document.hidden) recheckRooms();
    };
    // APK Back (P0): MainActivity used to dispatch only while a night was
    // live and this handler only acted on 'play', so Back was dead on
    // games/closer/wheel/shoot/private/handoff/celebrate (and setup/browse
    // after END left nightLive stale). Native now always dispatches once
    // setReady(true) lands below; ONE handler routes every screen, and
    // the timestamp dedupes the native event + Capacitor backButton
    // double-fire for a single press.
    let lastBackAt = 0;
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', recheckRooms);
    recheckRooms();
    // #480: Android BACK must pause a live night instead of exiting the app.
    // Uses the runtime Capacitor bridge (no new dep); no-ops on web.
    type CapApp = { addListener?: (e: string, cb: () => void) => void; removeAllListeners?: (e: string) => void; exitApp?: () => void };
    const capApp = (window as unknown as { Capacitor?: { Plugins?: { App?: CapApp } } }).Capacitor?.Plugins?.App;
    const onBack = () => {
      const now = Date.now();
      if (now - lastBackAt < 250) return;
      lastBackAt = now;
      if (closeTopModal(true)) return;
      // fix300 #47: hardware Back must not leave Privacy mid export/delete.
      if (screen === 'privacy' && (window as unknown as { __emberPrivacyBusy?: () => boolean }).__emberPrivacyBusy?.()) return;
      if (['play','private','handoff','closer','wheel','shoot','games'].includes(screen)) { handleGuardedBack(); return; }
      if (screen !== 'setup' && screen !== 'splash') screen = 'setup';
      else capApp?.exitApp?.();
    };
    window.addEventListener('ember:hardware-back', onBack);
    capApp?.addListener?.('backButton', onBack);
    nativeBack()?.setReady?.(true);
    return () => {
      nativeBack()?.setReady?.(false);
      window.removeEventListener('ember:hardware-back', onBack);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', recheckRooms);
      capApp?.removeAllListeners?.('backButton');
    };
  });

  function skip() {
    // Landing has no Skip (dock, swipe and keyboard agree — reducer too).
    if (gateCardNow || skips <= 0 || landing) return;
    if (screen === 'play') armSwipeUndo('Skipped');
    haptics.skip();
    dispatch({ type: 'SKIP' });
  }

  /** One-step undo for a swipe: the night + the card that was on screen, restored exactly. */
  let swipeUndo = $state<{ night: never; card: never; soft: boolean; landing: boolean; keepPlaying: boolean; seen: string[]; recent: string[]; commanding: 'a' | 'b' | null; bannerDismissed: boolean; label: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  function armSwipeUndo(label: string) {
    if (swipeUndo) clearTimeout(swipeUndo.timer);
    swipeUndo = {
      night: $state.snapshot(night) as never,
      card: $state.snapshot(card) as never,
      soft,
      // fix200 #68: landing/keepPlaying and the module seen/recent sets are
      // part of the snapshot — undo used to lose the landing and burn the
      // replacement card into seen/recent.
      landing,
      keepPlaying,
      seen: seenIds(),
      recent: recentIds(),
      commanding,
      bannerDismissed,
      label,
      timer: setTimeout(() => (swipeUndo = null), 3000),
    };
  }
  // 100-bug #78: the snapshot is only valid for the swipe it armed on. Any
  // intervening state-changing move (token spend, retire, soften, release)
  // invalidates it — undoing across one refunded the token, jumped back two
  // cards, and left a stale request banner.
  function clearSwipeUndo() {
    if (swipeUndo) clearTimeout(swipeUndo.timer);
    swipeUndo = null;
  }
  function undoSwipe() {
    if (!swipeUndo) return;
    clearTimeout(swipeUndo.timer);
    const snap = swipeUndo;
    swipeUndo = null;
    // the bar only arms on the play surface, so rebuilding that screen is exact
    screen = 'play';
    commanding = snap.commanding;
    bannerDismissed = snap.bannerDismissed;
    dispatch({
      type: 'RESTORE_SWIPE',
      night: snap.night,
      screen: { type: 'play', card: snap.card, soft: snap.soft, landing: snap.landing, keepPlaying: snap.keepPlaying },
    });
    // Roll the draw engine's memory back too: the replacement card the swipe
    // dealt was never actually played once undone.
    seedSeen(snap.seen);
    restoreRecent(snap.recent);
    persistNight();
  }

  /** Keyboard path for the card (there was none): arrows swipe like a thumb would. */
  function onKey(e: KeyboardEvent) {
    if (screen !== 'play' || !card || night.gatedCard || paused || dockMoreOpen || relOpen || endArmed || stagePeek.artStageOpen || e.repeat) return;
    const t = e.target as HTMLElement | null;
    // Overflow UI: arrows must not hijack a focused control (button, link,
    // select, slider, or a tabindex scroll region like the card text) —
    // those own Left/Right natively. Only the bare play surface swipes.
    if (t && (t.isContentEditable || t.closest('input, textarea, select, button, a, [role="slider"], [tabindex]'))) return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); skip(); }
  }

  function spendToken() {
    clearSwipeUndo();
    // spend the CURRENT player's token: their next card is a request they issue —
    // the draw engine serves it, and the card plays with request framing while skip/soften stay available.
    const who = night.turn;
    const before = night.tokens?.[who] ?? 0;
    if (before <= 0) return;
    dispatch({ type: 'COMMAND' });
    // fix300 #40: gated/landing deals refund the token in the reducer —
    // only frame the card as a request when the token was really spent.
    commanding = (night.tokens?.[who] ?? 0) < before ? who : null;
    bannerDismissed = commanding === null;
    persistNight();
  }

  // ---- release token: one per night, spend or gift (transfer is implicit in gifting) ----
  function spendRelease() {
    if (!night.release || night.release.state === 'spent') return;
    clearSwipeUndo();
    // RELEASE_SPEND is reducer truth now; App mirrors the result for the celebration read.
    // dispatch() is VOID: it mirrors the reducer's night itself, so read night.release afterwards.
    dispatch({ type: 'RELEASE_SPEND' });
    relOpen = false;
    releaseUsed = night.release;
    // Spending ends the night warm (reducer); on the landing the night is
    // still live and must persist, into Celebration it must not resurrect.
    if (screen !== 'celebrate') persistNight();
  }
  function giftRelease() {
    if (!night.release || night.release.state === 'spent') return;
    clearSwipeUndo();
    // gifted = the OTHER player now holds it; the reducer decides who
    dispatch({ type: 'RELEASE_GIFT' });
    releaseUsed = night.release;
    persistNight();
  }

  function soften() {
    clearSwipeUndo();
    dispatch({ type: 'SOFTEN' });
  }

  function retire() {
    if (!card) return;
    clearSwipeUndo();
    const id = card.id;
    const text = card.text.length > 60 ? card.text.slice(0, 57) + '…' : card.text;
    clearRetiredUndo();
    retiredUndo = { id, text, timer: setTimeout(() => { retiredUndo = null; }, 6000) };
    dispatch({ type: 'RETIRE' });
  }

  // Whether the one-time 'Get close.' ritual precedes this night. Only the FIRST night gets it:
  // a returning couple already knows the game, and SplashLate was costing them a mandatory tap
  // (its 2.2 s timer set a flag nothing read). See the splash block's comment.


  // --- session counters: local only, no network, no PII -------------------------------------
  // Three questions this answers that the product could not answer before: did a night finish, at which
  // card did it stop, did the couple come back. Read with summarize(parse(localStorage[COUNTERS_KEY])).
  const COUNTERS_KEY = 'ember.counters';
  function countNow(fn: (state: import('./lib/instrument/session-counters').State) => import('./lib/instrument/session-counters').State) {
    try {
      const next = fn(parseCounters(localStorage.getItem(COUNTERS_KEY)));
      localStorage.setItem(COUNTERS_KEY, serializeCounters(next));
      noteStorageWrite(true, COUNTERS_KEY);
    } catch { /* counters are a nicety; a night still plays — but the write failure is real storage health */
      noteStorageWrite(false, COUNTERS_KEY); }
  }

  function lookupCard(id: string): Card | null {
    // resolved through the decks module to keep one source of truth
    return (lookupCardFn as unknown as (id: string) => Card | null)(id);
  }
  import { DECKS as DECKS_MAP } from './lib/game.svelte';
  import { heatArc, recapStats, keptRow, formatOutcomesSentences } from './lib/recap';
  const lookupCardFn = (id: string): Card | null => {
    const deckId = id.split('-')[0] as DeckId;
    return DECKS_MAP[deckId]?.cards.find((c: { id: string }) => c.id === id)
      ?? loadCustom().find((c: { id: string }) => c.id === id)
      // fix200 #69: seed cards live only on the night — without this they
      // were invisible in the recap/kept row/outcomes.
      ?? seedCardById(id, night.seeds)
      ?? null;
  };

  function home() {
    dispatch({ type: 'HOME' });
    void wakeLock.unlock();
    resumeAvailable = loadNight();
  }

  // ---- Back never exits mid-night (audit 2026-12-22 #3 / #33) ----
  // Android's hardware/gesture Back calls WebView.goBack(). With no history entry to return
  // to, Capacitor finishes the activity and the couple is thrown out of a live night. One
  // sentinel entry keeps the WebView on the page while an in-night screen is up: Back fires
  // popstate, we consume it and route it in-app — play pauses, a round or the hub steps back
  // to the night — then re-arm the sentinel. Leaving the night lets the sentinel be consumed
  // silently, so Back on Home/Celebration behaves like a normal (non-exiting) browser Back.
  const BACK_GUARDED = new Set(['play', 'private', 'handoff', 'closer', 'wheel', 'shoot', 'games']);
  let backGuardOn = false;
  function armBackGuard() {
    if (backGuardOn) return;
    try { history.pushState(0, ''); backGuardOn = true; } catch { /* no history */ }
  }
  function closeGamesHub() { screen = gamesFrom === 'play' ? 'play' : 'setup'; }
  function leavePtp() { lifecycle.state.ptp = false; lifecycle.state.privateCard = null; dispatch({ type: 'PTP_EXIT' }); }
  let gamesBack: (() => boolean) | null = null;
  /**
   * One Back route for every modal layer, topmost first (audit #26): the
   * native Back handler closed sheet/confirm/gate, but browser popstate
   * skipped straight to pause/exit, leaving two dialog traps live at once.
   * Both paths now come through here. `fromNative` only gates the pause
   * overlay: popstate-Back while paused stays paused (night-end journey),
   * native Back resumes.
   */
  function closeTopModal(fromNative: boolean): boolean {
    if (gateCardNow) { stayUnderGate(); return true; }
    if (stagePeek.artStageOpen) {
      document.querySelector<HTMLDialogElement>('[data-testid="card-art-stage"][open]')?.close();
      return true;
    }
    if (endArmed) { cancelEndArm(); return true; }
    if (wheelEndArmed) { wheelEndArmed = false; return true; }
    if (wheelPick) { wheelPick = null; return true; }
    if (dockMoreOpen) { dockMoreOpen = false; return true; }
    if (relOpen) { relOpen = false; return true; }
    if (paused && fromNative) { paused = false; return true; }
    return false;
  }
  function handleGuardedBack() {
    const s = screen;
    if (!BACK_GUARDED.has(s)) return;
    if (s === 'play') paused = true;
    else if (s === 'closer') dispatch({ type: 'CLOSER_LEAVE' });
    else if (s === 'wheel') dispatch({ type: 'WHEEL_EXIT' });
    else if (s === 'shoot') dispatch({ type: 'SHOOT_EXIT' });
    else if (s === 'games') { if (!gamesBack?.()) closeGamesHub(); }
    else leavePtp();
  }
  function onBackGuardPop() {
    // Only a real popstate consumes the sentinel. Capacitor backButton calls
    // handleGuardedBack directly, leaving the sentinel armed (no double-count).
    backGuardOn = false;
    // Modal layers first (sheet/confirm/gate/art dialog), screen route second.
    if (!closeTopModal(false)) handleGuardedBack();
    if (BACK_GUARDED.has(screen) || gateCardNow) armBackGuard();
  }
  $effect(() => {
    // The safeword gate can sit over setup/handoff too — arm for it wherever
    // it appears, or browser Back exits instead of staying under the gate.
    if (BACK_GUARDED.has(screen) || gateCardNow) armBackGuard();
    window.addEventListener('popstate', onBackGuardPop);
    return () => window.removeEventListener('popstate', onBackGuardPop);
  });

  function restoreData() {
    dataEpoch = getDataEpoch(localStorage);
    const restoredState = createInitialState();
    const restored = restoredState.persisted;
    const restoredNight = restoredState.night;
    persisted.names = restored.names;
    persisted.nights = restored.nights;
    persisted.retired = restored.retired;
    persisted.custom = restored.custom ?? [];
    names = restored.names;
    lifecycle.state.pendingSeeds = loadSeeds();
    // Optional night fields first (#75): Object.assign over the live night
    // kept stale gatedCard/seeds/strikeOut/consent whenever the restored
    // night simply lacked them (delete-all's default night has none), so
    // deleted state survived in memory and re-persisted.
    Object.assign(night, {
      gatedCard: null, gatedFrom: null, seeds: [], strikeOut: [],
      adultConsent: false, heatCeiling: DEFAULT_HEAT_CEILING, keeper: null,
      outcomes: undefined, ptp: false, ptpPending: false, lastType: undefined, lastLevel: undefined, typeRun: undefined,
      awardsDealt: 0, pendingAward: false, rev: undefined, lastAwardCardId: undefined, timeRemaining: undefined,
      softenNext: false, soft: false,
    }, restoredNight);
    mode = restoredNight.mode;
    decks = [...restoredNight.decks];
    safeword = restoredNight.safeword;
    heatCeiling = restoredNight.heatCeiling ?? DEFAULT_HEAT_CEILING;
    adultConsent = restoredNight.adultConsent ?? false;
    // Boundary tags are state too: without this, delete-all left strikeOut
    // in memory and persistNight() re-saved it into the next night.
    strikeOut = [...(restoredNight.strikeOut ?? [])];
    coachShown = readEconomyCoachSeen();
    waitingRooms = 0;
    loadMuted();
    count = restoredNight.count;
    skips = restoredNight.skips;
    card = null;
    soft = false;
    landing = false;
    commanding = null;
    lifecycle.state.ptp = false;
    lifecycle.state.privateCard = null;
    lifecycle.state.gateWord = '';
    lifecycle.state.gateEndArmed = false;
    releaseUsed = null;
    relOpen = false;
    resumeAvailable = restoredNight.cardId ? restoredNight : null;
    resumeConsentPending = false;
    wheelPick = null;
    wheelEndArmed = false;
    wheelState = null;
    shootState = null;
    closerState = null;
    closerNeedsReveal = false;
    paused = false;
    stagePeek.stageMode = false;
    resetSessionCaches();
    // Reload (not forget): an imported seen window must survive the restore,
    // and after delete-all this writes nothing back to storage.
    reloadRecent();
    seedSeen(restoredNight.seen ?? []);
    ageOk = ageConfirmed();
    cancelEndArm();
    clearRetiredUndo();
  }

  // ---- the naughty wheel ---------------------------------------------------
  /**
   * The segments on the wheel right now: the heat rules, plus the moves that only
   * make sense while a night is live. The reducer picks from THIS list, so what the
   * couple sees is exactly what can land.
   */
  function wheelPool(): WheelSegment[] {
    // fix300 #33/#39: the visible wheel only offers segments tonight's
    // decks/pool can deliver (same eligibility the reducer picks from).
    const ceiling = night.heatCeiling ?? heatCeiling;
    const poolCards = night.decks
      .flatMap((id) => DECKS_MAP[id]?.cards ?? [])
      .concat(loadCustom());
    return wheelPoolFor({
      heatCeiling: ceiling,
      adultUnlocked: (night.adultConsent ?? adultConsent) && hasAdultDeck(night.decks),
      live: nightLive(),
      decks: night.decks,
      available: poolAvailability(poolCards, ceiling),
      lastType: night.lastType,
    });
  }

  function wheelSegment(): WheelSegment | null { return wheelSegmentFor(wheelState?.landedId); }

  function wheelPromise(): string { return wheelPromiseFor(wheelState?.landedId); }

  let wheelAccepting = false;
  // fix300 #36/#39: wheel failures (deck load, promised kind exhausted)
  // say so on the wheel instead of a silent dead tap / plain-card degrade.
  let wheelNotice = $state('');
  // fix200 #61: "Soften next" on a wildcard/your-call segment opens the kind
  // picker first; the soften intent must survive until the pick deals.
  let wheelSoftenPending = false;
  async function wheelAccept(types?: string[], softenNext = false) {
    const soften = softenNext || wheelSoftenPending;
    if (wheelAccepting) return;
    const seg = wheelSegment();
    if (!seg) {
      dispatch({ type: 'WHEEL_EXIT' });
      return;
    }
    if (seg.category === 'move') {
      // Wildcard and Your Call ask before they act: the pick IS the draw.
      if ((seg.move === 'wildcard' || seg.move === 'your-call') && !types?.length) {
        wheelSoftenPending = soften;
        wheelPick = seg.move;
        return;
      }
      // The moves the reducer cannot see: the softened card, the phone changing
      // hands, the night ending. The night's OWN numbers (the vibe, the decks) are
      // the reducer's - the App only mirrors them.
      // Deck-switch / double-down rewrite tonight's decks (#23): draw() is
      // sync over resident decks, so the target decks must load BEFORE the
      // dispatch or the next draw sees an empty pool and ends the night.
      // On load failure stay on the landed segment — tapping again retries,
      // and tonight's decks are untouched.
      if (seg.move === 'switch-decks' || seg.move === 'double-down') {
        const nextMode: Mode = seg.move === 'double-down' ? 'heat'
          : night.mode === 'mixup' ? 'heat' : night.mode === 'heat' ? 'chill' : 'mixup';
        wheelAccepting = true;
        try {
          await loadDecks(decksForMode(nextMode));
        } catch {
          wheelAccepting = false;
          wheelNotice = 'Could not load those decks — tonight is unchanged. Tap again to retry.';
          return;
        }
        wheelAccepting = false;
      }
      switch (seg.move) {
        case 'soften-only':
          break;
        case 'pass-phone':
          wheelPick = null;
          // fix200 #61: record softenNext before the private deal (it applies
          // to the next public card; private cards render no soft variant).
          if (soften) dispatch({ type: 'WHEEL_ACCEPT', softenNext: true });
          // The app's own pass-the-phone flow: it draws the private card and hands
          // the phone over. PTP_START is not a reducer transition, so calling the
          // real entry point is what actually changes the phone.
          startPtp();
          return;
        case 'end-night':
          wheelPick = null;
          wheelEndArmed = true;
          return;
        default:
          break;
      }
    }
    wheelSoftenPending = false;
    wheelNotice = '';
    dispatch({ type: 'WHEEL_ACCEPT', types, softenNext: soften || undefined });
    // Strict accept (fix300 #39): still on the wheel means the promised
    // kind/level/deck has no card left tonight — say so, never degrade.
    if (screen === 'wheel') {
      wheelNotice = 'No card like that is left tonight — skip this one, or exit the wheel.';
    }
  }

  function setMode(m: Mode) {
    mode = m;
    decks = decksForMode(m);
    adultConsent = false;
    // fix300 #9: resumeConsentPending survives — clearing it discarded the
    // couple's renewal boundary edits on the next resume tap.
  }

  function toggleDeck(id: DeckId) {
    decks = decks.includes(id) ? decks.filter((d) => d !== id) : [...decks, id];
    // Do NOT silently repopulate: Start is already disabled with 'Pick at least one deck',
    // and resetting to Mixup overrode the couple's explicit choice.
    // Consent is about adult content: only an adult deck change re-asks it.
    // Resetting on every toggle (even Spark) locked the adult path for no reason.
    if (hasAdultDeck([id])) adultConsent = false;
    // fix300 #9: see setMode — renewal edits survive deck chips too.
  }
</script>

<Mesh dim={screen === 'celebrate'} />

<!-- No fake camera housing and no reserved top bar (Fred 2026-12-30: only the
     real punch-hole). Surfaces run edge-to-edge; --safe-top is content clearance
     inside each screen's own top padding, never a visible strip. -->

{#snippet lazyFallback(key: LazyKey)}
  {#if lazyError[key]}<button class="lazy-load" data-testid="lazy-retry" onclick={() => void loadLazy(key)}>Couldn't load — tap to retry</button>{:else}<div class="lazy-load" data-testid="lazy-loading"><span class="lazy-ring" aria-hidden="true"></span>Warming up…</div>{/if}
{/snippet}
{#snippet gatePrompt()}
  <div class="safeword-gate glass" data-testid="safeword-gate" role="dialog" aria-modal="true" aria-labelledby="safeword-gate-title" tabindex="-1" use:dialogFocus={{ close: stayUnderGate, initial: '[data-testid="safeword-gate-input"]' }}>
    <h2 id="safeword-gate-title">A level {gateCardNow?.level} card is next.</h2>
    <p>Cards at level 7 and up need a safeword first — a word either of you can say to stop everything, no questions asked.</p>
    <label class="sg-field">Your safeword
      <input data-testid="safeword-gate-input" bind:value={lifecycle.state.gateWord} maxlength="24" placeholder="a word that stops everything" autocomplete="off" onkeydown={(e) => { if (e.key === 'Enter') confirmGate(); }} />
    </label>
    <button class="btn btn-primary" data-testid="safeword-gate-set" disabled={!lifecycle.state.gateWord.trim()} onclick={confirmGate}>Set safeword &amp; deal</button>
    <button class="btn btn-ghost" data-testid="safeword-gate-under" onclick={stayUnderGate}>Keep tonight under level 7</button>
    <button class="btn btn-ghost" data-testid="safeword-gate-end" onclick={gateEnd}>{lifecycle.state.gateEndArmed ? 'Tap again to end the night' : 'End the night instead'}</button>
  </div>
{/snippet}
<svelte:window onkeydown={onKey} />

{#if !ageOk}
  {#if lazyComp.agegate}{@const AgeGateLazy = lazyComp.agegate}<AgeGateLazy onconfirm={() => { setAgeConfirmed(); ageOk = true; }} />{:else}{@render lazyFallback('agegate')}{/if}
{:else if screen === 'setup'}
  <Setup
    bind:names
    bind:mode
    bind:decks
    bind:safeword
    bind:heatCeiling
    bind:adultConsent
    bind:strikeOut
    {setMode}
    {toggleDeck}
    /* B2 (UI audit 6375): `${count} cards` had no singular, so a night with one card left read
       "1 cards". The label is also shortened here rather than in CSS: Setup.svelte:393 deliberately
       truncates the pill (measured — wrapping cost 107px and clipped the button), so the string has
       to fit instead. "Resume your night" is kept verbatim because tests/reporting.journey.mjs:71
       asserts on it. */
    resumeLabel={resumeAvailable
      ? `Resume your night · ${resumeAvailable.count} ${resumeAvailable.count === 1 ? 'card' : 'cards'}`
      : ''}
    resumeConsentPending={resumeConsentPending}
    extraAdultContent={customNeedsConsent(loadCustom(), heatCeiling) || seedConsentRequired()}
    extraConsentRequired={seedConsentRequired()}
    onResume={resume}
    onRestart={() => {
      // fix300 #2: Restart discards the saved night — the in-memory night
      // and any safeword hold must go with it, or wheel/shoot could still
      // deal from the discarded night's decks/consent/gate.
      clearNight(); resumeAvailable = null; count = 0; skips = 6;
      card = null; soft = false; landing = false; keepPlaying = false; commanding = null;
      resumeConsentPending = false;
      lifecycle.state.ptp = false; lifecycle.state.privateCard = null;
      lifecycle.state.gateWord = ''; lifecycle.state.gateEndArmed = false;
      Object.assign(night, {
        mode, decks: [...decks], cardId: null, count: 0, skips: 6, seen: [],
        loveCounts: {}, drawIndex: 0, lastBombIndex: -99, safeword: '',
        gatedCard: null, gatedFrom: null, keeper: null, landing: false,
        heatCeiling, strikeOut: [], awardsDealt: 0, lastAwardCardId: undefined,
        adultConsent: false, timeRemaining: undefined, softenNext: false,
        soft: false, outcomes: undefined, tokens: { a: 3, b: 3 }, turn: 'a',
        ptp: false, ptpPending: false, release: { holder: 'b', state: 'held' },
        lastType: undefined, lastLevel: undefined, typeRun: undefined, seeds: [],
      });
      seedSeen([]);
    }}
    onStart={() => { if (!canBeginNight() || lifecycle.state.starting) return; void onStartNight(canBeginNight); }}
    starting={lifecycle.state.starting}
    startError={lifecycle.state.startError}
    onBrowse={() => { dispatch({ type: 'BROWSE' }); }}
    onCustom={() => { dispatch({ type: 'CUSTOM' }); }}
    onGames={() => { gamesFrom = 'setup'; screen = 'games'; }}
    onPrivacy={() => { screen = 'privacy'; }}
    onRecord={() => { screen = 'record'; }}
    seedsPlanted={lifecycle.state.pendingSeeds.length}
    onSeeds={() => { screen = 'seed'; }}
    onPtp={async () => {
      if (!canBeginNight() || lifecycle.state.starting) return;
      lifecycle.state.starting = true;
      try {
        await loadDecksForMode(mode); await loadDecks(decks);
        if (!canBeginNight()) return;
        // fix200 #71: no drawable card at this ceiling/decks — say so on
        // setup instead of clearing the saved night and phantom-landing.
        if (!ptpStartPoolOk()) return;
        clearNight(); unlockAudio(); void wakeLock.lock(); begin(true); startPtp();
      } catch {
        // fix300 #36: surface deck-load failure instead of a dead tap.
        lifecycle.state.startError = 'Could not load the decks — your saved night is untouched. Try again.';
      } finally { lifecycle.state.starting = false; }
    }}
  />
  {#if gateCardNow}<div class="safeword-gate-fixed">{@render gatePrompt()}</div>{/if}
{:else if screen === 'record'}
  {#if lazyComp.record}{@const KeptLazy = lazyComp.record}<KeptLazy onClose={() => { screen = 'setup'; }} />{:else}{@render lazyFallback('record')}{/if}
{:else if screen === 'privacy'}
  {#if lazyComp.privacy}{@const PrivacyLazy = lazyComp.privacy}<PrivacyLazy onClose={() => { screen = 'setup'; }} onRestore={restoreData} />{:else}{@render lazyFallback('privacy')}{/if}
{:else if screen === 'seed'}
  {#if lazyComp.seed}{@const SeedSetupLazy = lazyComp.seed}  <SeedSetupLazy
    names={names}
    existing={lifecycle.state.pendingSeeds}
    onDone={(s: Seed[]) => { lifecycle.state.pendingSeeds = s; saveSeeds(s); screen = 'setup'; }}
    onClose={() => { screen = 'setup'; }}
  />{:else}{@render lazyFallback('seed')}{/if}
{:else if screen === 'browse'}
  {#if lazyComp.browse}{@const BrowseLazy = lazyComp.browse}  <BrowseLazy
    retired={persisted.retired}
    onRetire={(id: string) => { persisted.retired = [...persisted.retired, id]; save(persisted); }}
    onUnretire={(id: string) => { persisted.retired = persisted.retired.filter((r) => r !== id); save(persisted); }}
    onClose={() => { dispatch({ type: 'BROWSE_CLOSE' }); }}
    bind:adultConsent
    heatCeiling={heatCeiling}
  />{:else}{@render lazyFallback('browse')}{/if}
{:else if screen === 'custom'}
  {#if lazyComp.custom}{@const CustomLazy = lazyComp.custom}<CustomLazy names={names} onClose={() => { dispatch({ type: 'CUSTOM_CLOSE' }); persisted.custom = loadCustom(); }} />{:else}{@render lazyFallback('custom')}{/if}
{:else if screen === 'handoff'}
  {#if gateCardNow}<div class="safeword-gate-fixed">{@render gatePrompt()}</div>{/if}
  <div class="pcwrap handoff" data-testid="handoff">
    <div class="handoff-card glass">
      <div class="crown-sm"><Icon name="heart" size={26} /></div>
      <h1 class="display">Pass the phone.</h1>
      <p class="dim">{(night.turn === 'a' ? names.a : names.b) || 'The other player'}'s private card is waiting. Whatever was on yours is nobody's business but yours.</p>
      <button class="btn btn-primary" onclick={handoffDone} data-testid="handoff-continue">I'm {((night.turn === 'a' ? names.a : names.b) || 'next')} — show mine</button>
      <div class="handoff-row">
        <button class="btn btn-ghost" onclick={leavePtp} data-testid="ptp-exit">Leave private mode</button>
        <button class="btn btn-ghost" onclick={endPtp} data-testid="ptp-end">End the night</button>
      </div>
    </div>
  </div>
{:else if screen === 'private' && lifecycle.state.privateCard}
  {#if lazyComp.private}{@const PrivateCardLazy = lazyComp.private}  <PrivateCardLazy
    card={lifecycle.state.privateCard}
    holder={night.turn}
    {names}
    {safeword}
    onDone={privateDone}
  />{:else}{@render lazyFallback('private')}{/if}
{:else if screen === 'splash'}
  <!-- Splash-first (reorder landed 2026-12-11, was round-1 #1 / task #375): on the FIRST
       night the contract lands before setup, with a sample-card flip inside the splash, so
       the rules are felt before names/consent are invested. Boot routing sends a first-night
       couple here first ('splash' initial state when persisted.nights is empty); returning
       couples skip straight to setup, and setup's Start is the only tap into play. A room
       link never shows the splash (bootRoom lands on the hub). -->
  {#if lazyComp.splash}{@const SplashLazy = lazyComp.splash}<SplashLazy onBegin={() => { screen = 'setup'; }} />{:else}{@render lazyFallback('splash')}{/if}
{:else if screen === 'play' && card}
  <h1 class="sr-only">Card</h1>
  <p class="sr-only" aria-live="polite" aria-atomic="true" data-testid="card-announce">{cardAnnounce}</p>
  {#if $storageHealth.critical}<p class="save-warn" role="status">Not saving on this device - the night ends when you close the tab.</p>{/if}
  <main class="stage" class:stage-mode={stagePeek.stageMode} class:chrome-peek={stagePeek.chromePeek} data-testid="stage" onpointerdown={peekChrome}>
    {#if stagePeek.stageMode && stagePeek.stageHint}<p class="stage-hint" role="status">Controls fade while you watch — tap the stage to bring them back.</p>{/if}
    {#if chromeHidden}
      <!-- fix300 #52: hidden chrome is inert (not tabbable/AT-visible), so the
           exit cannot live inside the inert topbar — the old whisper button
           sat at opacity 0.22 inside an opacity-0 parent and rendered at 0.
           This one lives outside the chrome and actually shows. -->
      <!-- r12 wax-press filter: turbulence displacement turns the circle into poured,
           flowed sealing wax — irregular silhouette, rough bead edge, debossed mark.
           Hidden SVG defs; referenced by .icon-btn.stage-exit { filter: url(#wax-press) }.
           r13b satellites + felt depression live in .stage-exit-wrap (the wax ground). -->
      <div class="wax-ground" aria-hidden="true"></div>
      <svg class="wax-defs" aria-hidden="true" focusable="false" width="0" height="0">
        <defs>
          <filter id="wax-press" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence type="turbulence" baseFrequency="0.05 0.058" numOctaves="2" seed="11" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="6.5" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      </svg>
      <button class="icon-btn stage-exit" onclick={goFullscreen} aria-label="Fullscreen">×</button>
    {/if}
    <div class="topbar" inert={chromeHidden || !!gateCardNow} class:landing-econ={landing} class:econ-quiet={coachShown || persisted.nights.length > 0}>
      <span class="modetag">{landing ? 'the landing' : MODES.find((m) => m.id === mode)?.name}</span>
      <span class="tokens" data-testid="tokens" title="request tokens — {names.a || 'you'}: {night.tokens.a}, {names.b || 'them'}: {night.tokens.b}">
        <span class="tokens-lbl">Requests</span>
        {#each (['a', 'b'] as const) as who (who)}
          <span class="tk {who}" class:cur={night.turn === who} role="img" aria-label="{(names[who] || (who === 'a' ? 'You' : 'Them'))}: {night.tokens[who]} requests left"><span class="tk-who" aria-hidden="true">{(names[who] || (who === 'a' ? 'You' : 'Them')).split(' ')[0].slice(0, 9)}</span>{night.tokens[who]}</span>
        {/each}
        {#if night.release && night.release.state !== 'spent'}
          <button class="rel" data-testid="release" bind:this={relStar} aria-haspopup="dialog" aria-expanded={relOpen} aria-controls="release-pop" aria-label="Release — {(night.release.holder === 'a' ? names.a : names.b) || 'held'} holds it" onclick={() => (relOpen = !relOpen)} title="the release — {(night.release.holder === 'a' ? names.a : names.b) || 'current holder'} decides who finishes tonight">✦<span class="rel-lbl">release</span></button>
        {/if}
      </span>
      {#if !coachShown && persisted.nights.length === 0}
        <p class="econ-hint" data-testid="economy-coach">Spend a request, they pick next. ✦ release ends tonight. Skips are free. <button type="button" onclick={dismissCoach} aria-label="Got it">Got it</button></p>
      {/if}
      <span class="turn-ind {night.turn}" data-testid="whose-turn">{night.turn === 'a' ? (names.a ? `${names.a}’s turn` : 'Your turn') : (names.b ? `${names.b}’s turn` : 'Their turn')}</span>
      <span class="skips" data-testid="skips" title="skips left: {skips} of 6" role="img" aria-label="Skips: {skips} of 6 left">
        <span class="skips-lbl" aria-hidden="true">Skips</span><span class="skips-n" aria-hidden="true">{skips}</span>
        {#each Array(skips) as _}<i aria-hidden="true"></i>{/each}
        {#if skips === 0}<span class="skips-none" aria-hidden="true">none</span>{/if}
      </span>
      <span class="icon-cluster">
        <button class="icon-btn" onclick={goFullscreen} title="fullscreen for the TV" aria-label="Fullscreen"><Icon name="expand" /><span class="ib-lbl">TV</span></button>
        <button class="icon-btn" onclick={togglePause} title={paused ? 'resume the night' : 'pause the night'} data-testid="pause" aria-label={paused ? 'Resume' : 'Pause'}><Icon name={paused ? 'play' : 'pause'} size={17} /><span class="ib-lbl">{paused ? 'play' : 'pause'}</span></button>
        <button class="icon-btn" onclick={() => { setMuted(!isMuted()); }} title={isMuted() ? 'unmute sound and vibration' : 'mute sound and vibration'} data-testid="mute" aria-label={isMuted() ? 'Unmute sound and vibration' : 'Mute sound and vibration'} aria-pressed={isMuted()}><Icon name={isMuted() ? 'volume-x' : 'volume'} size={17} /><span class="ib-lbl">{isMuted() ? 'unmute' : 'mute'}</span></button>
        {#if !landing && !commanding && !retiredUndo && !gateCardNow}
          <button class="icon-btn" onclick={() => { gamesFrom = 'play'; screen = 'games'; }} data-testid="games-open" title="play a game instead of a card" aria-label="Play a game"><Icon name="challenge" size={17} /><span class="ib-lbl">games</span></button>
        {/if}
      </span>
    </div>

    {#if gateCardNow}
      {@render gatePrompt()}
    {:else}
    <div class="cardzone" class:rel-open={relOpen}>
      <!-- Stack peek: the next card's edge, rising as you drag. Progress comes from
           Card's onprogress; it is 0 whenever no drag is active. -->
      <div class="stack-peek" aria-hidden="true" style="--peek:{Math.min(1, Math.abs(swipeProgress)).toFixed(2)}"></div>
      {#key card.id}
        <CardView {card} playerColor={cardPlayer === 'a' ? 'p1' : 'p2'} {soft} names={names} safeword={safeword} {landing} command={!!commanding} hideBadge={mode === 'inferno'} award={night.lastAwardCardId != null && night.lastAwardCardId === card.id} paused={paused} remainingSeconds={night.timeRemaining} onRemaining={(seconds) => { night.timeRemaining = seconds; if (seconds % 10 === 0 || seconds === 0) persistNight(); }} onSwipe={(dir) => (dir === 'next' ? next() : skip())} onprogress={(p) => { const q = Math.round(p * 50) / 50; if (q !== swipeProgress) swipeProgress = q; }} />
      {/key}
    </div>
    {/if}

    {#if retiredUndo}
      <!-- S23 play-test defect 3: mis-tap recovery for the irreversible retire action. -->
      <div class="undobar" data-testid="retire-undo" role="status">
        <!-- UX-3 (audit 2026-11-10): echo the retired card's own words — in a dark room
             you can't tell whether you nuked the card you loved without its text. -->
        <span>Never showing “{retiredUndo?.text}” again.</span>
        <button class="undobtn" onclick={undoRetire} data-testid="retire-undo-btn">Undo</button>
      </div>
    {/if}
    {#if swipeUndo}
      <!-- One-step undo for a swipe, same quiet-bar language as the retire undo. -->
      <div class="undobar" data-testid="swipe-undo" role="status">
        <span>{swipeUndo.label}.</span>
        <button class="undobtn" onclick={undoSwipe} data-testid="swipe-undo-btn">Undo</button>
      </div>
    {/if}

    <!-- The floating games fab is gone (UI audit 2026-12-10 #15): it sat ON the card's right edge,
         inside the swipe-back swipe surface, with a cryptic glyph. The labeled entry now rides the
         dock, where a label costs no swipe area. -->

    {#if dockMoreOpen}
      <!-- Audit 2026-12-22 #22: the scrim was a fixed child of the backdrop-filtered dock, so it
           only dimmed the dock's own rectangle. As a stage sibling it covers the whole screen. -->
      <div class="sheet-scrim" data-dialog-exempt aria-hidden="true" onclick={() => (dockMoreOpen = false)}></div>
    {/if}
    <nav class="dock glass" class:more-open={dockMoreOpen} data-testid="dock" inert={chromeHidden || !!gateCardNow}>
      {#if landing}
        <span class="landing-dock">
          {#if keepPlaying}
            <button class="btn btn-ghost" onclick={() => dispatch({ type: 'KEEP_PLAYING' })} data-testid="keep-playing" title="the night is not over — deal the next card">Keep playing</button>
          {/if}
          <!-- Audit 2026-12-22 #3/#29: the anchor closing ritual is an invitation here, never a
               gate — "End the night warm" goes straight to Celebration; this door is optional. -->
          <button class="btn btn-ghost" onclick={() => dispatch({ type: 'CLOSING_START' })}>Close together</button>
          <button class="btn btn-primary" onclick={end} data-testid="finish">
            End the night warm <Icon name="heart" />
          </button>
        </span>
      {:else}
        {#if commanding && !bannerDismissed && !dockMoreOpen}
          <div class="commandbanner" data-testid="command-banner">
            <Icon name="request" size={15} />
            {commanding === 'a' ? (names.a || 'You') : (names.b || 'They')} made a request — skip or soften anytime.
            <button class="cb-close" onclick={() => (bannerDismissed = true)} aria-label="Close">✕</button>
          </div>
        {/if}
        <button class="btn btn-ghost" onclick={soften} disabled={!card.soften} title="show the softer variant">
          <Icon name="soften" /> <span class="lbl">{soft ? 'Back up' : 'Soften'}</span>
        </button>
        <button class="btn btn-ghost" onclick={skip} disabled={skips <= 0} data-testid="skip" aria-label="Skip">
          <Icon name="skip" /> <span class="lbl">Skip</span>
        </button>
        {#if relOpen && night.release && night.release.state !== 'spent'}
          <div class="rel-pop" id="release-pop" data-testid="release-pop" role="dialog" aria-modal="true" aria-label="The release — who decides" use:dialogFocus={{ close: () => (relOpen = false), restore: () => relStar?.focus() }}>
            <p class="rel-h dim">{(night.release.holder === 'a' ? names.a : names.b) || 'They'} hold{names.a || names.b ? 's' : ''} the release</p>
            {#if night.release.holder === night.turn}
              <button class="btn btn-ghost" onclick={giftRelease} data-testid="release-gift">Gift it — they decide</button>
              <button class="btn btn-ghost" onclick={spendRelease} data-testid="release-spend">Choose our last move</button>
              <!-- Modal trap (e6cc924) inerts the star, so tap-star-to-close no longer
                   exists: the holder branch needs its own visible dismiss, like the
                   non-holder branch below, or touch users must gift/spend to escape. -->
              <button class="btn btn-ghost" onclick={() => { relOpen = false; relStar?.focus(); }} data-testid="release-close">Close</button>
            {:else}
              <button class="btn btn-ghost" onclick={() => { relOpen = false; relStar?.focus(); }} data-testid="release-close">Close</button>
            {/if}
          </div>
        {/if}
        <button class="btn btn-primary" onclick={next} data-testid="next">
          {commanding ? 'Done' : 'Next'} <Icon name="pass" />
        </button>
        <button bind:this={dockMoreEl} class="icon-btn more" class:open={dockMoreOpen} data-testid="dock-more" aria-label="More actions" aria-haspopup="dialog" aria-expanded={dockMoreOpen} onclick={() => { dockMoreOpen = !dockMoreOpen; tokenConfirm = false; }} title="more actions — request, never again, end the night"><span aria-hidden="true">⋯</span><span class="more-lbl" aria-hidden="true">more</span></button>
        {#if dockMoreOpen}
          <div class="more-sheet" data-testid="dock-sheet" role="dialog" aria-modal="true" aria-labelledby="dock-sheet-title" use:dialogFocus={{ close: () => (dockMoreOpen = false), restore: () => dockMoreEl?.focus() }}>
            <!-- TalkBack audit 2026-12-22: the sheet exposed an UNLABELLED dialog container.
                 aria-label on a role=dialog div did not reach the Android node, so the sheet
                 now has a real heading and aria-labelledby. -->
            <h2 id="dock-sheet-title" class="sheet-title">More actions</h2>
            {#if !tokenConfirm}
              <button class="btn btn-ghost token" aria-label="Spend a request token" onclick={() => (tokenConfirm = true)} disabled={(night.tokens?.[night.turn] ?? 0) <= 0} data-testid="token" title="spend a request token — invite them to choose the next move; skip and soften stay available">
                <Icon name="request" /> <span class="lbl">Request</span>
              </button>
            {:else}
              <div class="token-confirm" data-testid="token-confirm" role="group" aria-label="Confirm request">
                <p>Use one request? They pick the next move. You'll have {Math.max(0, (night.tokens?.[night.turn] ?? 0) - 1)} left.</p>
                <div class="token-confirm-row">
                  <button class="btn btn-ghost" data-testid="token-keep" onclick={() => (tokenConfirm = false)}>Keep it</button>
                  <button class="btn btn-primary" data-testid="token-use" onclick={() => { tokenConfirm = false; dockMoreOpen = false; spendToken(); }}>Use request</button>
                </div>
              </div>
            {/if}
            <button class="btn btn-ghost retire" onclick={() => { dockMoreOpen = false; retire(); }} title="never show this card again" aria-label="Never again">
              <Icon name="ban" /> <span class="lbl">Never again</span>
            </button>
            <!-- Audit 2026-12-22 #22: a full-width labeled row — the old round icon-btn stacked the
                 icon on top of its own "end" micro-label. Keeps the .icon-btn.end hook the
                 journeys drive, and a stable testid for the new night-end journey. -->
            <button class="icon-btn end" class:armed={endArmed} onclick={() => { dockMoreOpen = false; requestEnd(); }} aria-label={endArmed ? 'Tap again to end the night' : 'End the night'}><Icon name="end" /><span class="lbl">End the night</span></button>
          </div>
        {/if}
        <!-- UX-2: two-step end. Tap 1 arms (pill shows), tap 2 or 'End it' confirms.
             Larger target (44px btn), moved visually apart by the armed pill itself. -->
        {#if endArmed}
          <div class="end-confirm" data-testid="end-confirm" role="alertdialog" aria-modal="true" aria-label="End the night?" use:dialogFocus={{ close: cancelEndArm, initial: '.end-no' }}>
            <span class="end-q">End it?</span>
            <button class="end-yes" onclick={() => { cancelEndArm(); end(); }} data-testid="end-confirm-yes">End it</button>
            <button bind:this={endKeepEl} class="end-no" onclick={cancelEndArm} aria-label="Keep playing">✕<span>Keep playing</span></button>
          </div>
        {/if}
      {/if}
    </nav>
    {#if paused}
      {#if lazyComp.pause}{@const PauseLazy = lazyComp.pause}<PauseLazy
        recapArc={recapArc}
        recapLine={recapLine}
        recapKept={recapKept}
        keeper={night.keeper ?? null}
        pauseOutcomesSentences={pauseOutcomesSentences}
        onkeeperpick={(cardId: string) => dispatch({ type: 'KEEPER_PICK', cardId })}
        onkeeperclear={() => dispatch({ type: 'KEEPER_CLEAR' })}
        onresume={togglePause}
        onend={endFromPause}
      />{:else}{@render lazyFallback('pause')}{/if}
    {/if}
  </main>
{:else if screen === 'games'}
  {#if lazyComp.games}{@const GamesHubLazy = lazyComp.games}  <GamesHubLazy
    initialRoom={bootRoom}
    oninitialroomconsumed={() => (bootRoom = null)}
    registerback={(h: (() => boolean) | null) => (gamesBack = h)}
    firstNight={persisted.nights.length === 0}
    onplay={(g: { id: string; seconds: number; needsReveal: boolean; players: 1 | 2 }) => dispatch({ type: 'CLOSER_START', game: g.id as GameId, seconds: g.seconds, needsReveal: g.needsReveal, players: g.players, returnTo: gamesFrom === 'play' ? gamesReturnTo() : { type: 'games' } })}
    onshoot={async () => {
      // fix300 #2: a live in-memory night reached from setup is unresumed
      // (or finished) — its payoff must not deal before consent renewal.
      // Only a night opened from play, or no night at all (silent begin
      // below), may enter. The reducer re-checks at start and deal time.
      if (gamesFrom !== 'play' && nightLive()) { screen = 'setup'; return; }
      // A saved legacy night may be live without the new consent field. The guard
      // must run before the live-night shortcut or Shoot can deal an adult card.
      if (!canBeginNight()) { screen = 'setup'; return; }
      // With no night running, the shoot round OPENS one: it begins silently (no card
      // yet) and the round's payoff card becomes the night's first card. That keeps the
      // night tally honest - the card is dealt by the reducer's own draw path.
      if (!nightLive()) {
        if (lifecycle.state.starting) return;
        lifecycle.state.starting = true;
        try {
          await loadDecksForMode(mode); await loadDecks(decks);
          if (!canBeginNight()) { screen = 'setup'; return; }
          clearNight(); unlockAudio(); void wakeLock.lock(); begin(true); persistNight();
        } catch {
          lifecycle.state.startError = 'Could not load the decks — your saved night is untouched. Try again.';
          screen = 'setup';
          return;
        } finally { lifecycle.state.starting = false; }
      }
      dispatch({ type: 'SHOOT_START', mode: 'target', returnTo: gamesReturnTo() });
    }}
    onclose={closeGamesHub}
    onwheel={async () => {
      // fix300 #2: same unresumed/finished-night rule as Shoot.
      if (gamesFrom !== 'play' && nightLive()) { screen = 'setup'; return; }
      // Same legacy-consent rule as Shoot: a live saved night is not proof of opt-in.
      if (!canBeginNight()) { screen = 'setup'; return; }
      // With no night running, the wheel OPENS one: it begins silently (no card yet)
      // so a card segment has a night to land in. Same rule as the shoot round.
      if (!nightLive()) {
        if (lifecycle.state.starting) return;
        lifecycle.state.starting = true;
        try {
          await loadDecksForMode(mode); await loadDecks(decks);
          if (!canBeginNight()) { screen = 'setup'; return; }
          clearNight(); unlockAudio(); void wakeLock.lock(); begin(true); persistNight();
        } catch {
          lifecycle.state.startError = 'Could not load the decks — your saved night is untouched. Try again.';
          screen = 'setup';
          return;
        } finally { lifecycle.state.starting = false; }
      }
      wheelPick = null;
      wheelNotice = '';
      dispatch({ type: 'WHEEL_START', returnTo: gamesReturnTo(), segments: wheelPool().map((s) => s.id) });
    }}
  />{:else}{@render lazyFallback('games')}{/if}
{:else if screen === 'shoot' && shootState}
  {#if lazyComp.shoot}{@const ShootLazy = lazyComp.shoot}  <ShootLazy
    mode={shootState.mode}
    stage={shootState.stage}
    shotCount={shootState.shotCount}
    onhit={() => dispatch({ type: 'SHOOT_HIT' })}
    onfallback={() => dispatch({ type: 'SHOOT_FALLBACK' })}
    onroundend={() => dispatch({ type: 'SHOOT_ROUND_END' })}
    onexit={() => { dispatch({ type: 'SHOOT_EXIT' }); keep('game', 'Shoot', { rounds: shootState?.shotCount ?? 0 }); }}
  />{:else}{@render lazyFallback('shoot')}{/if}
{:else if screen === 'closer' && closerState}
  {#if lazyComp.closer}{@const CloserLazy = lazyComp.closer}  <CloserLazy
    game={closerState.game}
    stage={closerState.stage}
    round={closerState.round}
    {names}
    onbegin={() => dispatch({ type: 'CLOSER_BEGIN' })}
    ontick={() => dispatch({ type: 'CLOSER_TICK' })}
    onpickcomfort={(value: 'hands' | 'shoulder' | 'close') => dispatch({ type: 'CLOSER_PICK_COMFORT', value })}
    ontap={() => dispatch({ type: 'CLOSER_TAP' })}
    onclose={() => {
      const endedNight = closerState?.closing === true && closerState?.stage === 'close';
      dispatch({ type: 'CLOSER_CLOSE' });
      if (endedNight) void wakeLock.unlock();
    }}
    onskip={() => dispatch({ type: 'CLOSER_SKIP' })}
    onleave={() => {
      const c = closerState;
      if (!c) return;
      const game = c.game;
      const wasClosing = c.closing === true;
      const name = (GAMES as unknown as { [k: string]: { name?: string } | undefined })[game]?.name ?? game;
      const rounds = c.round?.rally ?? 0;
      dispatch({ type: 'CLOSER_LEAVE' });
      if (wasClosing) { void wakeLock.unlock(); return; }
      if (game !== 'life') keep('game', name, { rounds });
    }}
    oncomplete={() => dispatch({ type: 'GAME_AWARD' })}
    onrecord={closerState.game === 'life' ? (counts: Record<string, number>) => keep('life', 'A Life', counts) : undefined}
    backlabel={closerState.closing ? 'Finish the night' : nightLive() ? 'Back to the night' : 'Back to the games'}
  />{:else}{@render lazyFallback('closer')}{/if}
{:else if screen === 'wheel' && wheelState}
  {#if gateCardNow}<div class="safeword-gate-fixed">{@render gatePrompt()}</div>{/if}
  {#if lazyComp.wheel}{@const WheelLazy = lazyComp.wheel}  <WheelLazy
    segments={wheelPool()}
    targetId={wheelState.targetId}
    spinning={wheelState.stage === 'spin'}
    landedId={wheelState.landedId}
    promise={wheelPromise()}
    controls={!wheelPick && !wheelEndArmed}
    declinesLeft={Math.max(0, WHEEL_MAX_DECLINES - ((night.wheelDeclinesAtCount ?? -1) === night.count ? (night.wheelDeclines ?? 0) : 0))}
    onlanded={(id: WheelSegmentId) => { haptics.landed(); dispatch({ type: 'WHEEL_LANDED', id }); }}
    onaccept={() => wheelAccept()}
    onskip={() => dispatch({ type: 'WHEEL_SKIP' })}
    onsoften={() => wheelAccept(undefined, true)}
    onexit={() => dispatch({ type: 'WHEEL_EXIT' })}
  />{:else}{@render lazyFallback('wheel')}{/if}
  {#if wheelNotice}<p class="wheel-notice" role="status" data-testid="wheel-notice">{wheelNotice}</p>{/if}
  {#if wheelPick}
    <div class="wheel-pick" data-testid="wheel-pick" role="dialog" aria-modal="true" aria-labelledby="wheel-pick-title" use:dialogFocus={{ close: () => (wheelPick = null), initial: '[data-testid="wheel-pick-truth"]', restore: () => { void tick().then(() => document.querySelector<HTMLElement>('[data-testid="wheel-accept"]')?.focus()); } }}>
      <p id="wheel-pick-title">{wheelPick === 'wildcard' ? 'You pick the kind of card.' : 'The other player picks the kind of card.'}</p>
      <div class="wheel-pick-row">
        <button class="btn" onclick={() => { wheelPick = null; wheelAccept(['truth']); }} data-testid="wheel-pick-truth">Truth</button>
        <button class="btn" onclick={() => { wheelPick = null; wheelAccept(['dare']); }} data-testid="wheel-pick-dare">Dare</button>
        <button class="btn" onclick={() => { wheelPick = null; wheelAccept(['challenge']); }} data-testid="wheel-pick-challenge">Challenge</button>
        <button class="btn btn-ghost" onclick={() => { wheelPick = null; wheelSoftenPending = false; }} data-testid="wheel-pick-cancel">Not now</button>
      </div>
    </div>
  {/if}
  {#if wheelEndArmed}
    <div class="wheel-pick" data-testid="wheel-end-confirm" role="alertdialog" aria-modal="true" aria-label="End the night?" use:dialogFocus={{ close: () => (wheelEndArmed = false), initial: '[data-testid="wheel-end-no"]' }}>
      <p>End the night here?</p>
      <div class="wheel-pick-row">
        <button class="btn btn-ghost" onclick={() => (wheelEndArmed = false)} data-testid="wheel-end-no">Keep playing</button>
        <button class="btn btn-primary" onclick={() => { wheelEndArmed = false; end(); }} data-testid="wheel-end-yes">End it</button>
      </div>
    </div>
  {/if}
{:else if screen === 'celebrate'}
  {#if lazyComp.celebrate}{@const CelebrationLazy = lazyComp.celebrate}<CelebrationLazy cards={count} nights={persisted.nights.length} history={persisted.nights} names={names} tokens={night.tokens ?? { a: 0, b: 0 }} release={releaseUsed} seeds={night.seeds ?? []} recap={{ cards: recapLine.cards, skips: recapLine.skips, tokens: recapLine.tokens, keeperLabel: night.keeper ? (recapKept.find((k) => k.id === night.keeper)?.label ?? null) : null, outcomesSentences: (() => { const lastNight = persisted.nights[persisted.nights.length - 1]; if (!lastNight?.outcomesTop) return []; return formatOutcomesSentences(lastNight.outcomesTop, (id) => { const c = lookupCardFn(id); return c ? (c.text.length > 58 ? c.text.slice(0, 58) + '…' : c.text) : null; }); })() }} onAgain={() => begin()} onHome={home} />{:else}{@render lazyFallback('celebrate')}{/if}
{/if}

<style>
  .stage {
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    z-index: 1;
    padding: clamp(12px, 2.4vmin, 28px);
    gap: clamp(10px, 2vmin, 20px);
    min-height: 0;
  }
  /* UX-10(C) stage mode: the card IS the screen. Chrome fades to whispers but stays
     interactive (a tap restores its element — hover/focus rules below). The card itself
     never fades. Desktop-width card treatment reused (the >=1024px breakpoint), plus a
     wider cap since the chrome is out of the way. */
  .stage.stage-mode { padding: clamp(10px, 1.6vmin, 20px); }
  /* the wheel's kind-picker: the couple picks what the wheel promised to ask for */
  .wheel-pick {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: clamp(12px, 3vmin, 22px);
    background: var(--glass);
    border-top: 1px solid var(--edge);
    z-index: 2;
  }
  .wheel-pick p { margin: 0; color: var(--ink); font-size: 1rem; }
  .wheel-notice { margin: 0; padding: 10px 16px; text-align: center; color: var(--ember-soft); font-size: 0.95rem; }
  .wheel-pick-row { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; }
  .safeword-gate { display: flex; flex-direction: column; gap: 14px; align-items: stretch; text-align: center; padding: clamp(20px, 4vmin, 36px); border-radius: 20px; }
  .safeword-gate h2 { margin: 0; font-size: clamp(22px, 4vmin, 34px); }
  .safeword-gate p { margin: 0; color: var(--ink-dim); line-height: 1.5; }
  .sg-field { display: flex; flex-direction: column; gap: 6px; text-align: left; font-size: 13px; color: var(--ink-dim); }
  .sg-field input { min-height: 44px; padding: 12px 14px; border-radius: 999px; background: var(--glass-strong); border: 1px solid var(--edge-strong); color: var(--ink); font: inherit; text-align: center; }
  /* A failed write used to be visible only inside Privacy; say it where it happens. */
  .save-warn { position: fixed; top: 6px; left: 50%; transform: translateX(-50%); z-index: 70; margin: 0; font-size: 12px; color: var(--ember-soft); pointer-events: none; }
  .safeword-gate-fixed { position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; padding: 20px; background: rgba(10, 7, 9, 0.82); backdrop-filter: blur(18px); }
  .safeword-gate-fixed .safeword-gate { width: min(92vw, 520px); }
  /* #4: the landing's doors sit side by side; display:contents keeps the dock's flex row
     unchanged so the primary button keeps its stretch. Audit 2026-12-22: three doors
     (Keep playing / Close together / End the night warm) must wrap at 360px, never clip. */
  .landing-dock { display: contents; }
  .dock:has(.landing-dock) { flex-wrap: wrap; }
  /* Physical tabletop stage: the card rests flat on espresso felt with a hard contact edge —
     no floating app shadow, no neon seal ring, matte sheet with paper tooth, debossed pips. */
  /* Felt + vignette now live on #app so the surface is continuous through the
     top edge; .stage adds no second background or padding seam. */
  .stage.stage-mode { background: transparent; padding: 0; }
  /* Only the interactive exit control clears the S23 punch-hole, not the tabletop. */
  .stage.stage-mode .topbar { padding-top: var(--safe-top); }
  .stage.stage-mode :global(.card) {
    /* r10 die-cut tabletop card ... sharper corners. r13: jurors want a PHOTOGRAPHIC paper
       shadow — real thick cardstock casts an offset, directional shadow (lamp upper-left,
       so it slips down-right), not a uniform halo. Two offset layers + one soft field. */
    border-radius: 14px 9px 13px 10px / 10px 14px 9px 13px;
    /* r13 die-cut punch: jurors called the rounding "standard" — a scallop nick on the
       top-left edge (punched-tag corner) breaks the uniform arc like a die-cut ticket. */
    clip-path: polygon(0 0, 0 6px, 4px 9px, 0 12px, 0 100%, 100% 100%, 100% 0);
    box-shadow:
      0 3px 0 -1px #0a0607,
      0 4px 0 0 rgba(212, 164, 90, 0.14),
      0 6px 0 -1px rgba(6, 3, 4, 0.72),
      4px 12px 16px -8px rgba(0, 0, 0, 0.55),
      9px 26px 38px -14px rgba(0, 0, 0, 0.42),
      0 2px 4px rgba(0, 0, 0, 0.42);
  }
  /* r11 blind-deboss medallion: jurors read the baked brass coin as a "fantasy game
     UI / digital bevel"; the seal is now pressed into the same dark stock (a blind
     emboss with a warm top lip, deep lower wall and a struck keyhole), no coin gloss. */
  .stage.stage-mode :global(.plate-seal) {
    background:
      radial-gradient(circle at 38% 30%, rgba(255, 236, 200, 0.09) 0%, transparent 46%),
      radial-gradient(circle at 50% 56%, #2b1a13 0 58%, #20120d 82%, #170d09 100%);
    border: 0;
    /* r16 die-cut blind deboss: no floating drop shadow; the stamp is pressed INTO
       the stock (cut edge, dark upper wall, lit lower lip, one tight contact line). */
    box-shadow:
      inset 0 0 0 1px rgba(8, 4, 3, 0.85),
      inset 0 3px 5px rgba(0, 0, 0, 0.72),
      inset 0 -2px 4px rgba(255, 216, 164, 0.14),
      0 1px 0 rgba(255, 220, 170, 0.16),
      0 2px 1px rgba(0, 0, 0, 0.35);
  }
  .stage.stage-mode :global(.plate-seal)::before {
    background: repeating-conic-gradient(rgba(226, 186, 122, 0.32) 0deg 1.1deg, transparent 1.1deg 6deg);
  }
  .stage.stage-mode :global(.plate-seal)::after { border-color: rgba(226, 186, 122, 0.36); }
  /* r11: the seal mark is STRUCK into the foil seal (dark recessed keyhole with a lit
     lower lip), not a crisp white icon printed on top. */
  .stage.stage-mode :global(.plate-mark) {
    color: color-mix(in srgb, #c99b56 56%, #1f0d06);
    opacity: 1; mix-blend-mode: normal;
    filter: drop-shadow(0 1px 0 rgba(255, 228, 186, 0.34)) drop-shadow(0 -1px 0 rgba(0, 0, 0, 0.78));
  }
  .stage.stage-mode .topbar,
  .stage.stage-mode .dock { opacity: 0; pointer-events: none; transition: opacity 0.3s ease; }
  .stage.stage-mode.chrome-peek .topbar, .stage.stage-mode.chrome-peek .dock { opacity: 1; pointer-events: auto; }
  /* Tier-1 no roach motel: exit-stage button stays clickable AND visible even
     with chrome hidden — it lives outside the inert topbar (fix300 #52). */
  /* r13b THE WAX GROUND: real poured wax interacts with the surface it lands on — the felt
     is compressed darker around the pour (ambient occlusion) and sloppy drips sit beside
     the main pour. Without this the seal floats as a pasted sticker (jury, every round).
     r13g: with the baked sprite carrying its own satellites + shadow, the CSS ground's
     extra dark well + drips DOUBLE the effect and turned the seal into a black blot
     (measured r52: cardcraft 7.5, zoom shows a dark crater). Ground now = whisper AO only. */
  .wax-ground {
    position: fixed; top: calc(var(--safe-top, 0px) + 6px); right: 12px; z-index: 5;
    width: 54px; height: 54px; pointer-events: none;
    filter: url(#wax-press);
  }
  .wax-ground::before {
    /* compressed-felt depression under and around the pour — reduced: the sprite's own
       baked shadow does the work; this is only the wider felt compression */
    content: ''; position: absolute; inset: -2px; border-radius: 50%;
    background: radial-gradient(circle at 44% 40%, rgba(0, 0, 0, 0.16) 0 55%, rgba(0, 0, 0, 0.08) 74%, transparent 88%);
  }
  .wax-ground::after {
    /* satellites are baked in the sprite now — no CSS drips */
    content: none;
  }
  .icon-btn.stage-exit {
    /* r13g BAKED WAX SPRITE: jurors named the CSS-gradient wax "flat/digital" in 6+ rounds
       (tally r41-r51). Procedural gradients plateaued — the pour is now a baked PNG
       (src/textures/wax-seal.png, generated 2027-01-02): irregular silhouette, directional
       crest->slip lighting, bead ring, pits, off-center well, satellites, intaglio cut + lit
       lip, ambient ground shadow — all in the sprite. The button keeps its geometry + a11y;
       the visual is the texture. filter keeps only the wax-press silhouette wobble. */
    position: fixed; top: calc(var(--safe-top, 0px) + 8px); right: 14px; z-index: 6;
    width: 46px; height: 46px; min-width: 44px; padding: 0; margin: 0;
    display: grid; place-items: center;
    border-radius: 46% 54% 52% 48% / 50% 46% 54% 50%; border: 0;
    background: url('../textures/wax-seal.png') center / 100% 100% no-repeat;
    color: transparent;
    font-size: 19px; line-height: 1; font-weight: 650;
    box-shadow: none;
    filter: url(#wax-press);
    opacity: 1;
    transform: rotate(-4deg);
    transition: opacity 0.25s ease, transform 0.2s var(--spring);
    animation: seal-stamp 260ms cubic-bezier(0.2, 1.4, 0.4, 1) both;
  }
  @keyframes seal-stamp { from { opacity: 0; transform: rotate(-5deg) scale(1.25); } to { opacity: 1; transform: rotate(-5deg) scale(1); } }
  @media (prefers-reduced-motion: reduce) { .icon-btn.stage-exit { animation: none; } }
  /* stamped inner ring: the baked sprite already carries the well/cut/lip — the extra
     CSS crescent double-shaded it (r52 measured). content:none. */
  .icon-btn.stage-exit::before {
    content: none;
  }
  .icon-btn.stage-exit::before { left: 6px; }
  .icon-btn.stage-exit::after { right: 6px; }
  .icon-btn.stage-exit:active { transform: rotate(-5deg) translateY(1px) scale(0.96); }
  /* The inert topbar's own Fullscreen button must not duplicate the whisper
     exit in the accessibility tree / role queries while chrome is hidden. */
  .stage-mode:not(.chrome-peek) .topbar [aria-label="Fullscreen"] { display: none; }
  .stage-exit:hover, .stage-exit:focus-visible { opacity: 1; }
  /* Dock is hidden in stage mode, so move the one-time a11y hint there (no topbar collision). */
  .stage.stage-mode .stage-hint { top: auto; bottom: 12px; }
  /* Chrome-free authored face: gameplay timer and glowing pips stay in normal play,
     hidden only in stage mode (aria-live card announcements preserved). */
  .stage.stage-mode :global(.timer),
  .stage.stage-mode :global(.art-pips) { display: none; }
  .stage.stage-mode :global(.art-treatment) {
    background-image: radial-gradient(ellipse at 50% 42%, transparent 46%, rgba(75,40,20,.12) 100%),
      repeating-conic-gradient(from 0deg at 22% 28%, rgba(90,48,24,.035) 0deg .4deg, transparent .4deg 2.2deg);
  }
  /* Embossed wax heat beads replace flat digital capsules in stage mode. */
  .stage.stage-mode :global(.dots i) { background: rgba(0,0,0,.5); box-shadow: inset 0 1px 1px rgba(255,235,205,.22); }
  .stage.stage-mode :global(.dots i.on) {
    background: radial-gradient(circle at 35% 30%, var(--gold), color-mix(in srgb, var(--gold) 45%, var(--bg)) 70%);
    box-shadow: inset 0 1px 1px color-mix(in srgb, var(--ink) 35%, transparent), 0 1px 0 color-mix(in srgb, var(--bg) 80%, transparent);
  }
  .lazy-load { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; color: var(--ink-dim); font-size: 14px; }
  .lazy-ring { width: 34px; height: 34px; border-radius: 50%; border: 3px solid var(--edge-strong); border-top-color: var(--ember); animation: lazy-spin 0.9s linear infinite; }
  @keyframes lazy-spin { to { transform: rotate(360deg); } }
  .econ-hint { margin: 0 auto; padding:5px 2px 1px;font-size:var(--fs-fine);line-height:1.4;color:var(--ink-dim);background:0;border-top:1px solid var(--edge);display:inline-flex;align-items:center;gap:8px; text-align: left; }
  /* Economy demoted once taught. */
  .econ-quiet .tokens,.econ-quiet .skips{opacity:.72}
  .econ-quiet .tokens:hover,.econ-quiet .tokens:focus-within,.econ-quiet .skips:hover{opacity:1}
  /* The dismiss button measured 31x16 on the first card — below the 44px touch floor.
     Same fix as the release star: glyph stays inline, the hit area expands invisibly. */
  /* r33: was a rounded ember-tinted pill (jurors: "Got it tooltip pill = modern SaaS geometry").
     Stamped text action in the display face with an ember underline — same language as the
     sketched table notes, no container. Hit area stays 44px via ::after. */
  /* r34b (jury: "Got It = generic yellow-bordered SaaS link"): the dismiss is a round
     INKED SEAL stamped at the foot of the note — double ring, serif small-caps, slight
     tilt. 34px visible chop with a 46px hit area; the row height barely changes. */
  .econ-hint button { position: relative; width: 34px; height: 34px; padding: 0; display: inline-grid; place-items: center;
    border-radius: 50%; background: none; color: var(--ember-soft); white-space: nowrap; flex: none;
    font: inherit; font-weight: 700; font-size: 10px; line-height: 1; cursor: pointer;
    font-family: var(--font-display, Georgia, serif); font-variant: small-caps; letter-spacing: 0.04em;
    box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--ember) 52%, var(--cta-bg)), inset 0 0 0 3px color-mix(in srgb, var(--bg) 70%, transparent);
    transform: rotate(-7deg); text-shadow: 0 1px 0 rgba(0, 0, 0, 0.55); }
  .econ-hint button::after { content: ''; position: absolute; inset: -6px; }
  .stage-hint {
    /* r10 matte stock note instead of a translucent glass pill.
       r13c (jury: "flat digital gradient box"): an INKED TABLE NOTE scrawled on the felt —
       no container at all, display serif italic, debossed. The felt itself is the paper. */
    position: absolute; top: calc(var(--safe-top, 34px) + 8px); left: 50%; transform: translateX(-50%); z-index: 5; margin: 0; padding: 4px 8px;
    border-radius: 0;
    background: none;
    border: 0;
    font-family: var(--font-display, Georgia, serif);
    font-style: italic;
    /* w2r (jury shell-lane, every run: "standard system italic sans-serif rather than a
       period-appropriate serif"): the default fontsource import ships the WGHT-only file,
       whose italic is NOT loaded — the browser synthesized the slant. The full-variable
       italic (SOFT/WONK/opsz axes) is imported above; pin the small-size axes so a 12.5px
       table note reads as pressed type, not a scaled-down display face. */
    font-variation-settings: 'SOFT' 70, 'WONK' 1, 'opsz' 12;
    font-variant: small-caps;
    color: color-mix(in srgb, var(--ink-dim) 88%, #d4a45a);
    font-size: 12.5px; letter-spacing: 0.03em; text-align: center; pointer-events: none;
    /* r13d: jurors still read "unstyled sans italic" — push the deboss full-depth like the
       card body: pressed wall + warm lit lip, not a plain drop shadow. */
    text-shadow: 0 2px 1px rgba(0, 0, 0, 0.85), 0 -1px 0 rgba(255, 232, 188, 0.16);
  }
  .stage.stage-mode .topbar { margin-top: calc(-1 * clamp(4px, 0.8vmin, 10px)); }
  @media (min-width: 1024px) {
    .stage.stage-mode .cardzone :global(.card) { width: min(90vw, 1120px); }
    .stage.stage-mode .cardzone :global(.text.xl) { font-size: clamp(32px, 5vmin, 96px); }
    .stage.stage-mode .cardzone :global(.text.lg) { font-size: clamp(30px, 4.5vmin, 82px); }
    .stage.stage-mode .cardzone :global(.text.md) { font-size: clamp(27px, 3.9vmin, 68px); }
    .stage.stage-mode .cardzone :global(.text.sm) { font-size: clamp(24px, 3.4vmin, 56px); }
    .stage.stage-mode .cardzone :global(.text.xs) { font-size: clamp(21px, 2.8vmin, 44px); }
  }
  /* B3 (UI audit 6375, reproduced on the S23 at 1.3): the bar overflowed and clipped the PAUSE
     button to "PAUS" with the mute button fully off-screen — an unreachable control, not just a
     cosmetic ellipsis. Wrapping is the only fix that cannot clip at any font scale: shrinking a
     label would still fail at the next scale up. Nothing is hidden; the bar grows instead. */
  /* Camera clearance lives on the CONTENT, not on #app: the felt stays edge-to-edge
     (#app:has(.stage) keeps padding-top 0) while the topbar row starts below the
     notch instead of under the punch-hole (S23 WebView reports env inset 0). */
  .topbar { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; row-gap: 6px; min-width: 0;
    padding-top: max(var(--safe-top), env(safe-area-inset-top)); }
  .modetag {
    font-size: 13px;
    font-weight: 600;
    color: var(--ink-dim);
  }
  .skips { display: inline-flex; gap: 3px; align-items: center; }
  /* the pips alone were ambiguous (how many skips left?) - the count makes it readable */
  .skips-n { font-size: 12.5px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--ink); }
  .turn-ind { font-family: var(--font-display); font-size: 15px; font-weight: 600; color: var(--ink); flex: 0 1 auto; min-width: 0; display: inline-flex; align-items: center; gap: 7px;
    /* r13e: the turn line is the loudest HUD text — stamp it into the felt like the card
       meta (pressed wall + lit lip), not flat white UI text.
       r13f: jurors' #1 remaining gap is "topbar text = mobile app territory". The turn
       line becomes an INLAID BRASS NAMEPLATE on the felt rail: warm metal gradient,
       die-cut corners, dark struck walls — the text sits IN metal, not on the UI. */
    text-shadow: 0 2px 1px rgba(0, 0, 0, 0.8), 0 -1px 0 rgba(255, 232, 188, 0.14);
    /* r34 (jury x2: "thin rounded-rectangle floating pills"): the turn line is not a
       plate at all — it is the loudest title on the felt, stamped straight into the
       cloth next to its struck diamond. No box, no radius, no fill. */
    padding: 2px 0 3px;
    border-radius: 0;
    background: none;
    box-shadow: none;
  }
  .turn-ind::before { content: ''; width: 6px; height: 6px; border-radius: 0; transform: rotate(45deg); flex: none; border: 1px solid currentColor; background: none; }
  /* F2 (wiring audit 2026-12-28): letterpress ink first — seat colour demoted to the diamond stamp + rule (was: full seat-blue text + blue underline reading "web notification"). */
  .turn-ind.a::before { background: var(--p1); }
  /* r13g (jury r54: "bright cyan diamond feels digital-native vs the sepia/brass palette"):
     the seat diamonds keep their identity hue but are pressed into the brass world —
     deepened, desaturated, with a struck metal shadow. Identity survives, neon dies. */
  .turn-ind.a::before, .turn-ind.b::before {
    box-shadow: inset 0 1px 1px rgba(255, 232, 188, 0.25), inset 0 -1px 1px rgba(0, 0, 0, 0.5), 0 1px 1px rgba(0, 0, 0, 0.45);
  }
  .turn-ind.a::before { background: color-mix(in srgb, var(--p1) 62%, #3a2a18); }
  .turn-ind.b::before { background: color-mix(in srgb, var(--p2) 62%, #3a2a18); }
  .turn-ind.b::before { background: var(--p2); }
  /* r13e: token counters are peg-board tallies, not notification badges — deboss + serif. */
  .tk, .tk-who, .skips-n { text-shadow: 0 1.5px 1px rgba(0, 0, 0, 0.75), 0 -1px 0 rgba(255, 232, 188, 0.10); }
  .skips-n { font-family: var(--font-display, Georgia, serif); }
  /* Device 2026-12-22: at S23 metrics the release pill painted OVER the turn label while the
     row still measured as fitting (font metrics differ from Chromium on Windows). Owning a
     full row at phone widths is deterministic - no width assumption can collide. */
  @media (max-width: 420px) {
    /* Calm chrome: row 1 turn + labeled icons, row 2 one quiet economy line
       (Requests F 3 C 3, release, Skips 6) — sentence case, no rules or boxes,
       every label and 44px target kept. */
    .topbar { gap: 10px; row-gap: 0; }
    .topbar .skips{margin-left:auto}
    .tokens-lbl,.skips-lbl,.rel-lbl,.topbar .tk{font-size:12px}
    .topbar .tk:not(.cur) .tk-who{color:var(--ink-dim)}
    .topbar .modetag { display: none; }
    .topbar.landing-econ .modetag { display: inline; }
    .turn-ind { flex: 1 1 auto; order: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .topbar .icon-cluster { order: 2; }
    .topbar .tokens { order: 3; }
    .topbar .skips { order: 4; }
    .topbar .skips i { display: none; }
    .topbar .icon-btn { min-width: 44px; width: 44px; height: 44px; padding: 0 0 11px; border-bottom: 0; }
    .econ-hint { order: 5; flex: 1 1 100%; justify-content: center; }
    .icon-cluster { gap: 4px; }
  }
  .rel-lbl { font-size: 12.5px; }
  /* r13c: the whole top rail's wordmarks share the press serif — 'Requests'/'Skips' too. */
  .tokens-lbl, .skips-lbl, .rel-lbl { font-family: var(--font-display, Georgia, serif); font-variant: small-caps; letter-spacing: 0.03em; }
  .tokens-lbl {
    font-size: 12.5px;
    color: var(--ink-dim);
    margin-right: 2px;
  }
  .skips-lbl {
    font-size: 12.5px;
    color: var(--ink-dim);
    margin-right: 4px;
  }
  .skips-none { font-size: 0.6rem; color: var(--ink-dim); }
  /* tally BARS, not dots — round glowing dots next to the card's heat meter read
     as a second intensity scale (UX-4); a count should look like a count */
  .skips i {
    width: 3px;
    height: 10px;
    border-radius: 0;
    /* r13x: skip tally bars are INKED TICKS — a struck edge + deepening so they read as
       tally marks pressed into the felt, not LED segments. */
    background: color-mix(in srgb, var(--ember-soft) 64%, #4a1508);
    box-shadow: inset 0 1px 0 rgba(0, 0, 0, 0.55), inset 0 -1px 0 rgba(255, 232, 188, 0.14);
  }
  .tokens { display: inline-flex; gap: 6px; align-items: center; flex: 0 0 auto; }
  /* Stamped ink score counters, not glowing UI pills.
     r13c: set in the display serif small-caps so the rail reads print, not system UI. */
  .tokens, .modetag, .skips { font-family: var(--font-display, Georgia, serif); }
  .modetag { font-variant: small-caps; letter-spacing: 0.06em; }
  .tk {
    display: inline-flex; align-items: baseline;
    font-size: 12.5px; font-weight: 600; font-variant-numeric: tabular-nums;
    color: var(--ink-dim);
  }
  .tk.a .tk-who { color: color-mix(in srgb, var(--p1) 72%, #6b5030); }
  .tk.b .tk-who { color: color-mix(in srgb, var(--p2) 72%, #6b5030); }
  .tk.cur { color: var(--ink); }
  .tk-who { font-size: 11px; font-weight: 700; margin-right: 3px; }
  /* W1 #473 request-banner economy: one slim informational line. The action lives on
     Next ("Done"), so the banner never intercepts a control (pointer-events: none on the
     slab; only the dismiss button opts back in). */
  .commandbanner {
    position: absolute;
    left: 50%; bottom: calc(100% + 6px); transform: translateX(-50%);
    display: inline-flex; align-items: center; gap: 6px;
    width: max-content; max-width: calc(100vw - 32px);
    max-height: 40px; padding: 6px 12px;
    pointer-events: none;
    border-radius: var(--r-pill);
    background: rgba(20, 16, 14, 0.94);
    border: 1px solid color-mix(in srgb, var(--ember) 45%, transparent);
    color: #ffd9a0; font-weight: 600; font-size: 12px;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: center;
    z-index: 4;
  }
  .commandbanner .cb-close {
    pointer-events: auto;
    position: relative; flex: 0 0 auto; width: 28px; height: 28px; margin: 0 -6px 0 0;
    display: grid; place-items: center; border-radius: 50%;
    background: none; border: 0; color: inherit; font: inherit; font-size: 14px; cursor: pointer;
  }
  .commandbanner .cb-close::after { content: ''; position: absolute; inset: -8px; }
  .rel {
    position: relative; /* anchor for the 44px hit area below */
    min-width: 22px; height: 22px; padding: 0 10px;
    display: inline-flex; align-items: center; justify-content: center; gap: 5px;
    border-radius: var(--r-pill);
    color: var(--ember-soft);
    font-size: 14px;
    background: none; border: none; padding: 0; cursor: pointer;
  }
  /* MEASURED 2026-11-25: the release star was a 22x22 hit target -- the control that decides who
     finishes, and the smallest target in the app. The glyph stays 22px (a 44px disc would crowd
     the topbar), but the TOUCH area expands to 44x44 through an invisible pseudo-element, which
     costs no layout at all. */
  .rel::after {
    content: '';
    position: absolute;
    inset: -11px;
    border-radius: 50%;
  }
  .rel-pop {
    position: fixed; left: 50%; bottom: 110px; transform: translateX(-50%);
    display: flex; flex-direction: column; gap: 8px; align-items: stretch;
    padding: 14px 16px; border-radius: 22px;
    /* Opaque panel (same recipe as .more-sheet): var(--glass) is 4.5% white and let the card
       prompt read through the dialog (S23 audit 2026-12-22 V2). */
    background: rgb(20, 16, 14); border: 1px solid var(--ember);
    z-index: 30; width: min(300px, calc(100vw - 32px));
  }
  .rel-pop .btn { white-space: nowrap; padding-inline: 14px; }
  .rel-h { margin: 0; font-size: 12px; text-align: center; }
  .icon-btn {
    margin-left: auto;
    width: 48px;
    height: 48px;
    border-radius: 2px;
    display: grid;
    place-items: center;
    /* Integrated die-cut ink stamp on the tabletop rail — no floating black box,
       no gold bezel. 48px hit target unchanged.
       r13c: the tool glyphs get the shared ink-press wobble so they stamp like the
       card art (jury: "thin glowing grey iconography"). */
    background: transparent;
    border: 0;
    border-bottom: 1px solid color-mix(in srgb, var(--gold) 38%, transparent);
    color: var(--ink);
    transition: color 0.2s ease, transform 0.2s var(--spring);
  }
  .topbar .icon-btn svg { filter: url(#ink-press); }
  /* r13d: jurors x4 call the tool rail "floating icons with opacity shifts". Engrave the
     whole stamp: glyph INSET into the rail (dark well around a dim letterpress glyph),
     lit only on its lower lip — the same physics as the ghost tiles below it.
     r13e: the individual per-button wells still read as "four floating glass pills" —
     merge them into ONE die-cut BRASS PLATE strip (like a rulebook's control plate):
     single warm-metal background across the group, glyphs punched THROUGH it.
     r13g: THE STRIP ITSELF — one engraved brass rail behind the cluster (r53 jury:
     "SAFE WORD badge ultra-thin sans... top HUD badge" — the plate must be a OBJECT,
     not four separate hairlines). */
  /* r34c (jury x3: "floating icon pills / glossy container / stark rectangular frames"):
     NO CONTAINER. The four utility marks are stamped straight into the felt like the
     turn title — brass-debossed glyphs with small-caps captions and struck dividers. */
  .topbar .icon-cluster { gap: 0; }
  .topbar .icon-btn svg { opacity: 0.8; }
  .topbar .icon-btn .ib-lbl { opacity: 0.58; }
  /* UX-9 (audit 2026-11-10): icon-only buttons forced glyph recognition in a dark room.
     A 9px label sits under the glyph — TV / sound state / end — so recognition is
     instant. Width grows to hold the label; still round. */
  .ib-lbl {
    position: absolute;
    bottom: 2px;
    font-size: 11px;
    line-height: 1;
    color: currentColor;
    opacity: 0.65;
    /* r13c: labels under the tool stamps are etched print, not UI captions — display serif
       small-caps so the rail reads as the same press run as the card. */
    font-family: var(--font-display, Georgia, serif);
    font-variant: small-caps;
    letter-spacing: 0.04em;
  }
  .icon-btn { position: relative; width: auto; min-width: 48px; padding: 0 12px; gap: 0; display: inline-flex; flex-direction: column; justify-content: center; }
  .icon-btn:active { transform: scale(0.92); }
  .icon-btn.end { margin-left: 0; color: var(--ink-dim); }
  .icon-btn.end.armed { color: var(--ink); border-color: var(--edge-strong); }
  /* UX-2: the arm-to-confirm pill — same quiet-bar language as the retire undo */
  .end-confirm {
    display: flex; align-items: center; gap: 10px;
    padding: 8px 10px 8px 16px; border-radius: var(--r-pill);
    background: rgb(20, 16, 14); border: 1px solid var(--edge-strong);
    font-size: clamp(13px, 1.8vmin, 15px); color: var(--ink);
    white-space: nowrap;
    flex: 1 1 100%;
    justify-content: center;
  }
  .end-confirm .end-yes {
    min-width: 48px; min-height: 44px; padding: 8px 14px;
    border-radius: var(--r-pill); background: var(--ember); color: #fff; font-weight: 600;
  }
  .end-confirm .end-no {
    min-width: 44px; min-height: 44px; padding: 0 14px; border-radius: var(--r-pill); color: var(--ink-dim);
    display: inline-flex; align-items: center; justify-content: center; gap: 6px; font-size: 13px;
  }
  /* S23 play-test defect 5 (2026-11-10): same class as defect 1, in GRID form. With
     place-items:center a grid item TALLER than its row is centred and overflows BOTH ends, so a
     long card (e.g. 'Body as the plate: lay a trail...') pushed its own header — the SPICE BOMB
     badge at top=3 and the INFERNO label behind the status bar. Measured on device.
     Two-part fix, because alignment alone cannot help content that is simply too tall:
       (a) safe centring: fall back to start when the item overflows;
       (b) let the card scroll internally instead of growing the row. */
  .cardzone { flex: 1; display: grid; place-items: safe center; min-height: 0; overflow: hidden; position: relative; }
  /* While the release dialog is open it owns the interaction: the card scroll region must not intercept its buttons (release journey, 2026-12-22). */
  .cardzone.rel-open { pointer-events: none; }
  .cardzone > :global(.card) { position: relative; z-index: 1; }
  .stack-peek {
    /* Absolutely positioned: as a grid sibling it changed the card row's sizing and
       pushed the speak panel 19px into overflow (card-fit journey caught it). */
    position: absolute;
    inset: 0;
    margin: auto;
    width: min(92vw, 520px);
    height: 100%;
    max-height: 100%;
    border-radius: var(--r-lg);
    border: 1px solid var(--edge);
    background: var(--glass-strong);
    transform: translateY(calc(10px - 10px * var(--peek))) scale(calc(0.94 + 0.05 * var(--peek)));
    opacity: calc(0.3 + 0.5 * var(--peek));
    pointer-events: none;
    z-index: 0;
  }
  .cardzone > :global(*) { max-height: 100%; }
  /* S23 play-test defect 3 (2026-11-10): quiet undo for the irreversible retire action.
     A modal would interrupt the moment (the wrong fix in this context); a 6s inline bar with a
     real Undo button catches the mis-tap without demanding a decision. Kept >=48dp so the
     recovery control is not itself hard to hit in the dark. */
  .undobar {
    /* Out of flow (flicker fix 2026-12-30): in-flow shrank the card ~52px on every deal
       and expanded it 3s later, refitting type twice per card; card geometry never moves.
       Card 10/10 pass (card lane, S23 2.9.40): the pill rides the TOP of the card zone
       (8px down) over the art crown — never over the token row / turn line / icon cluster
       and never over the prompt. Two-panel desktop card (>=1024x700): the sheet owns the
       right half, so the pill rides the art panel (left half). */
    position: absolute; left: 50%; transform: translateX(-50%);
    top: 8px;
    z-index: 40;
    display: flex; align-items: center; gap: 12px;
    padding: 4px 6px 4px 16px; border-radius: var(--r-pill);
    background: rgba(20, 16, 14, 0.94); border: 1px solid var(--edge-strong);
    backdrop-filter: blur(18px);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
    font-size: clamp(13px, 1.8vmin, 15px); color: var(--ink);
    max-width: min(92vw, 460px);
  }
  /* Two-panel desktop card (CardFace >=1024x700): pill over the art panel, not the sheet. */
  @media (min-width: 1024px) and (min-height: 700px) {
    .undobar { left: calc(50% - min(21.12vw, 235.2px)); }
  }
  .undobtn {
    flex: 0 0 auto; min-height: 44px; padding: 0 18px; border-radius: var(--r-pill);
    background: var(--glass-strong); border: 1px solid var(--edge-strong);
    color: var(--ember-soft); font-weight: 700; font-size: inherit;
  }
  .undobtn:active { transform: scale(0.96); }
  /* UI audit 2026-12-10 #10: the three icon buttons each carried margin-left:auto, so on wide
     screens they split the free space three ways and scattered across the top edge like a broken
     toolbar. One right-anchored cluster owns the auto margin now; the buttons inside sit at gap. */
  .icon-cluster { display: inline-flex; align-items: center; gap: 4px; margin-left: auto; }
  /* r34 (calibrated jury x2 on r33: "standard glossy rounded icon buttons"): the r31
     per-key bordered tile is gone — the four keys sit FLUSH inside the one engraved
     brass rail (.topbar .icon-cluster plate) like glyphs punched through a rulebook
     control plate. Targets stay 44px; a struck hairline separates adjacent stamps. */
  .topbar .icon-btn { margin-left: 0; border: 0; border-radius: 0; background: none; box-shadow: none; min-width: 46px; padding: 0 8px 9px; }
  .topbar .icon-btn + .icon-btn { box-shadow: inset 1px 0 0 color-mix(in srgb, var(--gold) 16%, transparent), inset 2px 0 0 color-mix(in srgb, var(--bg) 45%, transparent); }
  .topbar .icon-cluster .icon-btn :global(svg) { width: 22px; height: 22px; filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.7)) drop-shadow(0 -1px 0 rgba(255, 226, 178, 0.14)); }
  /* #9 shipped as a pause-screen legend, since retired: the dock sheet labels each action and the
     caption in the topbar bought a wrap row at 390px and cost the card its speak budget. */
  /* #16: at the landing card the peak-end moment kept the whole scored chrome (tokens, skips).
     The warm ending is quiet: the economy steps out, pause/mute stay. */
  .topbar.landing-econ .tokens,
  .topbar.landing-econ .skips { display: none; }
  .dock.glass {
    /* Printed wooden/cardstock tabletop tray: fine grain, pressed foil rule,
       no frosted glass, no glowing pill. 48px+ controls unchanged.
       r13c: the tray is a felt RECESS — dark wall at top (light falls in), lit far edge.
       r13e: --stock-ink (#0a0609) made the tray read as a GLOSSY BLACK APP BAR against the
       #1a1216 felt — jurors x5: "stark black-outlined pills / boxy container". The tray
       background is now the FELT itself (lightened, grained), so the buttons sit IN the
       table, not in a black pill. */
    background:
      url('../textures/paper-fiber.webp'),
      repeating-linear-gradient(90deg, color-mix(in srgb, var(--gold) 3%, transparent) 0 1px, transparent 1px 6px),
      color-mix(in srgb, var(--bg) 55%, #241a20);
    background-size: 110px 110px, auto, auto;
    background-blend-mode: overlay, normal, normal;
    border: 1px solid color-mix(in srgb, var(--gold) 22%, var(--edge));
    border-radius: 6px;
    box-shadow: inset 0 3px 6px rgba(0, 0, 0, 0.5), inset 0 -1px 0 color-mix(in srgb, var(--gold) 22%, transparent), 0 -4px 18px color-mix(in srgb, var(--bg) 80%, transparent);
  }
  .dock {
    /* The card is z-index 1 inside .cardzone; without a stacking level the card
       intercepted dock controls (a11y journey: End the night click blocked). */
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: center;
    /* MEASURED 2026-11-25 at 360px: the row needed 369px inside a 334px pill, so 'Soften' was
       clipped at left:-22 and 'End the night' at right:382 — the strip visibly ran off both edges.
       Gaps and padding come down, and the buttons below are tightened to fit the 360px device
       without dropping any control. No horizontal scrolling on a primary action bar. */
    gap: clamp(5px, 1.1vmin, 10px);
    padding: clamp(7px, 1.2vmin, 12px);
    border-radius: 8px;
    flex-wrap: nowrap;
    max-width: calc(100vw - 16px);
  }
  /* B4 (UI audit 6375): the confirm pill used to expand the nowrap row and push
     controls off the LEFT edge at 1.3 scale. Armed = wrap, pill on its own line. */
  .dock:has(.end-confirm) { flex-wrap: wrap; }
  /* UX pass v2: the overflow sheet — Request, Never again, End night behind the dock's ⋯. */
  .more-sheet {
    position: absolute; bottom: calc(100% + 10px); left: 50%; transform: translateX(-50%);
    display: flex; flex-direction: column; gap: 8px; align-items: stretch;
    padding: 12px 14px; border-radius: 22px;
    /* Audit 2026-12-22 #22: opaque panel (no backdrop-filter — text bled through and WebView
       compositing made it fight the banner), and phone-wide so the rows read as one sheet. */
    background: rgb(20, 16, 14); border: 1px solid var(--edge-strong);
    z-index: 31; width: min(92vw, 360px); box-shadow: 0 12px 40px rgba(0, 0, 0, 0.45);
  }
  /* Stage-level scrim: under the dock's stacking level (z-index 2 inside .stage), over the
     card (z-index 1) and the topbar — it dims the whole screen, not the dock's rectangle. */
  .sheet-scrim { position: fixed; inset: 0; z-index: 1; background: var(--scrim); }
  .more-sheet .btn { white-space: nowrap; width: 100%; min-height: 48px; }
  /* #473: confirm-before-spend lives in the sheet; readable sentence above two real choices. */
  .token-confirm { display: flex; flex-direction: column; gap: 8px; }
  .token-confirm p { margin: 0; font-size: 13.5px; line-height: 1.45; color: var(--ink-dim); text-align: center; }
  .token-confirm-row { display: flex; gap: 8px; }
  .token-confirm-row .btn { flex: 1; }
  .more-sheet .sheet-title {
    margin: 0 0 4px; text-align: center;
    font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-dim);
  }
  /* Audit 2026-12-22 #22: full-width labeled row (icon beside the label, never on top of it).
     10/10 design call (owner-delegated; pi-main consolidation 2027-01-01, board 1798180798284):
     r6#7 — the destructive "End the night" read at the same muted gray as the benign rows. THIS is
     the rule that wins the cascade for the sheet's End row (ties .icon-btn.end on specificity and
     comes later in source order — the base .icon-btn.end tint is overridden by it), so the warm-danger
     tint lives here. WARM-DANGER, not cold error-red: the palette is ember/pink only (no rust token,
     app.css:19-31) and ember (#ff6b35) is the PRIMARY CTA color (the "End it" confirm), so the row
     gets a muted warm-ember tint — distinct from the gray Request/Never-again siblings, deliberately
     not as bright as the ember confirm, so it never reads as a primary action. Two-tap arm + ember
     confirm dialog stay untouched (trust invariant). Reversible; hue verified by the before/after
     screenshot A/B + computed-color probe (C:/tmp/ember-q1-ab). */
  .more-sheet .icon-btn.end {
    width: 100%; height: 48px; min-height: 48px; margin: 2px 0 0; padding: 0 14px;
    flex-direction: row; gap: 8px; border-radius: 999px;
    color: color-mix(in srgb, var(--ember) 42%, var(--ink-dim));
    font-size: clamp(13px, 1.7vmin, 16px);
  }
  .more-sheet .icon-btn.end .lbl { letter-spacing: 0.02em; }
  /* 2.9.45 (S23 2.9.44 audit): the More button inherited .icon-btn's underline stamp (border 0 +
     border-bottom only) and read as a half-drawn box beside the bordered Soften/Skip tiles. Give it
     the same carved ghost-tile chrome as .btn-ghost; size + 48px target unchanged. */
  .dock .icon-btn.more { font-size: 20px; line-height: 1; flex-direction: column; gap: 1px; min-width: 48px; min-height: 52px; padding: 4px 6px; background: color-mix(in srgb, var(--gold) 8%, var(--bg-2)); border: 1px solid color-mix(in srgb, var(--gold) 26%, var(--edge)); border-radius: 3px 5px 3px 4px; box-shadow: inset 0 1px 0 color-mix(in srgb, var(--gold) 26%, transparent), inset 0 -2px 0 color-mix(in srgb, var(--bg) 85%, transparent), 0 3px 0 -1px color-mix(in srgb, var(--bg) 92%, transparent), 0 4px 0 0 color-mix(in srgb, var(--gold) 16%, transparent); }
  /* r34c (jury x3: "generic modern rounded buttons") — dock Soften/Skip are raised CARD
     TILES: matte gold-dusted stock, fibre grain, lit top lip, dark foot and the same
     3px stacked thickness as the card and the CTA. No wood-streak gradient, no pills. */
  .dock > .btn-ghost { background-color: color-mix(in srgb, var(--gold) 8%, var(--bg-2)); background-image: url('../textures/paper-fiber.webp'); background-size: 110px 110px; background-blend-mode: soft-light;
    border: 1px solid color-mix(in srgb, var(--gold) 26%, var(--edge)); border-radius: 3px 5px 3px 4px;
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--gold) 26%, transparent), inset 0 -2px 0 color-mix(in srgb, var(--bg) 85%, transparent), 0 3px 0 -1px color-mix(in srgb, var(--bg) 92%, transparent), 0 4px 0 0 color-mix(in srgb, var(--gold) 16%, transparent); }
  .dock .more-lbl { font-size: 11px; line-height: 1.1; letter-spacing: 0.01em; }
  .dock .icon-btn.more.open { color: var(--ink); border-color: var(--edge-strong); position: relative; z-index: 32; }
  /* r6#7 leftover (2.9.45): while the More sheet is open the scrim dims the card and topbar, but the
     dock (z2 over the scrim) kept its full-color action tiles — they look live although the modal
     trap has inerted them. De-press Soften/Skip/Next while the sheet is open; More stays lit (the
     sheet's anchor is itself inert while open, so nothing here is clickable either way). */
  .dock.more-open > .btn-ghost, .dock.more-open > .btn-primary { opacity: 0.38; filter: saturate(0.5); }
  /* S23 play-test defect 3, layout half (2026-11-10): 'Never again' sat 153px from 'Skip' at
     identical size, so thumb drift between two adjacent buttons could silently retire a card.
     The undo bar makes that recoverable; this makes it LESS LIKELY in the first place.
     Destructive actions get: extra separation (a real gap, not just the dock rhythm), a divider
     rule so the boundary is visible rather than inferred, and a muted resting weight so it does
     not read as a peer of Skip. Measured target: >= 1 finger-width of clear space to its left. */
  /* Audit 2026-12-22 #22: Never again lives in the More sheet now. The old dock-only dim
     weight + divider leaked into the sheet through `.dock .retire` and made it look
     disabled for no reason; the sheet renders it as an ordinary quiet row. */
  .more-sheet .retire { opacity: 0.9; }
  .dock .btn { white-space: nowrap; font-size: clamp(12.5px, 1.7vmin, 16px); padding: 11px 14px; min-height: 48px; border-radius: 3px 5px 3px 4px;
    /* r13e: dock labels are stamped ink, not white UI text — deboss + slight dim. */
    color: color-mix(in srgb, var(--ink) 92%, #d8c4a4);
    text-shadow: 0 1.5px 1px rgba(0, 0, 0, 0.7), 0 -1px 0 rgba(255, 232, 188, 0.12); }
  /* Next is THE action: filled ember, taller, takes the dock's spare width
     (the old row left a dead gap before the overflow button). */
  .dock > .btn-primary { flex: 1 1 auto; min-height: 56px; font-size: clamp(15px, 2vmin, 18px); font-weight: 700;
    /* r34b (jury x2: "flat glossy gradient box"): the dock CTA is a STAMPED GAME TILE —
       deeper oxide, long-grain wood/fibre, uneven die-cut corners and a printed double
       rule inside the rim. Not a gradient box. */
    font-variant: small-caps; letter-spacing: .07em; color: var(--cta-ink);
    background-color: color-mix(in srgb, var(--cta-bg) 84%, var(--bg));
    background-image: url('../textures/paper-fiber.webp');
    background-size: 96px 96px;
    background-blend-mode: soft-light;
    border: 1px solid var(--cta-border); border-radius: 3px 5px 3px 4px;
    /* Card-tile thickness: the same 3px stacked lip the card carries, so the CTA is a
       painted tile resting on the tray, not a flat box. */
    box-shadow: var(--cta-shadow), inset 0 0 0 2px color-mix(in srgb, var(--cta-border) 85%, transparent), inset 0 0 0 3px color-mix(in srgb, var(--gold) 22%, transparent), 0 3px 0 -1px color-mix(in srgb, var(--bg) 92%, transparent), 0 4px 0 0 color-mix(in srgb, var(--gold) 18%, transparent);
    /* r13e: the CTA label is INK-STAMPED onto the pressed tile (darker wall above the
       glyph edge, warm lip below) — not floating white type. */
    text-shadow: 0 1px 0 rgba(0, 0, 0, 0.5), 0 -1px 0 rgba(255, 220, 176, 0.18); }
  /* small screens: ghost buttons drop their labels (icons carry the meaning) so the dock never overflows the viewport */
  @media (max-width: 560px) {
    /* Six controls on a 360px screen. Measured before: 369px of content in a 334px pill, with
       'Soften' at left:-22 and 'End' at right:382. Labels already drop here; the remaining cost was
       the 10px gaps, 12px ghost padding and the retire separator's 14px margin. */
    .dock { gap: 5px; padding: 6px; }
    /* round-4 #4 attempt: micro-labels stacked under dock icons instead of hidden.
       Two prior labeled-dock builds were withdrawn on card-fit (speak budget); this
       gate decides — if card-fit/tap-targets go red, the hidden-label status quo
       stands with a third measurement behind it. */
    /* Only DIRECT dock children (and the landing's doors): the old descendant selectors also
       restyled the sheet's buttons into stacked micro-label columns (audit 2026-12-22 #22). */
    .dock > .btn-ghost, .landing-dock .btn-ghost { display: inline-flex; flex-direction: column; align-items: center; gap: 2px; padding: 7px 8px; min-width: 44px; }
    .dock > .btn-ghost .lbl { font-size: 11px; line-height: 1.1; letter-spacing: 0.01em; }
    .dock > .btn-primary, .landing-dock .btn-primary { padding: 10px 14px; }
  }
  /* Smallest supported phone (320x568): the topbar's informational labels and the dock's Next
     glyph yield space, never touch area. The release star becomes a real 44px target here instead
     of relying on its pseudo-element hit area. */
  @media (max-width: 360px) {
    .topbar { gap: 4px; }
    .topbar .modetag { display: none; }
    .topbar .tokens { gap: 3px; }
    .topbar .tk { min-width: 20px; height: 20px; padding: 0 4px; }
    /* r6#10 (2027-01-01): at 360 the release star used to shed its label and sit as a
       bare glyph between Requests and Skips. The label is the word "release" at every
       width now, so the star names itself; the button keeps its 44px height and grows
       sideways past the 44px touch floor to fit the word (360 @1.3: ~9px clear of Skips).
       Who holds it stays in the aria-label/title and the popover header. */
    .topbar .rel { min-width: 44px; height: 44px; }
    .topbar .rel::after { display: none; }
    .dock { gap: 3px; padding: 4px; }
    .dock .btn-primary { padding: 9px 10px; font-size: 12px; }
    .dock .btn-primary :global(svg) { display: none; }
  }
  /* Landscape phones (<=480px tall): the first-night economy hint owns a full flex row, and
     at font_scale 1.3 the wrapped topbar starved the card zone to 112px (prompt row 28px;
     S24 device capture 2026-12-22). The hint stays in portrait; landscape trades it for card
     height, and the stage padding/gap tighten to match. (Portrait short phones keep the hint:
     consent-release pins its Got it control at 320x568, so the card fix lives in Card.svelte.) */
  @media (max-height: 480px) {
    .econ-hint { display: none; }
    .stage { gap: 6px; padding: 8px 12px; }
  }
  .retire { color: var(--ink-dim); }

  /* ---- pass-the-phone handoff screen ---- */
  .pcwrap.handoff {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1;
    padding: clamp(16px, 3vmin, 40px);
  }
  .handoff-card {
    width: min(92vw, 520px);
    display: flex; flex-direction: column; align-items: center; gap: clamp(14px, 2.4vmin, 24px);
    text-align: center;
    padding: clamp(24px, 4vmin, 48px);
    border-radius: var(--r-lg);
  }
  .crown-sm { color: var(--ember); }
  .handoff-row { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; }
  .handoff-card h2 { font-size: clamp(26px, 4.6vmin, 44px); }
  .handoff-card p { font-size: clamp(14px, 2vmin, 18px); line-height: 1.4; max-width: 40ch; }
</style>
