/**
 * Night lifecycle — extracted from App.svelte (#18 seam-3).
 *
 * Owns the start/resume/pass-the-phone state machine bodies verbatim;
 * App-owned scalars arrive via NightHost accessors, App-local helpers
 * (persistNight/countNow/lockScreen/unlockScreen/keep) via callbacks.
 * Lifecycle-owned UI state (ptp, privateCard, gateWord, gateEndArmed,
 * pendingSeeds) lives in the module $state below and is exposed read/write
 * as `state` for markup (safeword-gate input, private screen, SeedSetup) and
 * for restoreData resets. Since #467 the private deal, its seeds and the
 * safeword hold are reducer truth: nextPrivate/confirmGate/stayUnderGate/
 * gateEnd only dispatch. Invariants preserved: confirmGate sets the
 * App-local safeword BEFORE dispatch/persist; begin() silent path skips
 * START_NIGHT; resume() never renders a stored card publicly.
 */
import { draw, trackLove, loadNight, hasAdultDeck, DEFAULT_HEAT_CEILING, seedSeen, clearNight, loadDecksForMode, loadDecks, loadAllDecks, ALL_DECKS, DECKS as DECKS_MAP, probeKeepPlaying, cascadeBoostLoves, loadCustom } from '../game.svelte';
import { loadSeeds, clearSeeds, seedCardById, dueSeed, seedToCard, seedBoundaryTags, type Seed } from '../seeds';
import { NEGOTIATION_GATE, clampLevel, type Card } from '../schema';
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
  /** tonight's strike-out tags; restored on resume so a reload cannot erase them */
  strikeOut: string[];
  screen: string;
  count: number;
  card: Card | null;
  /** current card showing its softened variant (fix200 #62) */
  soft: boolean;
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
  const { dispatch, persistNight, lockScreen, unlockAudio, countNow } = host;
  const night = host.night;
  const persisted = host.persisted;
  void persisted;
  const st = $state({
    ptp: false,
    privateCard: null as Card | null,
    gateWord: '',
    gateEndArmed: false,
    pendingSeeds: loadSeeds(),
    ending: false,
    starting: false,
    startError: '',
  });

    type StartSnapshot = { mode: Mode; decks: DeckId[]; heatCeiling: HeatLevel; adultConsent: boolean; safeword: string; strikeOut: string[] };
    const snapshotStart = (): StartSnapshot => ({
      mode: host.mode, decks: [...host.decks], heatCeiling: host.heatCeiling,
      adultConsent: host.adultConsent, safeword: host.safeword, strikeOut: [...host.strikeOut],
    });
    const startUnchanged = (snap: StartSnapshot) =>
      host.mode === snap.mode && host.heatCeiling === snap.heatCeiling
      && host.adultConsent === snap.adultConsent && host.safeword === snap.safeword
      && host.decks.length === snap.decks.length && host.decks.every((d, i) => d === snap.decks[i])
      && host.strikeOut.length === snap.strikeOut.length && host.strikeOut.every((t, i) => t === snap.strikeOut[i]);
    /** Real drawable pool for a snapshot, checked AFTER decks load. */
    function startPoolHasCard(snap: StartSnapshot): boolean {
      const retired = new Set(persisted.retired);
      const struck = new Set([...snap.strikeOut, ...seedBoundaryTags(st.pendingSeeds)]);
      const eligible = (c: Card) => clampLevel(c.level) <= snap.heatCeiling && !retired.has(c.id)
        && !c.tags?.some((t) => struck.has(t));
      let focusCustom = false;
      try { focusCustom = localStorage.getItem('ember.focusCustom') === '1'; } catch { /* normal pool */ }
      // fix300 #5: draw() withholds level>=4 custom without the opt-in, so
      // such a card cannot prove the starting pool non-empty.
      if (loadCustom().some((c) => eligible(c) && (snap.adultConsent || clampLevel(c.level) < 4))) return true;
      if (focusCustom) return false;
      return snap.decks.some((id) => DECKS_MAP[id]?.cards.some(eligible));
    }

    async function onStartNight(validate?: () => boolean) {
      // Start race (P0): a double-tap spawned two loads/begins (seeds spent
      // twice), and edits during the deck load (consent unchecked, name
      // cleared, vibe switched) were silently carried into the night.
      // Snapshot at tap, revalidate after load, and clear NOTHING until
      // the start is proven good - a failed/changed start leaves any
      // resumable night exactly as it was.
      if (st.starting) return;
      const snap = snapshotStart();
      st.starting = true;
      st.startError = '';
      try {
        // Deck preload (bundle slice B): draw() is sync over LOADED decks only.
        await loadDecksForMode(snap.mode);
        await loadDecks(snap.decks);
        try { if (localStorage.getItem('ember.focusCustom') === '1') await loadAllDecks(); } catch { /* blocked storage: night starts normally */ }
        if (!startUnchanged(snap) || (validate && !validate())) {
          st.startError = 'Setup changed while loading — check it and tap Start again.';
          return;
        }
        if (!startPoolHasCard(snap)) {
          st.startError = 'No cards at this heat — raise the ceiling or pick another deck.';
          return;
        }
        countNow((s) => recordSessionStart(Date.now(), recordNightStart(Date.now(), s)));
        clearNight();
        begin(false, snap);
      } catch {
        st.startError = 'Could not load the decks — your saved night is untouched. Try again.';
      } finally {
        st.starting = false;
      }
    }

    function begin(silent = false, snap?: StartSnapshot) {
      // A fresh night supersedes any pending resume renewal (fix300 #9:
      // the flag now survives vibe/deck taps, so it must clear here or a
      // later resume would capture unrelated setup edits as renewal edits).
      host.resumeConsentPending = false;
      unlockAudio();
      void lockScreen();
      const nextSeeds = st.pendingSeeds.map((seed) => ({ ...seed }));
      let nextSeen: string[] = [];
      // Test/journey hook: ember.focusCustom=1 seeds seen[] with every base card so only
      // custom cards draw. The reducer receives the final seen set; normal nights start empty.
      try {
        if (localStorage.getItem('ember.focusCustom') === '1') {
          nextSeen = ALL_DECKS.flatMap((deck) => DECKS_MAP[deck]?.cards.map((card: { id: string }) => card.id) ?? []);
        }
      } catch { /* benign: focus-custom flag read failure — night starts normally below */ }
      // Seeds are erased only AFTER the night carrying them is persisted
      // (#34): clearing ember.seeds first meant a quota failure or app death
      // between here and START_NIGHT's persist lost the wishes from both
      // stores. The clear happens below, once the stored night proves it
      // holds them.
      seedSeen([]);
      if (nextSeen.length) seedSeen(nextSeen);
      // Cascade carry: read the record ONCE at night start; promoted anchors
      // (categories split 2+ times) lean the first deal via START_NIGHT boost.
      // A preference, never a gate: any storage failure starts the night plain.
      let cascadeBoost: string[] = [];
      if (!silent) {
        try {
          cascadeBoost = cascadeBoostLoves(JSON.parse(localStorage.getItem('ember:cascade:record') || 'null'));
        } catch { /* benign: corrupt/private storage — no boost, night starts normally */ }
      }
      // Local UI resets stay in the lifecycle; night initialization is owned by START_NIGHT.
      st.ptp = false;
      st.privateCard = null;
      st.gateWord = '';
      st.gateEndArmed = false;
      // A silent begin (pass-the-phone) deals no public card: the previous
      // night's card/soft/landing must not persist into the fresh night
      // (persistNight copies them over the reducer's reset).
      host.card = null;
      host.soft = false;
      host.landing = false;
      dispatch({
        type: 'START_NIGHT',
        silent,
        mode: snap?.mode ?? host.mode,
        decks: snap ? [...snap.decks] : [...host.decks],
        heatCeiling: snap?.heatCeiling ?? host.heatCeiling,
        adultConsent: snap?.adultConsent ?? host.adultConsent,
        safeword: snap?.safeword ?? host.safeword,
        strikeOut: [...new Set([...(snap ? snap.strikeOut : host.strikeOut), ...seedBoundaryTags(nextSeeds)])],
        seeds: nextSeeds,
        seen: nextSeen,
        boost: cascadeBoost.length ? cascadeBoost : undefined,
      });
      if (nextSeeds.length && silent) {
        // fix300 #31: a silent begin (Wheel/Shoot opening a night) is a
        // count-0 ghost — sanitizeNight drops it on reload, so erasing the
        // planted seeds here lost the wishes if the couple skipped/exited
        // before a card dealt. They stay planted until persistNight sees
        // a real (count>0) night carrying them and clears them there.
      } else if (nextSeeds.length) {
        // dispatch persisted the night (planWrites); verify the stored copy
        // really carries the seeds before erasing their pre-night home. On
        // any doubt keep them planted — a replanted wish next night beats a
        // wish lost from both stores.
        let stored = false;
        try {
          const raw = localStorage.getItem('ember.night');
          const parsed = raw ? JSON.parse(raw) as { seeds?: { who?: string; wish?: string }[] } : null;
          stored = Array.isArray(parsed?.seeds)
            && parsed.seeds.length === nextSeeds.length
            && nextSeeds.every((seed) => parsed.seeds!.some((x) => x.who === seed.who && x.wish === seed.wish));
        } catch { stored = false; }
        if (stored) {
          clearSeeds();
          st.pendingSeeds = [];
        }
      } else if (!silent) {
        st.pendingSeeds = [];
      }
    }

    // ---- pass-the-phone flow ----
    /** fix200 #71: setup PTP gets the same drawable-pool check as a normal
     *  start — extreme at ceiling 6 used to clear the saved night, deal
     *  nothing, and phantom-deal the warm landing. Call AFTER decks load,
     *  BEFORE clearing/beginning; sets the setup error when the pool is dry. */
    function ptpStartPoolOk(): boolean {
      if (startPoolHasCard(snapshotStart())) return true;
      st.startError = 'No cards at this heat — raise the ceiling or pick another deck.';
      return false;
    }
    function startPtp() {
      st.ptp = true;
      nextPrivate(); // first private card goes to the turn holder (a) directly — no public draw first
    }

    // The private deal, its seed handling and the safeword hold are reducer
    // truth (#467): this only dispatches. PTP_NEXT deals the card or holds it.
    function nextPrivate() {
      dispatch({ type: 'PTP_NEXT' });
    }

    function confirmGate() {
      const word = st.gateWord.trim();
      if (!word) return;
      st.gateEndArmed = false;
      // Set the App-local word BEFORE dispatch/persist: persistNight copies it
      // into night.safeword, and dispatch's own persist must not revert it.
      host.safeword = word;
      dispatch({ type: 'SET_SAFEWORD', word });
      st.gateWord = '';
    }

    function stayUnderGate() {
      st.gateEndArmed = false;
      // fix300 #3: stay-under only lowers — never raise a low ceiling to 6.
      host.heatCeiling = Math.min(host.heatCeiling, 6) as HeatLevel;
      dispatch({ type: 'GATE_STAY_UNDER' });
    }

    function gateEnd() {
      if (!st.gateEndArmed) { st.gateEndArmed = true; return; }
      st.gateEndArmed = false;
      if (night.gatedFrom === 'ptp') {
        // Private gate: abandon back to setup (the night was cleared at PTP
        // entry; nothing was persisted past it). The reducer drops the hold.
        dispatch({ type: 'GATE_ABANDON' });
        st.gateWord = '';
        st.ptp = false;
        st.privateCard = null;
        clearNight();
        // Overflow: the saved night is gone, so the Resume button must go
        // with it — it stayed on setup as a stale, dead tap.
        host.resumeAvailable = null;
        host.screen = 'setup';
        return;
      }
      end();
    }

    function privateDone() {
      // the private card has been read; the phone passes; the other player gets theirs
      st.privateCard = null;
      // PTP_DONE is reducer truth: flips the turn, keeps cardId pointing at the last
      // dealt card so an interruption here resumes into the handoff, and moves the
      // screen to handoff (no direct night mutation here).
      dispatch({ type: 'PTP_DONE' });
      persistNight();
    }

    function handoffDone() {
      if (!st.ptp) { host.screen = 'setup'; return; }
      // Double-tap race (#80): the first tap deals the private card and
      // leaves the handoff screen; a second tap landing after it must not
      // deal (and burn) another private card over the first.
      if (host.screen !== 'handoff') return;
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
      // fix200 #6: while resume-consent renewal is pending, Setup's safety
      // rails (safeword / heat ceiling / strike-outs) are editable — those
      // edits are the couple tightening boundaries before re-entering. The
      // second resume() tap used to overwrite all three from the stored
      // night, silently discarding the edits. Capture them before any
      // stored-value assignment and re-apply them below.
      const renewalEdits = host.resumeConsentPending
        ? { safeword: host.safeword, heatCeiling: host.heatCeiling, strikeOut: [...host.strikeOut] }
        : null;
      // Adult nights written before the consent field (or with an explicit false) must
      // renew mutual opt-in before any adult card is rendered again.
      if (hasAdultDeck(savedDecks) && !n.adultConsent) {
        host.mode = n.mode;
        host.decks = savedDecks;
        // fix300 #9: while renewal is pending, the couple's boundary edits
        // are theirs — a resume tap without the consent tick (or after a
        // vibe/deck chip cleared the tick) must not overwrite them with
        // the stored values. First entry seeds from the saved night.
        if (!renewalEdits) {
          host.safeword = n.safeword || '';
          host.heatCeiling = n.heatCeiling ?? DEFAULT_HEAT_CEILING;
          host.strikeOut = [...(n.strikeOut ?? [])];
        }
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
      try {
        await loadDecks(savedDecks);
      } catch {
        // fix300 #36: a failed deck chunk used to reject out of resume()
        // as a silent dead tap. Surface it on setup; the saved night is
        // untouched and Resume can be tapped again.
        st.startError = 'Could not load the decks — your saved night is untouched. Try again.';
        host.screen = 'setup';
        return;
      }
      unlockAudio();
      void lockScreen();
      host.mode = n.mode;
      host.decks = savedDecks;
      host.safeword = n.safeword || '';
      host.heatCeiling = n.heatCeiling ?? DEFAULT_HEAT_CEILING;
      // loadNight sanitizes a missing consent field to false (never undefined), so
      // `n.adultConsent ?? host.adultConsent` clobbered a just-renewed consent back
      // to false and persistNight() wrote that false — the couple was re-asked on
      // every reload. Renewed consent (pending + checked) wins over the stored false.
      host.adultConsent = n.adultConsent === true || (host.resumeConsentPending === true && host.adultConsent);
      host.resumeConsentPending = false;
      night.heatCeiling = host.heatCeiling;
      night.adultConsent = host.adultConsent;
      night.timeRemaining = n.timeRemaining;
      night.safeword = n.safeword || '';
      night.gatedCard = n.gatedCard ?? null;
      night.gatedFrom = n.gatedFrom ?? null;
      night.seeds = n.seeds ?? [];
      night.softenNext = n.softenNext;
      night.soft = n.soft ?? false;
      // fix200 #63: restore the dealt-card bookkeeping BEFORE dispatch —
      // dispatch persists, and persistNight with a null public card erased
      // the stored cardId before the lookup below ever ran.
      night.cardId = n.cardId;
      // Unread private card: persistNight copies the whole night, so the
      // flag must be restored or the resume write itself erases it and
      // the handoff tap burns the card it was meant to re-show.
      night.ptpPending = n.ptpPending ?? false;
      night.seen = n.seen || [];
      night.loveCounts = n.loveCounts || {};
      night.drawIndex = n.drawIndex || 0;
      night.lastBombIndex = n.lastBombIndex ?? -99;
      night.outcomes = n.outcomes;
      night.keeper = n.keeper ?? null;
      night.awardsDealt = n.awardsDealt ?? 0;
      night.pendingAward = n.pendingAward ?? false;
      // fix300 #35: adopt the stored revision so this tab's writes are the
      // live ones (and a stale tab's are refused by saveNight).
      night.rev = n.rev;
      night.lastAwardCardId = n.lastAwardCardId;
      night.lastType = n.lastType;
      night.lastLevel = n.lastLevel;
      night.typeRun = n.typeRun;
      host.skips = n.skips;
      host.count = n.count;
      // Strike-outs are persisted on the night; without this the next persistNight()
      // copied App's empty array over them and a resume silently un-struck them.
      host.strikeOut = n.strikeOut ?? [];
      night.strikeOut = n.strikeOut ?? [];
      if (renewalEdits) {
        host.safeword = renewalEdits.safeword;
        host.heatCeiling = renewalEdits.heatCeiling;
        host.strikeOut = [...renewalEdits.strikeOut];
        night.safeword = renewalEdits.safeword;
        night.heatCeiling = renewalEdits.heatCeiling;
        night.strikeOut = [...renewalEdits.strikeOut];
      }
      host.landing = n.landing || false;
      // Resolve the current card before any persist can touch cardId. A dealt
      // seed is not in any deck — rebuild it from the night's own seeds.
      // Pass-the-phone never renders the stored card publicly, and a gated
      // hold renders the held card, so only the plain resume path sets it.
      const resumedCard = (!n.ptp && !(n.gatedCard && n.gatedFrom !== 'ptp'))
        ? (seedCardById(n.cardId ?? '', n.seeds) ?? host.lookupCard(n.cardId ?? ''))
        : null;
      host.card = resumedCard;
      host.soft = !!resumedCard && n.soft === true && !!resumedCard.soften;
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
        host.card = null;
        host.soft = false;
        seedSeen(night.seen);
        host.count = n.count;
        host.screen = 'handoff';
        persistNight();
        return;
      }
      // Resumed safeword gate (#24): a gated FIRST card has no cardId yet, so
      // the lookup below found nothing, host.next() no-opped behind the gate,
      // and the prompt sat over setup with a dead "End the night instead".
      // Land on the play screen holding the gated card exactly as the live
      // hold does — the prompt renders instead of its text, and END /
      // stay-under / set-safeword all work from there.
      if (n.gatedCard && n.gatedFrom !== 'ptp') {
        seedSeen(night.seen); // the held card is not seen until released (#70)
        host.card = n.gatedCard;
        host.screen = 'play';
        persistNight();
        return;
      }
      host.card = resumedCard;
      // #4 (round-2 reviewer finding): a resumed LANDING must keep its escape button. host.keepPlaying
      // is mirrored from dispatch results only, and RESUME rebuilds the play screen outside the
      // reducer's endNight probe — without this line a resumed night's landing is the one-way
      // door again. Same single-source probe the reducer uses.
      host.keepPlaying = host.landing && host.card
        ? probeKeepPlaying(host.mode, host.decks, persisted.retired, night, host.card, persisted.custom ?? [])
        : false;
      if (host.card) {
        seedSeen(host.card.id ? [...night.seen, host.card.id] : night.seen);
        countNow((s) => recordCardSeen(host.count, s));
        host.screen = 'play';
        persistNight();
      } else {
        // fix200 #63: the saved card no longer resolves. host.next() no-opped
        // here (NEXT needs the play screen; resume sits on setup) and the
        // night dead-ended with its cardId already erased. Deal a
        // replacement into the same slot instead.
        seedSeen(night.seen);
        dispatch({ type: 'RESUME_DEAL' });
        if (host.screen !== 'play') {
          // Pool truly dry: the reducer landed/celebrated; nothing to resume.
          host.resumeAvailable = null;
        }
      }
    }

    async function end() {
      // Double-tap race (#80): end() awaits a deck load before dispatching,
      // so two taps both dispatched END — the second skipped the warm
      // landing the first had just dealt. One in-flight end at a time; a
      // later, separate tap from the landing still finishes the night.
      if (st.ending) return;
      st.ending = true;
      try {
      // Warm landing draws ONLY from spark+closer (game.svelte drawWarmLanding base).
      // Those host.decks used to be resident via Setup's mount loadAllDecks; since the
      // offline-prefetch slice they load on selection intent only, so an inferno/
      // extreme night can reach END with the landing base absent — drawWarmLanding
      // then returns null and the night skips the landing straight to celebration.
      // Ensure the base is resident first (no-op when already loaded).
      // END must never be dead: a failed deck chunk (or a cached rejected load) used
      // to reject here BEFORE dispatch, so the button did nothing at all (audit
      // 2026-12-22 #3). The warm landing is a nicety; ending is not.
      try { await loadDecks(['spark', 'closer']); } catch { /* end without the landing card */ }
      dispatch({ type: 'END' });
      // fix300 #32: finish side-effects (book, counters, resume-clear,
      // wake-lock) live in App's dispatch celebrate transition, so EVERY
      // path into Celebration — exhaustion NEXT, closing ritual, award,
      // wheel, release spend — books the night exactly once, not only
      // this END path.
      swell();
      } finally {
        st.ending = false;
      }
    }

  return {
    state: st,
    onStartNight,
    begin,
    ptpStartPoolOk,
    startPtp,
    nextPrivate,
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
