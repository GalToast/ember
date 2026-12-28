<script lang="ts">
  // #480: register the Capacitor App plugin so window.Capacitor.Plugins.App exists for the
  // backButton guard further down. Without this import Plugins.App is undefined and the guard
  // silently no-ops (Android default BACK = exit app). Side-effect import is intentional.
  import '@capacitor/app';
  import Mesh from './components/Mesh.svelte';
  import Setup from './components/Setup.svelte';
  import Splash from './components/Splash.svelte';
  import CardView from './components/Card.svelte';
  import { loadSeeds, saveSeeds, clearSeeds, seedCardById, type Seed } from './lib/seeds';
  import Icon from './components/Icon.svelte';
  import type { Component } from 'svelte';

  // Bundle A-slice (round-4 #14): secondary screens load on first visit instead of
  // riding the first-paint chunk. Eager path stays: Mesh/Setup/Splash/Card/Icon.
  // The $effect below starts the load the moment the reducer lands on a lazy
  // screen; branches render a quiet Loading line until the chunk resolves.
  type LazyKey = 'browse' | 'custom' | 'private' | 'celebrate' | 'seed' | 'games' | 'shoot' | 'closer' | 'wheel' | 'privacy' | 'record';
  const LAZY_LOADERS: Record<LazyKey, () => Promise<{ default: Component<any> }>> = {
    browse: () => import('./components/Browse.svelte'),
    custom: () => import('./components/CustomDeck.svelte'),
    private: () => import('./components/PrivateCard.svelte'),
    celebrate: () => import('./components/Celebration.svelte'),
    seed: () => import('./components/SeedSetup.svelte'),
    games: () => import('./components/GamesHub.svelte'),
    shoot: () => import('./components/Shoot.svelte'),
    closer: () => import('./components/Closer.svelte'),
    wheel: () => import('./components/Wheel.svelte'),
    privacy: () => import('./components/Privacy.svelte'),
    record: () => import('./components/Kept.svelte'),
  };
  let lazyComp = $state<Partial<Record<LazyKey, Component<any>>>>({});
  let lazyLoading = $state<Partial<Record<LazyKey, boolean>>>({});
  async function loadLazy(key: LazyKey) {
    if (lazyComp[key] || lazyLoading[key]) return;
    lazyLoading[key] = true;
    try { lazyComp[key] = (await LAZY_LOADERS[key]()).default; } catch { /* chunk retry next visit */ } finally { lazyLoading[key] = false; }
  }
  import { drawWarmLanding, probeKeepPlaying, load, save, loadNight, saveNight, clearNight, unlockAudio, seedSeen, loadCustom, hasAdultDeck, loadDecks, loadDecksForMode, loadAllDecks, DEFAULT_HEAT_CEILING, type Mode, MODES, ALL_DECKS, decksForMode, defaultDecksForMode } from './lib/game.svelte';
  import { createInitialState, type Screen, type Turn, type Tokens, type ReleaseState, type State, type Event, type ShootMode, type ShootStage, type WheelStage } from './lib/machine';
  import type { GameId, CloserStage, CloserRound } from './lib/closer';
import { GAMES } from './lib/closer';
  import { roomFromUrl } from './lib/net/deeplink';
  import { WHEEL_SEGMENTS, WHEEL_PROMISE, eligibleSegments } from './lib/wheel';
  import type { WheelSegment, WheelSegmentId } from './lib/wheel';
  import { reducer } from './lib/reducer';
import { swell, isMuted, setMuted, loadMuted, haptic } from './lib/audio.svelte';
import { haptics } from './lib/haptics';
  import { parse as parseCounters, serialize as serializeCounters, recordNightStart, recordCardSeen, recordSessionStart, summarize as summarizeCounters } from './lib/instrument/session-counters';
