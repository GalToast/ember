/**
 * Night lifecycle — extracted from App.svelte (#18 seam-3).
 *
 * Owns the start/resume/pass-the-phone state machine bodies verbatim;
 * App-owned scalars arrive via NightHost accessors, App-local helpers
 * (persistNight/countNow/lockScreen/unlockScreen/keep) via callbacks.
 * Lifecycle-owned state (ptp, privateCard, gatePrivate, gateWord,
 * gateEndArmed, pendingSeeds) lives in the module $state below and is
 * exposed read/write as `state` for markup (safeword-gate input,
 * private screen, SeedSetup) and for restoreData resets. Invariants
 * preserved from the originals: confirmGate sets the App-local
 * safeword BEFORE dispatch/persist; begin() silent path skips
 * START_NIGHT; finishPrivate counts before recordCardSeen;
 * resume() never renders a stored card publicly.
 */
import { draw, trackLove, loadNight, hasAdultDeck, DEFAULT_HEAT_CEILING, seedSeen, clearNight, loadDecksForMode, loadDecks, loadAllDecks, ALL_DECKS, DECKS as DECKS_MAP, probeKeepPlaying } from '../game.svelte';
import { loadSeeds, clearSeeds, seedCardById, type Seed } from '../seeds';
import { NEGOTIATION_GATE, type Card } from '../schema';
import { swell } from '../audio.svelte';
import { recordCardSeen, recordNightStart, recordSessionStart } from '../instrument/session-counters';
import type { Event } from '../machine';
import type { Mode, NightState, Persisted, DeckId } from '../game.svelte';
import type { HeatLevel } from '../schema';
import type { State as CountersState } from '../instrument/session-counters';

export interface NightHost {
  mode: Mode;
  decks: DeckId[];
  heatCeiling: HeatLevel;
  adultConsent: boolean;
  safeword: string;
  screen: string;
  count: number;
  card: Card | null;
  landing: boolean;
  skips: number;
  resumeAvailable: NightState | null;
  resumeConsentPending: boolean | undefined;
  night: NightState;
  persisted: Persisted;
  dispatch: (e: Event) => void;
  persistNight: () => void;
  lockScreen: () => Promise<void>;
  unlockScreen: () => Promise<void>;
  unlockAudio: () => void;
  countNow: (fn: (s: CountersState) => CountersState) => void;
  keep: (kind: 'night' | 'game' | 'life', title: string, counts: { [k: string]: number }) => void;
  lookupCard: (id: string) => Card | null;
  commanding: 'a' | 'b' | null;
  keepPlaying: boolean;
  next: () => void;
}