import { parse as parseBook, append as appendBook, serialize as serializeBook } from './lib/record/book';
  import type { Card, DeckId, HeatLevel } from './lib/schema';
  import { refreshWaitingRooms } from './lib/net/session';

  const persisted = $state(load());
  loadMuted(); // sound preference before any sound fires

  // ---- Phase 3 bridge: dispatch() routes transitions through the pure reducer ----
  // The UI keeps reading the same $state variables; dispatch() builds a State
  // snapshot, runs the reducer, and writes the result back. One transition at a
  // time gets wired this way; each is independently revertable.
  function dispatch(event: Event) {
    // Build the Screen discriminated union from the live screen string + payloads
    let screenState: Screen;
    if (screen === 'play' && card) {
      screenState = { type: 'play', card, soft, landing, keepPlaying };
    } else if (screen === 'shoot' && shootState) {
      screenState = { type: 'shoot', ...shootState };
    } else if (screen === 'closer' && closerState) {
      screenState = { type: 'closer', ...closerState, needsReveal: closerNeedsReveal };
    } else if (screen === 'wheel' && wheelState) {
      screenState = { type: 'wheel', ...wheelState };
    } else if (screen === 'private' && privateCard) {
      // The private screen carries the private card (reducer-owned since task #343).
      screenState = { type: 'private', card: privateCard, turn: night.turn };
    } else if (screen === 'handoff') {
      // The handoff screen carries the turn it flipped to and the flow flag.
      screenState = { type: 'handoff', turn: night.turn, ptp: true };
    } else {
      screenState = { type: screen } as Screen;
    }
    const state: State = { screen: screenState, night, persisted, stageMode, ptp };
    const next = reducer(state, event);
    // Write back: screen string + play payloads
    screen = next.screen.type as typeof screen;
    if (next.screen.type === 'play') {
      // A command is consumed by the very next deal. `commanding = null` used to live
      // in advance(); with advance() gone, the banner stayed mounted forever after the
      // first command and the dock never came back (tokens.journey: "dock restored
      // after command"). Cleared only when the card actually changed, so a SOFTEN
      // cannot be used to escape a command card.
      if (next.screen.card.id !== card?.id) commanding = null;
      card = next.screen.card;
      soft = next.screen.soft;
      landing = next.screen.landing;
      keepPlaying = next.screen.keepPlaying ?? false;
    }
    // Write back: the games screens carry their own payload, the same way the play
    // screen's card/soft/landing are written back - the UI renders the reducer's truth,
    // never a local guess.
    if (next.screen.type === 'shoot') {
      shootState = {
        mode: next.screen.mode,
        stage: next.screen.stage,
        shotCount: next.screen.shotCount,
        returnTo: next.screen.returnTo,
      };
    }
    if (next.screen.type === 'closer') {
      closerState = {
        game: next.screen.game,
        stage: next.screen.stage,
        round: next.screen.round,
        returnTo: next.screen.returnTo,
      };
      closerNeedsReveal = next.screen.needsReveal;
    }
    if (next.screen.type === 'wheel') {
      wheelState = {
        stage: next.screen.stage,
        targetId: next.screen.targetId,
        landedId: next.screen.landedId,
        returnTo: next.screen.returnTo,
      };
    }
    // Write back: celebrate screen tokens (the celebration reads night.tokens)
    if (next.screen.type === 'celebrate') {
      night.tokens = { ...next.screen.tokens };
    }
    // Write back: night fields the reducer may have advanced
    if (next.night !== state.night) {
      night.count = next.night.count;
      night.skips = next.night.skips;
      night.seen = next.night.seen;
      night.drawIndex = next.night.drawIndex;
      night.cardId = next.night.cardId;
      night.turn = next.night.turn;
      night.landing = next.night.landing;
      night.lastType = next.night.lastType;
      night.typeRun = next.night.typeRun;
      night.lastBombIndex = next.night.lastBombIndex;
      night.heatCeiling = next.night.heatCeiling;
      night.adultConsent = next.night.adultConsent;
      night.timeRemaining = next.night.timeRemaining;
      night.softenNext = next.night.softenNext;
      // COMMAND spends a request token in the reducer; mirror it here so the dock
      // tally and persisted night cannot disagree with the card just dealt.
      if (next.night.tokens) night.tokens = { ...next.night.tokens };
      // RESUME restores the saved token/turn/release triple through the reducer.
      night.release = next.night.release;
      // The wheel's "Switch Decks" and "Double Down" change the night's vibe. The
      // REDUCER decides it and the App mirrors it - the App never writes the night
      // itself for a game move. The chosen heat ceiling and adult opt-in travel with
      // the night; setup is the only place either is changed.
      if (next.night.mode !== night.mode) mode = next.night.mode;
      // GATE_STAY_UNDER lowers the ceiling in the reducer; mirror it to the local
      // or persistNight would restore the old ceiling on the next write.
      if (next.night.heatCeiling && next.night.heatCeiling !== heatCeiling) heatCeiling = next.night.heatCeiling;
      if (next.night.decks?.length && next.night.decks.join() !== decks.join()) {
        decks = [...next.night.decks];
      }
      if (next.night.loveCounts) night.loveCounts = next.night.loveCounts;
      // Seeds carry `at`/`cardId` once dealt; without this write-back the persisted
      // night kept the pre-deal array and a resumed night could not rebuild the card.
      if (next.night.seeds) night.seeds = next.night.seeds;
      // Safeword gate mirrors (P0): the reducer owns the held card + the word.
      // App local `safeword` is set BEFORE dispatch in confirmGate so the
      // persistNight() at the end of dispatch cannot overwrite the new word.
      night.safeword = next.night.safeword;
      night.gatedCard = next.night.gatedCard ?? null;
      // Recap slice 2: the reducer owns the keeper pick; mirror it or persistNight
      // would write the night back without it (and the recap UI would never flip).
      night.keeper = next.night.keeper ?? null;
      // The reducer owns the night's numbers now; these component mirrors must
      // follow it or the dock tally and the finale drift from the real night.
      // (Phase 6 deleted advance(), which was the only thing that wrote them.)
      count = next.night.count;
      skips = next.night.skips;
    }
    // Write back: the private screen carries the private card (reducer-owned
    // since task #343). Outside the private screen the mirror clears, so a
    // handoff or a play screen never renders a stale private card.
    if (next.screen.type === 'private') {
      privateCard = next.screen.card;
      // The reducer's private deal counted the card (count += 1); record the
      // session counter for it, the same way the play-screen card does.
      countNow((s) => recordCardSeen(count, s));
    } else {
      privateCard = null;
    }
    // Write back: persisted. The reducer appends to `nights` in endNight() and
    // saves it, but the component kept its pre-night array — so the finale said
    // "night #0 of yours" the run after a night had been saved, and every
    // streak/insight read a stale list.
    if (next.persisted !== state.persisted) {
      persisted.names = next.persisted.names;
      persisted.nights = next.persisted.nights;
      persisted.retired = next.persisted.retired;
      persisted.custom = next.persisted.custom;
    }
    // Persist the live night on every transition that changed it, so a reload
    // mid-night still offers "Resume your night" (CRITIQUES #1). Guarded against
    // the celebrate transition: the reducer CLEARS the night there, and re-saving
    // it would resurrect a ghost night the couple already finished.
    if (next.night !== state.night && next.screen.type !== 'celebrate') persistNight();
    // ptp is the reducer's flow flag (task #343); mirror it.
    ptp = next.ptp;
    stageMode = next.stageMode;
  }
  let names = $state(persisted.names);
  // Names are captured once and must outlive a reload the way the night does.
  // They used to reach storage only as a side effect of ending a night, so a
  // couple who reloaded mid-night came back anonymous — the finale said
  // "What a night." and the seed reveal said "One of you".
  $effect(() => {
    if (names.a || names.b) save({ ...persisted, names });
  });
  let mode = $state<Mode>('mixup');
  // FIRST LOAD preselects the Mixup vibe's NON-ADULT decks only (spark/closer/slowburn).
  // Audit 2026-12-14 Tier-1 #4: the old default (`ALL_DECKS` minus inferno/extreme/mindfuck)
  // included afterdark + curious — 18+ decks preselected on first load, so consent was
  // one checkbox on top of default adult content. Adult decks now come in only via an
  // explicit vibe tap (setMode → decksForMode) or a chip toggle, both of which surface
  // the consent gate (hasAdultDeck → start disabled until the box is checked).
  let decks = $state<DeckId[]>(defaultDecksForMode('mixup'));
  let safeword = $state('');
  // Safeword gate (P0): a held card awaiting the word lives in night.gatedCard
  // (the reducer owns the hold since task #343); gateCardNow drives the prompt.
  let gateWord = $state('');
  let gateEndArmed = $state(false);
  let heatCeiling = $state<HeatLevel>(DEFAULT_HEAT_CEILING);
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
    const bootRoom = roomFromUrl(typeof location !== 'undefined' ? location.search : '');
    let screen = $state<'setup' | 'splash' | 'play' | 'celebrate' | 'browse' | 'handoff' | 'private' | 'custom' | 'seed' | 'games' | 'shoot' | 'closer' | 'wheel' | 'privacy' | 'record'>(bootRoom ? 'games' : loadNight() ? 'setup' : persisted.nights.length === 0 ? 'splash' : 'setup');
  $effect(() => { const k = screen as LazyKey; if (k in LAZY_LOADERS) void loadLazy(k); });
  // ---- games layer (2026-11-20) ----
  /** where the hub was opened from, so 'back' returns to the screen the couple left */
  let gamesFrom = $state<'setup' | 'play'>('setup');
  /** the shoot round's payload; the reducer owns it, this mirrors it for rendering */
  let shootState = $state<{ mode: ShootMode; stage: ShootStage; shotCount: number; returnTo: Screen } | null>(null);
  /** the closeness round's payload; the reducer owns it, this mirrors it for rendering */
  let closerState = $state<{ game: GameId; stage: CloserStage; round: CloserRound; returnTo: Screen } | null>(null);
  /** whether the current round ends on a reveal before its warm close */
  let closerNeedsReveal = $state(false);
  /** the wheel's payload; the reducer owns the target and the landing, this mirrors it */
  let wheelState = $state<{ stage: WheelStage; targetId: WheelSegmentId; landedId: WheelSegmentId | null; returnTo: Screen } | null>(null);
  /** the wildcard / your-call picker: null until the couple must choose a kind of card */
  let wheelPick = $state<'wildcard' | 'your-call' | null>(null);
  /** a night is in progress - the shoot round deals a card, so it needs one */
  const nightLive = () => count > 0 || (night.drawIndex ?? 0) > 0;
  const canBeginNight = () => names.a.trim().length > 0 && names.b.trim().length > 0
    && decks.length > 0
    && (!hasAdultDeck(decks) || adultConsent);
  /**
   * Where a games round returns when it ends: the night if one is live (so "Back to
   * the night" actually goes to the night), otherwise the setup screen. The round's
   * exit button must land where the couple expects — the hub is a corridor, not a
   * destination.
   */
  const gamesReturnTo = (): Screen =>
    gamesFrom === 'play' && card ? { type: 'play', card, soft, landing } : { type: 'setup' };
  /** Seeds planted but not yet carried into a night (lib/seeds.ts). */
  let pendingSeeds = $state<Seed[]>(loadSeeds());
  /** pass-the-phone: when true, every draw deals the holder a PRIVATE card (PrivateCard flow) */
  let ptp = $state(false);
  /** the private card currently held (already drawn + marked seen) */
  let privateCard = $state<Card | null>(null);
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
    const lv = Math.min(10, Math.max(0, Number(card?.level ?? 0)));
    const band = lv >= 9 ? 'reserve' : lv >= 7 ? 'crimson' : lv >= 4 ? 'ember' : 'amber';
    el.dataset.heat = String(lv);
    el.dataset.band = band;
    el.classList.toggle('off', !card);
    el.style.setProperty('--heat', String(lv / 10));
    el.style.setProperty('--period', `${(3.2 - 2.2 * (lv / 10)).toFixed(2)}s`);
  });
  let cardAnnounce = $state('');
  $effect(() => {
    const c = card;
    if (!c) { cardAnnounce = ''; return; }
    const kind = c.type === 'ice' ? 'warm-up' : c.type;
    cardAnnounce = `New ${kind} card. Heat ${c.level} of 10.`;
  });
  let soft = $state(false);
  // UX-10(C) (audit 2026-11-10): stage mode — what the 'fullscreen for the TV' button
  // always promised. Fullscreen + a .stage-mode class on the app root; CSS fades the
  // chrome to whispers and lets the card become the screen. Tap any control to restore it
  // (hover on desktop, tap on touch); the card itself never fades.
  let stageMode = $state(false);
  let chromePeek = $state(false);
  let stageHint = $state(false);
  let hintTimer: ReturnType<typeof setTimeout> | null = null;
  // Round-4 #17: tap toggles the peek (tap on -> controls stay; tap again -> fade).
  // The old behavior peeked for a fixed 2.5s then expired mid-read, and a second
  // tap just re-peeked — guarded by tests/stage-peek.journey.mjs.
  function peekChrome() {
    if (!stageMode) return;
    chromePeek = !chromePeek;
  }
  let skips = $state(6);
  let count = $state(0);
  let landing = $state(false);
  /* #4: whether the landing's "Keep playing" escape is true — the reducer probes the same draw
     path advanceNight uses, so the button never promises a card that does not exist. */
  let keepPlaying = $state(false);
  let commanding = $state<'a' | 'b' | null>(null); // who made the current card's request
  let releaseUsed = $state<{ holder: 'a' | 'b'; state: 'held' | 'spent' | 'gifted' } | null>(null); // celebration line
  let relOpen = $state(false); // release popover
  let relStar = $state<HTMLButtonElement | null>(null);
  // W4 (top50-v2 #7): first-deal economy coach - one dim line under the topbar on the
  // first night ever; the dismissal flag persists in localStorage (ember.coach.economy.v1).
  let coachShown = $state(false);
  try { coachShown = localStorage.getItem('ember.coach.economy.v1') === '1'; } catch { /* private mode */ }
  function dismissCoach() {
    coachShown = true;
    try { localStorage.setItem('ember.coach.economy.v1', '1'); } catch { /* private mode */ }
  }

  /**
   * The release popover is a DECISION panel (gift it / keep it), but it was a bare div: no role, no
   * label for a screen reader, no focus move on open, no Escape, and focus was left wherever it had
   * been — so a keyboard or screen-reader user opened a panel and stayed outside it. This makes it
   * behave like the dialog it is: focus the first action on open, keep Tab inside, Escape closes and
   * returns focus to the star that opened it (2026-11-25).
   */
  function dialogFocus(node: HTMLElement) {
    const sel = 'button, [href], input, [tabindex]:not([tabindex="-1"])';
    const first = node.querySelector<HTMLElement>(sel);
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); relOpen = false; relStar?.focus(); return; }
      if (e.key !== 'Tab') return;
      const items = [...node.querySelectorAll<HTMLElement>(sel)].filter((el) => !el.hasAttribute('disabled'));
      if (!items.length) return;
      const i = items.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && (i <= 0)) { e.preventDefault(); items[items.length - 1].focus(); }
      else if (!e.shiftKey && (i === items.length - 1)) { e.preventDefault(); items[0].focus(); }
    };
    node.addEventListener('keydown', onKey);
    return { destroy() { node.removeEventListener('keydown', onKey); } };
  }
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
  let wakeLock: { release: () => Promise<void> } | null = null;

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
  const recapKept = $derived(keptRow(night.seen, (id) => { const c = lookupCard(id); return c ? (c.text.length > 34 ? c.text.slice(0, 34) + '…' : c.text) : null; }));
  // Declared after `night` (the gate block above must not reference it first).
  const gateCardNow = $derived(night.gatedCard ?? null);
  const cardPlayer = $derived(commanding ?? (night.turn === 'a' ? 'b' : 'a')); 

  function persistNight() {
    night.decks = [...decks];
    night.mode = mode;
    night.heatCeiling = heatCeiling;
    night.adultConsent = adultConsent;
    // in pass-the-phone the dealt card lives in privateCard (public `card` stays null);
    // while a handoff is pending BOTH are null — keep the last persisted cardId so the
    // night never looks dead mid-handoff (resume lands on the handoff screen)
    // While gated, `card` mirrors the HELD card — persisting its id would resume
    // straight onto it. Keep the last dealt cardId until SET_SAFEWORD releases.
    const nextCardId = night.gatedCard ? night.cardId : (card?.id ?? privateCard?.id ?? null);
    if (nextCardId !== null || !ptp) night.cardId = nextCardId;
    night.ptp = ptp;
    night.count = count;
    night.skips = skips;
    night.safeword = safeword;
    night.landing = landing;
    night.tokens = night.tokens ?? { a: 3, b: 3 };
    night.turn = night.turn ?? 'a';
    saveNight(night);
  }
  function keep(kind: 'night' | 'game' | 'life', title: string, counts: { [k: string]: number }) {
    try {
      const raw = localStorage.getItem('ember.book');
      const book = parseBook(raw);
      const entry = { at: Date.now(), kind, title, counts };
      const next = appendBook(book, entry);
      localStorage.setItem('ember.book', serializeBook(next));
    } catch {
      // never throw - book failure cannot break a night
    }
  }

  async function lockScreen() {
    try { wakeLock = (await navigator.wakeLock.request('screen')) as typeof wakeLock; } catch { /* best effort */ }
  }
  async function unlockScreen() {
    try { await wakeLock?.release(); } catch { /* fine */ }
    wakeLock = null;
  }
  async function goFullscreen() {
    // UX-10(C): the toggle is driven by OUR state, not document.fullscreenElement — the
    // fullscreen API can fail or lose its element (headless runners, iOS Safari) and a
    // fullscreenElement-keyed toggle then desyncs: second tap re-requests fullscreen and
    // stage mode becomes a roach motel. stageMode leads; the API is best-effort garnish.
    try {
      if (!stageMode) {
        if (!document.fullscreenElement) await document.documentElement.requestFullscreen().catch(() => {});
        dispatch({ type: 'SET_STAGE_MODE', value: true });
        stageHint = true;
        if (hintTimer) clearTimeout(hintTimer);
        hintTimer = setTimeout(() => (stageHint = false), 6000);
      } else {
        if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
        dispatch({ type: 'SET_STAGE_MODE', value: false });
        chromePeek = false; // never leak a peek across stage exit (measured: stale peek=true after exit)
      }
    } catch { /* best effort */ }
  }

  function next() { haptic(10); dispatch({ type: 'NEXT' }); }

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
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', recheckRooms);
    recheckRooms();
    // #480: Android BACK must pause a live night instead of exiting the app.
    // Uses the runtime Capacitor bridge (no new dep); no-ops on web.
    type CapApp = { addListener?: (e: string, cb: () => void) => void; removeAllListeners?: (e: string) => void; exitApp?: () => void };
    const capApp = (window as unknown as { Capacitor?: { Plugins?: { App?: CapApp } } }).Capacitor?.Plugins?.App;
    const onBack = () => {
      if (screen === 'play' && nightLive()) paused = true;
      else capApp?.exitApp?.();
    };
    capApp?.addListener?.('backButton', onBack);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', recheckRooms);
      capApp?.removeAllListeners?.('backButton');
    };
  });

  $effect(() => {
    if (dockMoreOpen) {
      const sheet = document.querySelector('[data-testid="dock-sheet"]');
      if (sheet) {
        const sel = 'button, [href], input, [tabindex]:not([tabindex="-1"])';
        const first = sheet.querySelector<HTMLElement>(sel);
        first?.focus();
      }
    }
  });

  function skip() {
    if (skips <= 0) return;
    haptic(14);
    dispatch({ type: 'SKIP' });
  }

  function spendToken() {
    // spend the CURRENT player's token: their next card is a request they issue —
    // the draw engine serves it, and the card plays with request framing while skip/soften stay available.
    const who = night.turn;
    if ((night.tokens?.[who] ?? 0) <= 0) return;
    dispatch({ type: 'COMMAND' });
    commanding = who; // AFTER dispatch — advance clears it; this card is now the command
    persistNight();
  }

  // ---- release token: one per night, spend or gift (transfer is implicit in gifting) ----
  function spendRelease() {
    if (!night.release || night.release.state !== 'held') return;
    // RELEASE_SPEND is reducer truth now; App mirrors the result for the celebration read.
    // dispatch() is VOID: it mirrors the reducer's night itself, so read night.release afterwards.
    dispatch({ type: 'RELEASE_SPEND' });
    persistNight();
    releaseUsed = night.release;
  }
  function giftRelease() {
    if (!night.release || night.release.state !== 'held') return;
    // gifted = the OTHER player now holds it; the reducer decides who
    dispatch({ type: 'RELEASE_GIFT' });
    persistNight();
  }

  function retire() {
    if (!card) return;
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
    } catch { /* counters are a nicety; a night still plays */ }
  }

  async function onStartNight() {
    // Deck preload (bundle slice B): draw() is sync over LOADED decks only.
    await loadDecksForMode(mode);
    await loadDecks(decks);
    if (localStorage.getItem('ember.focusCustom') === '1') await loadAllDecks();
    countNow((s) => recordSessionStart(Date.now(), recordNightStart(Date.now(), s)));
    clearNight();
    begin();
  }

  function begin(silent = false) {
    unlockAudio();
    lockScreen();
    // fresh night: reset in-memory engine state (seen cards, love balance, tokens)
    night.seen = [];
    night.loveCounts = {};
    night.drawIndex = 0;
    night.lastBombIndex = -99;
    night.mode = mode;
    night.decks = [...decks];
    night.heatCeiling = heatCeiling;
    night.adultConsent = adultConsent;
    // The reducer gate reads night.safeword — the Setup field writes the App
    // local, so begin() must copy it in before START_NIGHT draws.
    night.safeword = safeword;
    night.timeRemaining = undefined;
    night.softenNext = false;
    night.tokens = { a: 3, b: 3 };
    night.turn = 'a';
    // release starts with player b: the first advance flips turn to 'b' after dealing to
    // the a-player... actually the deal lands on whoever's turn it WAS; release should start
    // with the player who holds the FIRST card = 'a' (turn before the flip). After advance()
    // turn becomes 'b' (next dealer) while release.holder stays 'a' — matching the card in play.
    night.release = { holder: 'b', state: 'held' }; // starts with the NEXT dealer; gift/keep shows on their turn
    ptp = false;
    privateCard = null;
    // Carry the planted seeds into the night. They are the only part of the night
    // written by the couple rather than dealt to them, so they survive begin()
    // and are cleared from pre-night storage the moment the night owns them.
    night.gatedCard = null;
    gateWord = '';
    gateEndArmed = false;
    night.seeds = pendingSeeds.map((s) => ({ ...s }));
    clearSeeds();
    pendingSeeds = [];
    seedSeen([]);
    // test/journey hook: ember.focusCustom=1 seeds seen[] with every base card so only
    // custom cards draw (deterministic custom-deck verification; harmless in normal play)
    try {
      if (localStorage.getItem('ember.focusCustom') === '1') {
        const baseIds = ALL_DECKS.flatMap((d) => DECKS_MAP[d]?.cards.map((c: { id: string }) => c.id) ?? []);
        night.seen = baseIds;
        seedSeen(baseIds);
      }
    } catch { /* no-op */ }
    if (!silent) dispatch({ type: 'START_NIGHT' }); // silent = the caller deals the first card themselves (pass-the-phone)
  }

  // ---- pass-the-phone flow ----
  // task #343: the flow's night mutations moved onto the reducer. startPtp is
  // PTP_START (enters the flow, deals the first private card); the deal's
  // bookkeeping (count, drawIndex, seen, cardId, love) is atomic in the
  // reducer's dealPrivateCard, so nextPrivate/finishPrivate are gone. PTP_DONE
  // flips the turn once and passes the phone; PTP_HANDOFF_DONE deals the next
  // private card (or returns to setup when the flow is not active); PTP_END
  // leaves the flow and ends the night. A level>=7 private card is held in
  // night.gatedCard (never in gatePrivate) and SET_SAFEWORD/GATE_STAY_UNDER
  // release it in the reducer.
  function startPtp() {
    dispatch({ type: 'PTP_START' });
  }

  function confirmGate() {
    const word = gateWord.trim();
    if (!word) return;
    gateEndArmed = false;
    // Set the App-local word BEFORE dispatch/persist: persistNight copies it
    // into night.safeword, and dispatch's own persist must not revert it.
    safeword = word;
    // The reducer holds the level>=7 card in night.gatedCard and SET_SAFEWORD
    // releases it as the private card (pass-the-phone) or play card.
    dispatch({ type: 'SET_SAFEWORD', word });
    gateWord = '';
  }

  function stayUnderGate() {
    gateEndArmed = false;
    // The reducer's GATE_STAY_UNDER lowers the ceiling, clears the hold, and
    // deals the next card from the shallower pool (a private card in the
    // pass-the-phone flow).
    dispatch({ type: 'GATE_STAY_UNDER' });
  }

  function gateEnd() {
    if (!gateEndArmed) { gateEndArmed = true; return; }
    gateEndArmed = false;
    if (night.gatedCard && !ptp) {
      // Public-path gate: the night is live, so "End the night" ends it.
      end();
      return;
    }
    if (night.gatedCard) {
      // Private-path gate: abandon back to setup (the flow never dealt
      // anything past the hold; nothing was persisted past it).
      gateWord = '';
      ptp = false;
      privateCard = null;
      clearNight();
      screen = 'setup';
      return;
    }
    end();
  }

  function privateDone() {
    dispatch({ type: 'PTP_DONE' });
  }

  function handoffDone() {
    dispatch({ type: 'PTP_HANDOFF_DONE' });
  }

  async function endPtp() {
    // leaving pass-the-phone: PTP_END leaves the flow (ptp=false) and ends
    // the night through the reducer's endNight path.
    await loadDecks(['spark', 'closer']);
    dispatch({ type: 'PTP_END' });
    keep('night', 'A night of cards', { cards: count });
    unlockScreen();
    swell();
  }

  async function resume() {
    const n = loadNight();
    if (!n) return;
    const savedDecks = n.decks?.length ? [...n.decks] : decks;
    // Adult nights written before the consent field (or with an explicit false) must
    // renew mutual opt-in before any adult card is rendered again.
    if (hasAdultDeck(savedDecks) && !n.adultConsent) {
      mode = n.mode;
      decks = savedDecks;
      safeword = n.safeword || '';
      heatCeiling = n.heatCeiling ?? DEFAULT_HEAT_CEILING;
      if (!resumeConsentPending || !adultConsent) {
        resumeConsentPending = true;
        adultConsent = false;
        resumeAvailable = n;
        screen = 'setup';
        return;
      }
      adultConsent = true;
    } else {
      resumeConsentPending = false;
    }
    await loadDecks(savedDecks);
    unlockAudio();
    lockScreen();
    mode = n.mode;
    decks = savedDecks;
    safeword = n.safeword || '';
    heatCeiling = n.heatCeiling ?? DEFAULT_HEAT_CEILING;
    adultConsent = n.adultConsent ?? adultConsent;
    night.heatCeiling = heatCeiling;
    night.adultConsent = adultConsent;
    night.timeRemaining = n.timeRemaining;
    night.safeword = n.safeword || '';
    night.gatedCard = n.gatedCard ?? null;
    night.softenNext = n.softenNext;
    skips = n.skips;
    count = n.count;
    landing = n.landing || false;
    dispatch({
      type: 'RESUME',
      tokens: n.tokens ?? { a: 3, b: 3 },
      turn: n.turn ?? 'a',
      release: n.release ?? { holder: 'a', state: 'held' },
    });
    commanding = null;
    // pass-the-phone resume: NEVER render the stored card publicly (privacy).
    // Mid-handoff (ptp=true): go to the handoff screen. Mid-private-card: re-deal a fresh
    // private card for the turn holder (the old one stays seen — no reuse, no leak).
    if (n.ptp) {
      ptp = true;
      privateCard = null;
      night.seen = n.seen || [];
      night.loveCounts = n.loveCounts || {};
      night.drawIndex = n.drawIndex || 0;
      night.lastBombIndex = n.lastBombIndex ?? -99;
      seedSeen(night.seen);
      count = n.count;
      screen = 'handoff';
      persistNight();
      return;
    }
    // Begun-but-undealt night: count=0, no cardId, no gatedCard.
    // The night was persisted by begin() but reloaded before the first deal.
    // Restore night state and deal the first card via NEXT (same as START_NIGHT path).
    const isBegunNight = n.count === 0 && !n.cardId && !n.gatedCard;
    
    const deckId = n.cardId?.split('-')[0] as DeckId;
    // A dealt seed is not in any deck — rebuild it from the night's own seeds,
    // or a resumed night would silently step over the card the couple was on.
    card = seedCardById(n.cardId ?? '', n.seeds) ?? lookupCard(n.cardId ?? '');
    // #4 (round-2 reviewer finding): a resumed LANDING must keep its escape button. keepPlaying
    // is mirrored from dispatch results only, and RESUME rebuilds the play screen outside the
    // reducer's endNight probe — without this line a resumed night's landing is the one-way
    // door again. Same single-source probe the reducer uses.
    keepPlaying = landing && card
      ? probeKeepPlaying(mode, decks, persisted.retired, night, card, persisted.custom ?? [])
      : false;
    if (card) {
      night.seen = n.seen || [];
      night.loveCounts = n.loveCounts || {};
      night.drawIndex = n.drawIndex || 0;
      night.lastBombIndex = n.lastBombIndex ?? -99;
      night.seeds = n.seeds || [];
      seedSeen(card.id ? [...night.seen, card.id] : night.seen);
      countNow((s) => recordCardSeen(count, s));
      screen = 'play';
      persistNight();
    } else if (isBegunNight) {
      // Restore the begun night's state (seeds, etc.) then deal first card
      night.seen = n.seen || [];
      night.loveCounts = n.loveCounts || {};
      night.drawIndex = n.drawIndex || 0;
      night.lastBombIndex = n.lastBombIndex ?? -99;
      night.seeds = n.seeds || [];
      seedSeen(night.seen);
      next(); // deals first card, increments count
    } else {
      next();
    }
  }

  function lookupCard(id: string): Card | null {
    // resolved through the decks module to keep one source of truth
    return (lookupCardFn as unknown as (id: string) => Card | null)(id);
  }
  import { DECKS as DECKS_MAP } from './lib/game.svelte';
  import { heatArc, recapStats, keptRow } from './lib/recap';
  const lookupCardFn = (id: string): Card | null => {
    const deckId = id.split('-')[0] as DeckId;
    return DECKS_MAP[deckId]?.cards.find((c: { id: string }) => c.id === id)
      ?? loadCustom().find((c: { id: string }) => c.id === id)
      ?? null;
  };

  async function end() {
    // Warm landing draws ONLY from spark+closer (game.svelte drawWarmLanding base).
    // Those decks used to be resident via Setup's mount loadAllDecks; since the
    // offline-prefetch slice they load on selection intent only, so an inferno/
    // extreme night can reach END with the landing base absent — drawWarmLanding
    // then returns null and the night skips the landing straight to celebration.
    // Ensure the base is resident first (no-op when already loaded).
    await loadDecks(['spark', 'closer']);
    dispatch({ type: 'END' });
    keep('night', 'A night of cards', { cards: count });
    unlockScreen();
    swell();
  }

  function home() {
    dispatch({ type: 'HOME' });
    unlockScreen();
    resumeAvailable = loadNight();
  }

  function restoreData() {
    const restoredState = createInitialState();
    const restored = restoredState.persisted;
    const restoredNight = restoredState.night;
    persisted.names = restored.names;
    persisted.nights = restored.nights;
    persisted.retired = restored.retired;
    persisted.custom = restored.custom ?? [];
    names = restored.names;
    pendingSeeds = loadSeeds();
    Object.assign(night, restoredNight);
    mode = restoredNight.mode;
    decks = [...restoredNight.decks];
    safeword = restoredNight.safeword;
    heatCeiling = restoredNight.heatCeiling ?? DEFAULT_HEAT_CEILING;
    adultConsent = restoredNight.adultConsent ?? false;
    count = restoredNight.count;
    skips = restoredNight.skips;
    card = null;
    soft = false;
    landing = false;
    commanding = null;
    ptp = false;
    privateCard = null;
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
    stageMode = false;
    seedSeen(restoredNight.seen ?? []);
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
    const base = eligibleSegments({
      heatCeiling: night.heatCeiling ?? heatCeiling,
      adultUnlocked: (night.adultConsent ?? adultConsent)
        && hasAdultDeck(night.decks),
    });
    const live = nightLive();
    // Pass the phone and End the Night both need a night to act on.
    return base.filter((s) => live || (s.id !== 'H11' && s.id !== 'H14'));
  }

  function wheelSegment(): WheelSegment | null {
    if (!wheelState?.landedId) return null;
    return WHEEL_SEGMENTS.find((s) => s.id === wheelState!.landedId) ?? null;
  }

  function wheelPromise(): string {
    const seg = wheelSegment();
    return seg ? WHEEL_PROMISE[seg.id] : '';
  }

  function wheelAccept(types?: string[]) {
    const seg = wheelSegment();
    if (!seg) {
      dispatch({ type: 'WHEEL_EXIT' });
      return;
    }
    if (seg.category === 'move') {
      // Wildcard and Your Call ask before they act: the pick IS the draw.
      if ((seg.move === 'wildcard' || seg.move === 'your-call') && !types?.length) {
        wheelPick = seg.move;
        return;
      }
      // The moves the reducer cannot see: the softened card, the phone changing
      // hands, the night ending. The night's OWN numbers (the vibe, the decks) are
      // the reducer's - the App only mirrors them.
      switch (seg.move) {
        case 'soften-only':
          break;
        case 'pass-phone':
          wheelPick = null;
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
    dispatch({ type: 'WHEEL_ACCEPT', types });
  }

  function setMode(m: Mode) {
    mode = m;
    decks = decksForMode(m);
    adultConsent = false;
    resumeConsentPending = false;
  }

  function toggleDeck(id: DeckId) {
    decks = decks.includes(id) ? decks.filter((d) => d !== id) : [...decks, id];
    if (decks.length === 0) decks = defaultDecksForMode('mixup');
    adultConsent = false;
    resumeConsentPending = false;
  }
</script>

<Mesh />

{#snippet gatePrompt()}
  <div class="safeword-gate glass" data-testid="safeword-gate" role="dialog" aria-modal="true" aria-labelledby="safeword-gate-title">
    <h2 id="safeword-gate-title">A level {gateCardNow?.level} card is next.</h2>
    <p>Cards at level 7 and up need a safeword first — a word either of you can say to stop everything, no questions asked.</p>
    <label class="sg-field">Your safeword
      <input data-testid="safeword-gate-input" bind:value={gateWord} maxlength="24" placeholder="a word that stops everything" autocomplete="off" onkeydown={(e) => { if (e.key === 'Enter') confirmGate(); }} />
    </label>
    <button class="btn btn-primary" data-testid="safeword-gate-set" disabled={!gateWord.trim()} onclick={confirmGate}>Set safeword &amp; deal</button>
    <button class="btn btn-ghost" data-testid="safeword-gate-under" onclick={stayUnderGate}>Keep tonight under level 7</button>
    <button class="btn btn-ghost" data-testid="safeword-gate-end" onclick={gateEnd}>{gateEndArmed ? 'Tap again to end the night' : 'End the night instead'}</button>
  </div>
{/snippet}
{#if screen === 'setup'}
  <Setup
    bind:names
    bind:mode
    bind:decks
    bind:safeword
    bind:heatCeiling
    bind:adultConsent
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
    onResume={resume}
    onRestart={() => { clearNight(); resumeAvailable = null; count = 0; skips = 6; }}
    onStart={() => { if (!canBeginNight()) return; clearNight(); onStartNight(); }}
    onBrowse={() => { screen = 'browse'; }}
    onCustom={() => { screen = 'custom'; }}
    onGames={() => { gamesFrom = 'setup'; screen = 'games'; }}
    onPrivacy={() => { screen = 'privacy'; }}
    onRecord={() => { screen = 'record'; }}
    seedsPlanted={pendingSeeds.length}
    onSeeds={() => { screen = 'seed'; }}
    onPtp={async () => {
      if (!canBeginNight()) return;
      await loadDecksForMode(mode); await loadDecks(decks);
      clearNight(); unlockAudio(); lockScreen(); begin(true); startPtp();
    }}
  />
  {#if gateCardNow}<div class="safeword-gate-fixed">{@render gatePrompt()}</div>{/if}
{:else if screen === 'record'}
  {#if lazyComp.record}{@const KeptLazy = lazyComp.record}<KeptLazy onClose={() => { screen = 'setup'; }} />{:else}<div class="lazy-load" data-testid="lazy-loading"><span class="lazy-ring" aria-hidden="true"></span>Warming up…</div>{/if}
{:else if screen === 'privacy'}
  {#if lazyComp.privacy}{@const PrivacyLazy = lazyComp.privacy}<PrivacyLazy onClose={() => { screen = 'setup'; }} onRestore={restoreData} />{:else}<div class="lazy-load" data-testid="lazy-loading"><span class="lazy-ring" aria-hidden="true"></span>Warming up…</div>{/if}
{:else if screen === 'seed'}
  {#if lazyComp.seed}{@const SeedSetupLazy = lazyComp.seed}  <SeedSetupLazy
    names={names}
    existing={pendingSeeds}
    onDone={(s: Seed[]) => { pendingSeeds = s; saveSeeds(s); screen = 'setup'; }}
    onClose={() => { screen = 'setup'; }}
  />{:else}<div class="lazy-load" data-testid="lazy-loading"><span class="lazy-ring" aria-hidden="true"></span>Warming up…</div>{/if}
{:else if screen === 'browse'}
  {#if lazyComp.browse}{@const BrowseLazy = lazyComp.browse}  <BrowseLazy
    heatCeiling={heatCeiling}
    retired={persisted.retired}
    onRetire={(id: string) => { persisted.retired = [...persisted.retired, id]; save(persisted); }}
    onUnretire={(id: string) => { persisted.retired = persisted.retired.filter((r) => r !== id); save(persisted); }}
    onClose={() => { screen = 'setup'; }}
  />{:else}<div class="lazy-load" data-testid="lazy-loading"><span class="lazy-ring" aria-hidden="true"></span>Warming up…</div>{/if}
{:else if screen === 'custom'}
  {#if lazyComp.custom}{@const CustomLazy = lazyComp.custom}<CustomLazy names={names} onClose={() => { persisted.custom = loadCustom(); screen = 'setup'; }} />{:else}<div class="lazy-load" data-testid="lazy-loading"><span class="lazy-ring" aria-hidden="true"></span>Warming up…</div>{/if}
{:else if screen === 'handoff'}
  <div class="pcwrap handoff" data-testid="handoff">
    <div class="handoff-card glass">
      <div class="crown-sm"><Icon name="heart" size={26} /></div>
      <h2 class="display">Pass the phone.</h2>
      <p class="dim">{(night.turn === 'a' ? names.a : names.b) || 'The other player'}'s private card is waiting. Whatever was on yours is nobody's business but yours.</p>
      <button class="btn primary" onclick={handoffDone} data-testid="handoff-continue">I'm {((night.turn === 'a' ? names.a : names.b) || 'next')} — show mine</button>
      <div class="handoff-row">
        <button class="btn ghost" onclick={() => dispatch({ type: 'PTP_EXIT' })} data-testid="ptp-exit">Leave private mode</button>
        <button class="btn ghost" onclick={endPtp} data-testid="ptp-end">End the night</button>
      </div>
    </div>
  </div>
{:else if screen === 'private' && privateCard}
  {#if lazyComp.private}{@const PrivateCardLazy = lazyComp.private}  <PrivateCardLazy
    card={privateCard}
    holder={night.turn}
    {names}
    onDone={privateDone}
  />{:else}<div class="lazy-load" data-testid="lazy-loading"><span class="lazy-ring" aria-hidden="true"></span>Warming up…</div>{/if}
{:else if screen === 'splash'}
  <!-- Splash-first (reorder landed 2026-12-11, was round-1 #1 / task #375): on the FIRST
       night the contract lands before setup, with a sample-card flip inside the splash, so
       the rules are felt before names/consent are invested. Boot routing sends a first-night
       couple here first ('splash' initial state when persisted.nights is empty); returning
       couples skip straight to setup, and setup's Start is the only tap into play. A room
       link never shows the splash (bootRoom lands on the hub). -->
  <Splash onBegin={() => { screen = 'setup'; }} />
{:else if screen === 'play' && card}
  <p class="sr-only" aria-live="polite" aria-atomic="true" data-testid="card-announce">{cardAnnounce}</p>
  <main class="stage" class:stage-mode={stageMode} class:chrome-peek={chromePeek} data-testid="stage" onpointerdown={peekChrome}>
    {#if stageMode && stageHint}<p class="stage-hint" role="status">Controls fade while you watch — tap the stage to bring them back.</p>{/if}
    <div class="topbar" class:landing-econ={landing}>
      <span class="modetag">{landing ? 'the landing' : MODES.find((m) => m.id === mode)?.name}</span>
      <span class="tokens" data-testid="tokens" title="request tokens — {names.a || 'you'}: {night.tokens.a}, {names.b || 'them'}: {night.tokens.b}">
        {#each (['a', 'b'] as const) as who (who)}
          <span class="tk {who}" class:cur={night.turn === who}>{night.tokens[who]}</span>
        {/each}
        {#if night.release && night.release.state === 'held'}
          <button class="rel" data-testid="release" bind:this={relStar} aria-haspopup="dialog" aria-expanded={relOpen} aria-controls="release-pop" onclick={() => (relOpen = !relOpen)} title="the release — {(night.release.holder === 'a' ? names.a : names.b) || 'current holder'} decides who finishes tonight">✦<span class="rel-lbl">release</span></button>
        {/if}
      </span>
      {#if !coachShown && persisted.nights.length === 0}
        <p class="econ-hint" data-testid="economy-coach">3 request tokens each · release is a one-time pass · skips refill every night <button type="button" onclick={dismissCoach} aria-label="Got it">Got it</button></p>
      {/if}
      <span class="turn-ind" data-testid="whose-turn">{night.turn === 'a' ? (names.a || 'You') : (names.b || 'They')}&rsquo;s turn</span>
      <span class="skips" data-testid="skips" title="skips left: {skips} of 6">
        <span class="skips-lbl">skips</span>
        {#each Array(skips) as _}<i></i>{/each}
        {#if skips === 0}<span class="skips-none">none</span>{/if}
      </span>
      <span class="icon-cluster">
        <button class="icon-btn" onclick={goFullscreen} title="fullscreen for the TV" aria-label="Fullscreen"><Icon name="expand" /><span class="ib-lbl">TV</span></button>
        <button class="icon-btn" onclick={togglePause} title={paused ? 'resume the night' : 'pause the night'} data-testid="pause" aria-label={paused ? 'Resume' : 'Pause'}><Icon name={paused ? 'play' : 'pause'} size={17} /><span class="ib-lbl">{paused ? 'play' : 'pause'}</span></button>
        <button class="icon-btn" onclick={() => { setMuted(!isMuted()); }} title={isMuted() ? 'sound off' : 'sound on'} data-testid="mute" aria-label={isMuted() ? 'Sound on' : 'Sound off'}><Icon name={isMuted() ? 'volume-x' : 'volume'} size={17} /><span class="ib-lbl">{isMuted() ? 'unmute' : 'mute'}</span></button>
        {#if !landing && !commanding && !retiredUndo}
          <button class="icon-btn" onclick={() => { gamesFrom = 'play'; screen = 'games'; }} data-testid="games-open" title="play a game instead of a card" aria-label="Play a game"><Icon name="challenge" size={17} /><span class="ib-lbl">games</span></button>
        {/if}
      </span>
    </div>
    {#if persisted.nights.length === 0 && count <= 1}
      <!-- UX pass 2026-12-15: the three-clause economy explainer sat as a third chrome row under the
           topbar on the first card. The pause screen is the night's manual (pause-legend); the
           tokens carry a title. Removed from the play surface. -->
    {/if}

    {#if gateCardNow}
      {@render gatePrompt()}
    {:else}
    <div class="cardzone">
      {#key card.id}
        <CardView {card} playerColor={cardPlayer === 'a' ? 'p1' : 'p2'} {soft} names={names} safeword={safeword} {landing} command={!!commanding} hideBadge={mode === 'inferno'} firstNight={persisted.nights.length === 0} paused={paused} remainingSeconds={night.timeRemaining} onRemaining={(seconds) => { night.timeRemaining = seconds; persistNight(); }} onSwipe={(dir) => (dir === 'next' ? next() : skip())} />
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

    <!-- The floating games fab is gone (UI audit 2026-12-10 #15): it sat ON the card's right edge,
         inside the swipe-back swipe surface, with a cryptic glyph. The labeled entry now rides the
         dock, where a label costs no swipe area. -->

    <nav class="dock glass" data-testid="dock">
      {#if landing}
        <span class="landing-dock">
          {#if keepPlaying}
            <button class="btn btn-ghost" onclick={() => dispatch({ type: 'KEEP_PLAYING' })} data-testid="keep-playing" title="the night is not over — deal the next card">Keep playing</button>
          {/if}
          <button class="btn btn-primary" onclick={end} data-testid="finish">
            End the night warm <Icon name="heart" />
          </button>
        </span>
      {:else}
        {#if commanding}
          <div class="commandbanner" data-testid="command-banner">
            <Icon name="request" size={15} />
            {commanding === 'a' ? (names.a || 'You') : (names.b || 'They')} made a request — skip or soften anytime.
          </div>
        {/if}
        <button class="btn btn-ghost" onclick={() => dispatch({ type: 'SOFTEN' })} disabled={!card.soften} title="show the softer variant">
          <Icon name="soften" /> <span class="lbl">{soft ? 'Back up' : 'Soften'}</span>
        </button>
        <button class="btn btn-ghost" onclick={skip} disabled={skips <= 0} data-testid="skip" aria-label="Skip">
          <Icon name="skip" /> <span class="lbl">Skip</span>
        </button>
        {#if relOpen && night.release && night.release.state === 'held'}
          <div class="rel-pop" id="release-pop" data-testid="release-pop" role="dialog" aria-modal="true" aria-label="The release — who decides" use:dialogFocus>
            <p class="rel-h dim">{(night.release.holder === 'a' ? names.a : names.b) || 'They'} hold{names.a || names.b ? 's' : ''} the release</p>
            {#if night.release.holder === night.turn}
              <button class="btn btn-ghost" onclick={giftRelease} data-testid="release-gift">Gift it — they decide</button>
              <button class="btn btn-ghost" onclick={spendRelease} data-testid="release-spend">Choose our last move</button>
            {:else}
              <p class="rel-h dim">tap the star again to close</p>
              <button class="btn btn-ghost" onclick={() => { relOpen = false; relStar?.focus(); }} data-testid="release-close">Close</button>
            {/if}
          </div>
        {/if}
        <button class="btn btn-primary" onclick={next} data-testid="next">
          {commanding ? 'Done' : 'Next'} <Icon name="pass" />
        </button>
        <button class="icon-btn more" class:open={dockMoreOpen} data-testid="dock-more" aria-label="More actions" aria-haspopup="dialog" aria-expanded={dockMoreOpen} onclick={() => (dockMoreOpen = !dockMoreOpen)} title="more actions — request, never again, end the night"><span aria-hidden="true">⋯</span></button>
        {#if dockMoreOpen}
          <div
            class="more-sheet"
            data-testid="dock-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="More actions"
            onkeydown={(e) => {
              if (e.key === 'Escape') {
                dockMoreOpen = false;
                const moreBtn = document.querySelector('[data-testid="dock-more"]') as HTMLElement;
                if (moreBtn) moreBtn.focus();
                return;
              }
              if (e.key !== 'Tab') return;
              const sel = 'button, [href], input, [tabindex]:not([tabindex="-1"])';
              const items = [...e.currentTarget.querySelectorAll<HTMLElement>(sel)].filter(
                (el) => !el.hasAttribute('disabled')
              );
              if (!items.length) return;
              const i = items.indexOf(document.activeElement as HTMLElement);
              if (e.shiftKey && (i <= 0)) {
                e.preventDefault();
                items[items.length - 1].focus();
              } else if (!e.shiftKey && (i === items.length - 1)) {
                e.preventDefault();
                items[0].focus();
              }
            }}
          >
            <button class="btn btn-ghost token" onclick={() => { dockMoreOpen = false; spendToken(); }} disabled={(night.tokens?.[night.turn] ?? 0) <= 0} data-testid="token" title="spend a request token — invite them to choose the next move; skip and soften stay available">
              <Icon name="request" /> <span class="lbl">Request</span>
            </button>
            <button class="btn btn-ghost retire" onclick={() => { dockMoreOpen = false; retire(); }} title="never show this card again" aria-label="Never again">
              <Icon name="ban" /> <span class="lbl">Never again</span>
            </button>
            <button class="icon-btn end" class:armed={endArmed} onclick={() => { dockMoreOpen = false; requestEnd(); }} title="end the night warm" aria-label={endArmed ? 'Tap again to end the night' : 'End the night'}><Icon name="end" /><span class="ib-lbl">end</span></button>
          </div>
        {/if}
        <!-- UX-2: two-step end. Tap 1 arms (pill shows), tap 2 or 'End it' confirms.
             Larger target (44px btn), moved visually apart by the armed pill itself. -->
        {#if endArmed}
          <div class="end-confirm" data-testid="end-confirm" role="alertdialog" aria-label="End the night?">
            <span class="end-q">End it?</span>
            <button class="end-yes" onclick={() => { cancelEndArm(); end(); }} data-testid="end-confirm-yes">End it</button>
            <button class="end-no" onclick={cancelEndArm} aria-label="Keep playing">✕<span>Keep</span></button>
          </div>
        {/if}
      {/if}
    </nav>
    {#if paused}
      <div class="pause-overlay" data-testid="pause-overlay" role="dialog" aria-modal="true" aria-label="Night paused">
        <div class="pause-card glass">
          <h2 class="display">Take your time.</h2>
          <p class="dim">The cards and timers are paused. Nothing moves until you’re ready.</p>
          <!-- UI audit 2026-12-10 #9: the night's economy (request tokens, the release) had no
               on-device explanation — only title tooltips, which do not exist on touch. The pause
               screen is the night's manual: the dock legend lives here, at zero play-screen cost. -->
          <p class="pause-legend dim">your dock — soften · skip · never again · request · games · next · end</p>
          <div class="pause-recap" data-testid="pause-recap">
            {#if recapArc}
              <svg class="heat-arc" viewBox="0 0 280 44" preserveAspectRatio="none" role="img" aria-label={`heat across ${recapArc.points.length} card${recapArc.points.length === 1 ? '' : 's'} tonight`} data-testid="pause-heat-arc" data-points={recapArc.points.length}>
                {#if recapArc.points.length > 1}
                  <path d={recapArc.path} fill="none" stroke="var(--ember-soft)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
                {/if}
                <circle cx={recapArc.points[recapArc.points.length - 1].x} cy={recapArc.points[recapArc.points.length - 1].y} r="3" fill="var(--ember-soft)" />
              </svg>
            {:else}
              <p class="dim" data-testid="pause-empty">No cards yet.</p>
            {/if}
            <p class="dim" data-testid="pause-stats">{recapLine.cards} card{recapLine.cards === 1 ? '' : 's'} · {recapLine.tokens.a + recapLine.tokens.b} request{recapLine.tokens.a + recapLine.tokens.b === 1 ? '' : 's'} left · {recapLine.skips} skip{recapLine.skips === 1 ? '' : 's'} left</p>
            {#if recapKept.length}
              <div class="kept-row" data-testid="pause-kept" aria-label="cards tonight">
                {#each recapKept as k (k.id)}
                  <button
                    type="button"
                    class="kept-chip"
                    class:picked={night.keeper === k.id}
                    aria-pressed={night.keeper === k.id}
                    onclick={() => (night.keeper === k.id ? dispatch({ type: 'KEEPER_CLEAR' }) : dispatch({ type: 'KEEPER_PICK', cardId: k.id }))}
                  >{k.label}</button>
                {/each}
              </div>
              <p class="dim keeper-line" data-testid="pause-keeper-line">
                {#if night.keeper}
                  Tonight's keeper: {recapKept.find((k) => k.id === night.keeper)?.label ?? 'one card'} · used for art staging only — tap it again or
                  <button type="button" class="linklike" data-testid="pause-keeper-clear" onclick={() => dispatch({ type: 'KEEPER_CLEAR' })}>clear it</button>.
                {:else}
                  Tap one card above to keep it tonight · used for art staging only.
                {/if}
              </p>
            {/if}
          </div>
          <button class="btn primary" onclick={togglePause} data-testid="pause-resume">Resume the night</button>
        </div>
      </div>
    {/if}
  </main>
{:else if screen === 'games'}
  {#if lazyComp.games}{@const GamesHubLazy = lazyComp.games}  <GamesHubLazy
    initialRoom={bootRoom}
    onplay={(g: { id: string; seconds: number; needsReveal: boolean; players: 1 | 2 }) => dispatch({ type: 'CLOSER_START', game: g.id as GameId, seconds: g.seconds, needsReveal: g.needsReveal, players: g.players, returnTo: gamesFrom === 'play' ? gamesReturnTo() : { type: 'games' } })}
    onshoot={async () => {
      // A saved legacy night may be live without the new consent field. The guard
      // must run before the live-night shortcut or Shoot can deal an adult card.
      if (!canBeginNight()) { screen = 'setup'; return; }
      // With no night running, the shoot round OPENS one: it begins silently (no card
      // yet) and the round's payoff card becomes the night's first card. That keeps the
      // night tally honest - the card is dealt by the reducer's own draw path.
      if (!nightLive()) { await loadDecksForMode(mode); await loadDecks(decks); clearNight(); unlockAudio(); lockScreen(); begin(true); persistNight(); }
      dispatch({ type: 'SHOOT_START', mode: 'target', returnTo: gamesReturnTo() });
    }}
    onclose={() => { screen = gamesFrom === 'play' ? 'play' : 'setup'; }}
    onwheel={async () => {
      // Same legacy-consent rule as Shoot: a live saved night is not proof of opt-in.
      if (!canBeginNight()) { screen = 'setup'; return; }
      // With no night running, the wheel OPENS one: it begins silently (no card yet)
      // so a card segment has a night to land in. Same rule as the shoot round.
      if (!nightLive()) { await loadDecksForMode(mode); await loadDecks(decks); clearNight(); unlockAudio(); lockScreen(); begin(true); persistNight(); }
      wheelPick = null;
      dispatch({ type: 'WHEEL_START', returnTo: gamesReturnTo(), segments: wheelPool().map((s) => s.id) });
    }}
  />{:else}<div class="lazy-load" data-testid="lazy-loading"><span class="lazy-ring" aria-hidden="true"></span>Warming up…</div>{/if}
{:else if screen === 'shoot' && shootState}
  {#if lazyComp.shoot}{@const ShootLazy = lazyComp.shoot}  <ShootLazy
    mode={shootState.mode}
    stage={shootState.stage}
    shotCount={shootState.shotCount}
    onhit={() => dispatch({ type: 'SHOOT_HIT' })}
    onfallback={() => dispatch({ type: 'SHOOT_FALLBACK' })}
    onroundend={() => dispatch({ type: 'SHOOT_ROUND_END' })}
    onexit={() => { dispatch({ type: 'SHOOT_EXIT' }); keep('game', 'Shoot', { rounds: shootState?.shotCount ?? 0 }); }}
  />{:else}<div class="lazy-load" data-testid="lazy-loading"><span class="lazy-ring" aria-hidden="true"></span>Warming up…</div>{/if}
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
    onclose={() => dispatch({ type: 'CLOSER_CLOSE' })}
    onskip={() => dispatch({ type: 'CLOSER_SKIP' })}
    onleave={() => { dispatch({ type: 'CLOSER_LEAVE' }); keep('game', (GAMES as unknown as { [k: string]: { name?: string } | undefined })[closerState?.game ?? '']?.name ?? closerState?.game ?? '', { rounds: closerState?.round?.rally ?? 0 }); }}
    oncomplete={() => dispatch({ type: 'GAME_AWARD' })}
    backlabel={nightLive() ? 'Back to the night' : 'Back to the games'}
  />{:else}<div class="lazy-load" data-testid="lazy-loading"><span class="lazy-ring" aria-hidden="true"></span>Warming up…</div>{/if}
{:else if screen === 'wheel' && wheelState}
  {#if lazyComp.wheel}{@const WheelLazy = lazyComp.wheel}  <WheelLazy
    segments={wheelPool()}
    targetId={wheelState.targetId}
    spinning={wheelState.stage === 'spin'}
    landedId={wheelState.landedId}
    promise={wheelPromise()}
    controls={!wheelPick && !wheelEndArmed}
    onlanded={(id: WheelSegmentId) => { haptics.landed(); dispatch({ type: 'WHEEL_LANDED', id }); }}
    onaccept={() => wheelAccept()}
    onskip={() => dispatch({ type: 'WHEEL_SKIP' })}
    onsoften={() => dispatch({ type: 'WHEEL_ACCEPT', softenNext: true })}
    onexit={() => dispatch({ type: 'WHEEL_EXIT' })}
  />{:else}<div class="lazy-load" data-testid="lazy-loading"><span class="lazy-ring" aria-hidden="true"></span>Warming up…</div>{/if}
  {#if wheelPick}
    <div class="wheel-pick" data-testid="wheel-pick">
      <p>{wheelPick === 'wildcard' ? 'You pick the kind of card.' : 'The other player picks the kind of card.'}</p>
      <div class="wheel-pick-row">
        <button class="btn" onclick={() => { wheelPick = null; wheelAccept(['truth']); }} data-testid="wheel-pick-truth">Truth</button>
        <button class="btn" onclick={() => { wheelPick = null; wheelAccept(['dare']); }} data-testid="wheel-pick-dare">Dare</button>
        <button class="btn" onclick={() => { wheelPick = null; wheelAccept(['challenge']); }} data-testid="wheel-pick-challenge">Challenge</button>
      </div>
    </div>
  {/if}
  {#if wheelEndArmed}
    <div class="wheel-pick" data-testid="wheel-end-confirm" role="alertdialog" aria-label="End the night?">
      <p>End the night here?</p>
      <div class="wheel-pick-row">
        <button class="btn ghost" onclick={() => (wheelEndArmed = false)} data-testid="wheel-end-no">Keep playing</button>
        <button class="btn primary" onclick={() => { wheelEndArmed = false; end(); }} data-testid="wheel-end-yes">End it</button>
      </div>
    </div>
  {/if}
{:else if screen === 'celebrate'}
  {#if lazyComp.celebrate}{@const CelebrationLazy = lazyComp.celebrate}<CelebrationLazy cards={count} nights={persisted.nights.length} history={persisted.nights} names={names} tokens={night.tokens ?? { a: 0, b: 0 }} release={releaseUsed} seeds={night.seeds ?? []} recap={{ cards: recapLine.cards, skips: recapLine.skips, tokens: recapLine.tokens, keeperLabel: night.keeper ? (recapKept.find((k) => k.id === night.keeper)?.label ?? null) : null }} onAgain={() => begin()} onHome={home} />{:else}<div class="lazy-load" data-testid="lazy-loading"><span class="lazy-ring" aria-hidden="true"></span>Warming up…</div>{/if}
{/if}

<style>
  .stage {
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
  .wheel-pick-row { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; }
  .safeword-gate { display: flex; flex-direction: column; gap: 14px; align-items: stretch; text-align: center; padding: clamp(20px, 4vmin, 36px); border-radius: 20px; }
  .safeword-gate h2 { margin: 0; font-size: clamp(22px, 4vmin, 34px); }
  .safeword-gate p { margin: 0; color: var(--ink-dim); line-height: 1.5; }
  .sg-field { display: flex; flex-direction: column; gap: 6px; text-align: left; font-size: 13px; color: var(--ink-dim); }
  .sg-field input { min-height: 44px; padding: 12px 14px; border-radius: 999px; background: var(--glass-strong); border: 1px solid var(--edge-strong); color: var(--ink); font: inherit; text-align: center; }
  .safeword-gate-fixed { position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; padding: 20px; background: rgba(10, 7, 9, 0.82); backdrop-filter: blur(18px); }
  .safeword-gate-fixed .safeword-gate { width: min(92vw, 520px); }
  .pause-overlay { position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; padding: 20px; background: rgba(10, 7, 9, 0.82); backdrop-filter: blur(18px); }
  .pause-card { width: min(92vw, 520px); padding: clamp(24px, 5vmin, 44px); display: flex; flex-direction: column; gap: 16px; text-align: center; }
  .pause-card h2, .pause-card p { margin: 0; }
  .pause-legend { font-size: 11.5px; letter-spacing: 0.04em; }
  .pause-recap { display: flex; flex-direction: column; gap: 10px; }
  .heat-arc { width: 100%; height: 44px; overflow: visible; }
  .kept-row { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 2px; }
  .kept-chip { flex: none; max-width: 60%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; padding: 4px 8px; border-radius: 999px; background: color-mix(in srgb, var(--ember-soft) 14%, transparent); color: var(--ink); border: 1px solid transparent; min-height: 32px; }
  .kept-chip.picked { border-color: var(--ember-soft); background: color-mix(in srgb, var(--ember-soft) 28%, transparent); font-weight: 700; }
  .keeper-line { font-size: 11.5px; margin: 2px 0 0; }
  .linklike { background: none; border: 0; padding: 0 2px; color: var(--ember-soft); font: inherit; text-decoration: underline; text-underline-offset: 2px; min-height: 24px; }
  /* #4: the landing's two doors sit side by side; display:contents keeps the dock's flex row
     unchanged so the primary button keeps its stretch. */
  .landing-dock { display: contents; }
  .stage.stage-mode .topbar,
  .stage.stage-mode .dock { opacity: 0.5; transition: opacity 0.3s ease; }
  .stage.stage-mode .topbar:hover,
  .stage.stage-mode .dock:hover,
  .stage.stage-mode .topbar:focus-within,
  .stage.stage-mode .dock:focus-within { opacity: 1; }
  .stage.stage-mode.chrome-peek .topbar, .stage.stage-mode.chrome-peek .dock { opacity: 1; }
  .lazy-load { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; color: var(--ink-dim); font-size: 14px; }
  .lazy-ring { width: 34px; height: 34px; border-radius: 50%; border: 3px solid var(--edge-strong); border-top-color: var(--ember); animation: lazy-spin 0.9s linear infinite; }
  @keyframes lazy-spin { to { transform: rotate(360deg); } }
  .econ-hint { margin: 0; padding: 2px 16px 0; text-align: center; font-size: 12.5px; color: var(--ink-dim); }
  .stage-hint { position: absolute; bottom: calc(var(--safe-bottom, 0px) + 86px); left: 50%; transform: translateX(-50%); z-index: 5; margin: 0; padding: 10px 18px; border-radius: var(--r-pill); background: var(--glass-strong); border: 1px solid var(--edge-strong); color: var(--ink); font-size: 13px; text-align: center; pointer-events: none; max-width: min(88vw, 420px); }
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
  .topbar { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; row-gap: 6px; min-width: 0; }
  .modetag {
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.2em;
    text-transform: uppercase;
    color: var(--ink-dim);
  }
  .skips { display: inline-flex; gap: 3px; align-items: center; }
  .turn-ind { font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--dim); flex: none; }
  .rel-lbl { font-size: 11px; letter-spacing: 0.04em; }
  .skips-lbl {
    font-size: 11px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--dim);
    margin-right: 4px;
  }
  .skips-none { font-size: 0.6rem; color: var(--dim); }
  /* tally BARS, not dots — round glowing dots next to the card's heat meter read
     as a second intensity scale (UX-4); a count should look like a count */
  .skips i {
    width: 3px;
    height: 10px;
    border-radius: 2px;
    background: var(--ember-soft);
    box-shadow: 0 0 6px rgba(255, 179, 92, 0.45);
  }
  .tokens { display: inline-flex; gap: 6px; align-items: center; }
  .tk {
    min-width: 22px; height: 22px; padding: 0 5px;
    display: grid; place-items: center;
    border-radius: var(--r-pill);
    font-size: 12px; font-weight: 800; font-variant-numeric: tabular-nums;
    border: 1px solid var(--edge);
    color: var(--ink-dim);
  }
  .tk.a { border-color: color-mix(in srgb, var(--p1) 55%, transparent); }
  .tk.b { border-color: color-mix(in srgb, var(--p2) 55%, transparent); }
  .tk.cur { color: var(--ink); box-shadow: 0 0 12px rgba(255, 122, 61, 0.25); }
  .tk.a.cur { background: color-mix(in srgb, var(--p1) 25%, transparent); }
  .tk.b.cur { background: color-mix(in srgb, var(--p2) 25%, transparent); }
  .commandbanner {
    position: absolute;
    left: 50%; bottom: calc(100% + 10px); transform: translateX(-50%);
    display: inline-flex; align-items: center; gap: 8px;
    width: max-content; max-width: calc(100vw - 32px);
    padding: 12px 20px; min-height: 52px;
    border-radius: var(--r-pill);
    background: linear-gradient(135deg, rgba(179, 69, 31, 0.5), rgba(143, 29, 58, 0.5));
    border: 1px solid var(--ember);
    color: #ffd9a0; font-weight: 700; font-size: clamp(13px, 1.8vmin, 16px);
    white-space: normal; text-align: center;
    z-index: 4;
  }
  .rel {
    position: relative; /* anchor for the 44px hit area below */
    min-width: 22px; height: 22px; padding: 0 10px;
    display: inline-flex; align-items: center; justify-content: center; gap: 5px;
    border-radius: var(--r-pill);
    color: var(--ember-soft);
    font-size: 14px;
    background: none; border: none; padding: 0; cursor: pointer;
    box-shadow: 0 0 10px rgba(255, 179, 92, 0.4);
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
    padding: 14px 18px; border-radius: var(--r-pill);
    background: var(--glass); border: 1px solid var(--ember);
    z-index: 30; min-width: 240px;
  }
  .rel-h { margin: 0; font-size: 12px; text-align: center; }
  .icon-btn {
    margin-left: auto;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--glass);
    border: 1px solid var(--edge);
    color: var(--ink-dim);
    transition: color 0.2s ease, transform 0.2s var(--spring);
  }
  /* UX-9 (audit 2026-11-10): icon-only buttons forced glyph recognition in a dark room.
     A 9px label sits under the glyph — TV / sound state / end — so recognition is
     instant. Width grows to hold the label; still round. */
  .ib-lbl {
    position: absolute;
    bottom: 3px;
    font-size: 10px;
    line-height: 1;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: currentColor;
    opacity: 0.85;
  }
  .icon-btn { position: relative; width: auto; min-width: 44px; padding: 0 12px; gap: 0; display: inline-flex; flex-direction: column; justify-content: center; }
  .icon-btn:active { transform: scale(0.92); }
  .icon-btn.end { margin-left: 0; color: var(--ink-dim); }
  .icon-btn.end.armed { color: var(--ink); border-color: var(--edge-strong); }
  /* UX-2: the arm-to-confirm pill — same quiet-bar language as the retire undo */
  .end-confirm {
    display: flex; align-items: center; gap: 10px;
    padding: 8px 10px 8px 16px; border-radius: var(--r-pill);
    background: rgba(20, 16, 14, 0.94); border: 1px solid var(--edge-strong);
    backdrop-filter: blur(18px);
    font-size: clamp(13px, 1.8vmin, 15px); color: var(--ink);
    white-space: nowrap;
    flex: 1 1 100%;
    justify-content: center;
  }
  .end-confirm .end-yes {
    min-width: 48px; min-height: 40px; padding: 8px 14px;
    border-radius: var(--r-pill); background: var(--ember); color: #fff; font-weight: 600;
  }
  .end-confirm .end-no {
    min-width: 44px; height: 40px; padding: 0 14px; border-radius: var(--r-pill); color: var(--ink-dim);
    display: inline-flex; align-items: center; justify-content: center; gap: 6px; font-size: 13px;
  }
  /* S23 play-test defect 5 (2026-11-10): same class as defect 1, in GRID form. With
     place-items:center a grid item TALLER than its row is centred and overflows BOTH ends, so a
     long card (e.g. 'Body as the plate: lay a trail...') pushed its own header — the SPICE BOMB
     badge at top=3 and the INFERNO label behind the status bar. Measured on device.
     Two-part fix, because alignment alone cannot help content that is simply too tall:
       (a) safe centring: fall back to start when the item overflows;
       (b) let the card scroll internally instead of growing the row. */
  .cardzone { flex: 1; display: grid; place-items: safe center; min-height: 0; overflow: hidden; }
  .cardzone > :global(*) { max-height: 100%; }
  /* S23 play-test defect 3 (2026-11-10): quiet undo for the irreversible retire action.
     A modal would interrupt the moment (the wrong fix in this context); a 6s inline bar with a
     real Undo button catches the mis-tap without demanding a decision. Kept >=48dp so the
     recovery control is not itself hard to hit in the dark. */
  .undobar {
    position: fixed; left: 50%; transform: translateX(-50%);
    bottom: calc(96px + env(safe-area-inset-bottom));
    z-index: 40;
    display: flex; align-items: center; gap: 14px;
    padding: 12px 14px 12px 18px; border-radius: var(--r-pill);
    background: rgba(20, 16, 14, 0.94); border: 1px solid var(--edge-strong);
    backdrop-filter: blur(18px);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
    font-size: clamp(13px, 1.8vmin, 15px); color: var(--ink);
    max-width: min(92vw, 460px);
  }
  .undobtn {
    flex: 0 0 auto; min-height: 48px; padding: 0 18px; border-radius: var(--r-pill);
    background: var(--glass-strong); border: 1px solid var(--edge-strong);
    color: var(--ember-soft); font-weight: 700; font-size: inherit;
  }
  .undobtn:active { transform: scale(0.96); }
  /* UI audit 2026-12-10 #10: the three icon buttons each carried margin-left:auto, so on wide
     screens they split the free space three ways and scattered across the top edge like a broken
     toolbar. One right-anchored cluster owns the auto margin now; the buttons inside sit at gap. */
  .icon-cluster { display: inline-flex; align-items: center; gap: 8px; margin-left: auto; }
  .topbar .icon-btn { margin-left: 0; }
  /* #9 shipped as the pause-screen legend (.pause-legend) plus the existing aria/title: a visible
     caption in the topbar bought a wrap row at 390px and cost the card its speak budget. */
  /* #16: at the landing card the peak-end moment kept the whole scored chrome (tokens, skips).
     The warm ending is quiet: the economy steps out, pause/mute stay. */
  .topbar.landing-econ .tokens,
  .topbar.landing-econ .skips { display: none; }
  .gamefab:active { transform: scale(0.94); }
  .dock {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    /* MEASURED 2026-11-25 at 360px: the row needed 369px inside a 334px pill, so 'Soften' was
       clipped at left:-22 and 'End the night' at right:382 — the strip visibly ran off both edges.
       Gaps and padding come down, and the buttons below are tightened to fit the 360px device
       without dropping any control. No horizontal scrolling on a primary action bar. */
    gap: clamp(5px, 1.1vmin, 10px);
    padding: clamp(7px, 1.2vmin, 12px);
    border-radius: 999px;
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
    background: rgba(20, 16, 14, 0.96); border: 1px solid var(--edge-strong);
    backdrop-filter: blur(18px);
    z-index: 31; min-width: 210px; box-shadow: 0 12px 40px rgba(0, 0, 0, 0.45);
  }
  .more-sheet .btn { white-space: nowrap; width: 100%; }
  .more-sheet .icon-btn.end { margin: 0 auto; }
  .dock .icon-btn.more { font-size: 20px; line-height: 1; }
  .dock .icon-btn.more.open { color: var(--ink); border-color: var(--edge-strong); }
  /* S23 play-test defect 3, layout half (2026-11-10): 'Never again' sat 153px from 'Skip' at
     identical size, so thumb drift between two adjacent buttons could silently retire a card.
     The undo bar makes that recoverable; this makes it LESS LIKELY in the first place.
     Destructive actions get: extra separation (a real gap, not just the dock rhythm), a divider
     rule so the boundary is visible rather than inferred, and a muted resting weight so it does
     not read as a peer of Skip. Measured target: >= 1 finger-width of clear space to its left. */
  .dock .retire {
    margin-left: clamp(14px, 3.2vmin, 26px);
    position: relative;
    opacity: 0.72;
    font-weight: 500;
  }
  .dock .retire::before {
    content: '';
    position: absolute;
    left: calc(-1 * clamp(7px, 1.6vmin, 13px));
    top: 18%; bottom: 18%; width: 1px;
    background: var(--edge-strong);
  }
  .dock .retire:active,
  .dock .retire:focus-visible { opacity: 1; }
  .dock .btn { white-space: nowrap; font-size: clamp(12.5px, 1.7vmin, 16px); padding: 11px 14px; min-height: 48px; }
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
    .dock .btn-ghost { display: inline-flex; flex-direction: column; align-items: center; gap: 2px; padding: 7px 8px; min-width: 44px; }
    /* 2026-12-18 (pi-main): 9px/8px is below any readable floor - 10px is the compromise the
       card-fit gate can pay (the 12px ideal was withdrawn twice on card-fit before). */
    .dock .btn-ghost .lbl { font-size: 10px; line-height: 1.15; letter-spacing: 0.01em; }
    .dock .retire .lbl { font-size: 10px; }
    .dock .btn-primary { padding: 10px 14px; }
    /* the separation survives as a divider, not as 14px of dead space */
    .dock .retire { margin-left: 6px; }
    .dock .retire::before { left: -3px; }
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
  .btn.primary {
    background: linear-gradient(135deg, #ff7a3d, #ff5273); border-color: transparent;
    box-shadow: 0 10px 30px rgba(255, 90, 60, 0.3); color: #fff;
  }
  .btn.ghost {
    background: var(--glass); border: 1px solid var(--edge); color: var(--ink-dim);
    padding: 10px 18px; font-size: clamp(12px, 1.6vmin, 14px);
  }
  .handoff-card h2 { font-size: clamp(26px, 4.6vmin, 44px); }
  .handoff-card p { font-size: clamp(14px, 2vmin, 18px); line-height: 1.4; max-width: 40ch; }
</style>