export function createNightLifecycle(host: NightHost) {
  const { dispatch, persistNight, lockScreen, unlockScreen, unlockAudio, countNow, keep } = host;
  const night = host.night;
  const persisted = host.persisted;
  void persisted;
  const st = $state({
    ptp: false,
    privateCard: null as Card | null,
    gatePrivate: null as Card | null,
    gateWord: '',
    gateEndArmed: false,
    pendingSeeds: loadSeeds(),
  });

    async function onStartNight() {
      // Deck preload (bundle slice B): draw() is sync over LOADED host.decks only.
      await loadDecksForMode(host.mode);
      await loadDecks(host.decks);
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
      night.mode = host.mode;
      night.decks = [...host.decks];
      night.heatCeiling = host.heatCeiling;
      night.adultConsent = host.adultConsent;
      // The reducer gate reads night.safeword — the Setup field writes the App
      // local, so begin() must copy it in before START_NIGHT draws.
      night.safeword = host.safeword;
      night.timeRemaining = undefined;
      night.softenNext = false;
      night.tokens = { a: 3, b: 3 };
      night.turn = 'a';
      // release starts with player b: the first advance flips turn to 'b' after dealing to
      // the a-player... actually the deal lands on whoever's turn it WAS; release should start
      // with the player who holds the FIRST host.card = 'a' (turn before the flip). After advance()
      // turn becomes 'b' (next dealer) while release.holder stays 'a' — matching the card in play.
      night.release = { holder: 'b', state: 'held' }; // starts with the NEXT dealer; gift/keep shows on their turn
      st.ptp = false;
      st.privateCard = null;
      // Carry the planted seeds into the night. They are the only part of the night
      // written by the couple rather than dealt to them, so they survive begin()
      // and are cleared from pre-night storage the moment the night owns them.
      night.gatedCard = null;
      st.gatePrivate = null;
      st.gateWord = '';
      st.gateEndArmed = false;
      night.seeds = st.pendingSeeds.map((s) => ({ ...s }));
      clearSeeds();
      st.pendingSeeds = [];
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
    function startPtp() {
      st.ptp = true;
      nextPrivate(); // first private card goes to the turn holder (a) directly — no public draw first
    }

    function nextPrivate() {
      const c = draw(host.mode, host.decks, persisted.retired, night, undefined);
      if (!c) { end(); return; }
      // Safeword gate (P0) for the private path — same rule as the reducer-held
      // night card: a level>=7 private card cannot deal until the word is set.
      // Held in st.gatePrivate (never persisted as cardId, never rendered) until then.
      if (c.level >= NEGOTIATION_GATE && !host.safeword.trim()) {
        st.gatePrivate = c;
        st.gateWord = '';
        st.gateEndArmed = false;
        return;
      }
      finishPrivate(c);
    }

    function finishPrivate(c: Card) {
      st.privateCard = c;
      host.count += 1;
      countNow((s) => recordCardSeen(host.count, s));
      night.drawIndex += 1;
      night.seen = [...night.seen, c.id];
      trackLove(night, c);
      night.cardId = c.id;
      persistNight();
      host.screen = 'private';
    }

    function confirmGate() {
      const word = st.gateWord.trim();
      if (!word) return;
      st.gateEndArmed = false;
      // Set the App-local word BEFORE dispatch/persist: persistNight copies it
      // into night.safeword, and dispatch's own persist must not revert it.
      host.safeword = word;
      if (st.gatePrivate) {
        const held = st.gatePrivate;
        st.gatePrivate = null;
        night.safeword = word;
        persistNight();
        finishPrivate(held);
        st.gateWord = '';
        return;
      }
      dispatch({ type: 'SET_SAFEWORD', word });
      st.gateWord = '';
    }

    function stayUnderGate() {
      st.gateEndArmed = false;
      if (st.gatePrivate) {
        // Private path equivalent: lower the ceiling locally + on the night,
        // persist, then re-draw — draw() filters by ceiling, so the held
        // level>=7 card cannot reappear; an empty pool ends via nextPrivate's own path.
        st.gatePrivate = null;
        st.gateWord = '';
        host.heatCeiling = 6;
        night.heatCeiling = 6;
        persistNight();
        nextPrivate();
        return;
      }
      dispatch({ type: 'GATE_STAY_UNDER' });
    }

    function gateEnd() {
      if (!st.gateEndArmed) { st.gateEndArmed = true; return; }
      st.gateEndArmed = false;
      if (st.gatePrivate) {
        // Private gate from setup never dealt anything: abandon back to setup
        // (the night was cleared at st.ptp entry; nothing was persisted past it).
        st.gatePrivate = null;
        st.gateWord = '';
        st.ptp = false;
        st.privateCard = null;
        clearNight();
        host.screen = 'setup';
        return;
      }
      end();
    }

    function privateDone() {
      // the private card has been read; the phone passes; the other player gets theirs
      st.privateCard = null;
      night.turn = night.turn === 'a' ? 'b' : 'a';
      // keep cardId pointing at the last dealt card so an interruption here resumes into the handoff
      persistNight();
      host.screen = 'handoff';
    }

    function handoffDone() {
      if (!st.ptp) { host.screen = 'setup'; return; }
      nextPrivate();
    }

    function endPtp() {
      // leaving pass-the-phone: back to normal play (tokens/skips/skips carry over)
      st.ptp = false;
      st.privateCard = null;
      end();
    }

    async function resume() {
      const n = loadNight();
      if (!n) return;
      const savedDecks = n.decks?.length ? [...n.decks] : host.decks;
      // Adult nights written before the consent field (or with an explicit false) must
      // renew mutual opt-in before any adult card is rendered again.
      if (hasAdultDeck(savedDecks) && !n.adultConsent) {
        host.mode = n.mode;
        host.decks = savedDecks;
        host.safeword = n.safeword || '';
        host.heatCeiling = n.heatCeiling ?? DEFAULT_HEAT_CEILING;
        if (!host.resumeConsentPending || !host.adultConsent) {
          host.resumeConsentPending = true;
          host.adultConsent = false;
          host.resumeAvailable = n;
          host.screen = 'setup';
          return;
        }
        host.adultConsent = true;
      } else {
        host.resumeConsentPending = false;
      }
      await loadDecks(savedDecks);
      unlockAudio();
      lockScreen();
      host.mode = n.mode;
      host.decks = savedDecks;
      host.safeword = n.safeword || '';
      host.heatCeiling = n.heatCeiling ?? DEFAULT_HEAT_CEILING;
      host.adultConsent = n.adultConsent ?? host.adultConsent;
      night.heatCeiling = host.heatCeiling;
      night.adultConsent = host.adultConsent;
      night.timeRemaining = n.timeRemaining;
      night.safeword = n.safeword || '';
      night.gatedCard = n.gatedCard ?? null;
      night.softenNext = n.softenNext;
      host.skips = n.skips;
      host.count = n.count;
      host.landing = n.landing || false;
      dispatch({
        type: 'RESUME',
        tokens: n.tokens ?? { a: 3, b: 3 },
        turn: n.turn ?? 'a',
        release: n.release ?? { holder: 'a', state: 'held' },
      });
      host.commanding = null;
      // pass-the-phone resume: NEVER render the stored card publicly (privacy).
      // Mid-handoff (st.ptp=true): go to the handoff screen. Mid-private-card: re-deal a fresh
      // private card for the turn holder (the old one stays seen — no reuse, no leak).
      if (n.ptp) {
        st.ptp = true;
        st.privateCard = null;
        night.seen = n.seen || [];
        night.loveCounts = n.loveCounts || {};
        night.drawIndex = n.drawIndex || 0;
        night.lastBombIndex = n.lastBombIndex ?? -99;
        seedSeen(night.seen);
        host.count = n.count;
        host.screen = 'handoff';
        persistNight();
        return;
      }
      const deckId = n.cardId?.split('-')[0] as DeckId;
      // A dealt seed is not in any deck — rebuild it from the night's own seeds,
      // or a resumed night would silently step over the card the couple was on.
      host.card = seedCardById(n.cardId ?? '', n.seeds) ?? host.lookupCard(n.cardId ?? '');
      // #4 (round-2 reviewer finding): a resumed LANDING must keep its escape button. host.keepPlaying
      // is mirrored from dispatch results only, and RESUME rebuilds the play screen outside the
      // reducer's endNight probe — without this line a resumed night's landing is the one-way
      // door again. Same single-source probe the reducer uses.
      host.keepPlaying = host.landing && host.card
        ? probeKeepPlaying(host.mode, host.decks, persisted.retired, night, host.card, persisted.custom ?? [])
        : false;
      if (host.card) {
        night.seen = n.seen || [];
        night.loveCounts = n.loveCounts || {};
        night.drawIndex = n.drawIndex || 0;
        night.lastBombIndex = n.lastBombIndex ?? -99;
        seedSeen(host.card.id ? [...night.seen, host.card.id] : night.seen);
        countNow((s) => recordCardSeen(host.count, s));
        host.screen = 'play';
        persistNight();
      } else {
        host.next();
      }
    }

    async function end() {
      // Warm landing draws ONLY from spark+closer (game.svelte drawWarmLanding base).
      // Those host.decks used to be resident via Setup's mount loadAllDecks; since the
      // offline-prefetch slice they load on selection intent only, so an inferno/
      // extreme night can reach END with the landing base absent — drawWarmLanding
      // then returns null and the night skips the landing straight to celebration.
      // Ensure the base is resident first (no-op when already loaded).
      await loadDecks(['spark', 'closer']);
      dispatch({ type: 'END' });
      keep('night', 'A night of cards', { cards: host.count });
      unlockScreen();
      swell();
    }

  return {
    state: st,
    onStartNight,
    begin,
    startPtp,
    nextPrivate,
    finishPrivate,
    confirmGate,
    stayUnderGate,
    gateEnd,
    privateDone,
    handoffDone,
    endPtp,
    resume,
    end,
  };
}
