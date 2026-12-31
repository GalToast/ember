/**
 * Ember state-machine reducer — Phase 2 of the refactor.
 *
 * Pure transition function: (State, Event) -> State.
 * Every screen transition flows through here so invalid states are
 * impossible by construction and every transition is testable.
 *
 * Phase 2 scope: the play-screen transitions (START, NEXT, SKIP, SOFTEN,
 * RETIRE, END). The remaining screens (browse, custom, handoff, private)
 * stay in App.svelte until Phase 3.
 */

import type { Card, DeckId } from './schema';
import { ADULT_GATE, NEGOTIATION_GATE } from './schema';
import type { NightState, Mode } from './game.svelte';
import { draw, drawWarmLanding, probeKeepPlaying, save, saveNight, clearNight, trackLove, markSeen, seedSeen, load, loadNight, decksForMode, hasAdultDeck, noteOutcome, computeOutcomesTop, recentIds, DEFAULT_HEAT_CEILING, DECKS } from './game.svelte';
export { loadAllDecks, cardWeight, deckWeight, draw } from './game.svelte'; // bundle slice B: tests preload decks through the reducer bundle
import type { State, Screen, Event, Turn, Tokens, ReleaseState } from './machine';
import { dueSeeds, seedToCard, seedStruck, seedCardById, type Seed } from './seeds';
import { makeRound, ANCHOR_ID } from './closer';
import { firstNightDrawOpts, isFirstNight } from './first-night';
import { WHEEL_SEGMENTS, WHEEL_MAX_DECLINES, eligibleSegments, pickSegment, poolAvailability } from './wheel';
import type { WheelSegment } from './wheel';

// ---- Transition helpers ----

function playScreen(card: Card, soft: boolean, landing: boolean, keepPlaying = false): Screen {
  return { type: 'play', card, soft, landing, keepPlaying };
}

/**
 * What a wheel segment asks the draw for. The promise and the draw live in the same
 * place: a segment can never ask for more than the pool rules allow, and the copy the
 * couple reads (WHEEL_PROMISE) says exactly this.
 */
function wheelDrawOpts(
  seg: WheelSegment,
  state: State,
  types?: string[],
): { types?: string[]; minLevel?: number; decks?: DeckId[] } {
  // Mystery: anything but the kind that came last.
  const mystery =
    seg.id === 'H12'
      ? (['truth', 'dare', 'challenge', 'ice', 'topic'] as string[]).filter(
          (t) => t !== state.night.lastType,
        )
      : undefined;
  return {
    types: types ?? seg.types ?? mystery,
    // Golden: the hottest cards this couple has agreed to.
    minLevel: seg.id === 'H13' ? state.night.heatCeiling ?? 6 : seg.minLevel,
    // After Dark draws only from adult decks the couple explicitly selected.
    decks: seg.decks
      ? (seg.decks.filter((d) => state.night.decks.includes(d as DeckId)) as DeckId[])
      : undefined,
  };
}

/**
 * May this seed deal as the next card? (#7) A seed is a dealt card, so every
 * constraint a draw obeys binds it: the ceiling (seed cards rate 2-6 from the wish text),
 * strike-outs named in the wish, retirement/seen, and the wheel/first-night
 * opts asking for a specific kind/deck/level. And it arrives as the
 * PARTNER's card — never its author's. A seed that cannot deal now stays
 * due (dueSeeds) and a normal card deals instead; it is deferred, not lost,
 * and never dealt past a boundary to keep its slot.
 */
function seedDealable(
  seed: Seed,
  state: State,
  nextCardNumber: number,
  recipient: 'a' | 'b',
  opts?: { types?: string[]; minLevel?: number; decks?: DeckId[] },
): boolean {
  const seeded = seedToCard(seed, nextCardNumber);
  if (seed.who === recipient) return false;
  if (seeded.level > (state.night.heatCeiling ?? DEFAULT_HEAT_CEILING)) return false;
  // fix300 #4: an explicit wish (rated >= ADULT_GATE from its text) needs
  // tonight's adult opt-in, exactly like a level>=4 custom card (#5).
  if (seeded.level >= ADULT_GATE && !state.night.adultConsent) return false;
  if (seedStruck(seed, state.night.strikeOut)) return false;
  if (state.persisted.retired.includes(seeded.id)) return false;
  if (state.night.seen.includes(seeded.id)) return false;
  if (opts?.types?.length && !opts.types.includes(seeded.type)) return false;
  if (opts?.minLevel !== undefined && seeded.level < opts.minLevel) return false;
  if (opts?.decks && !opts.decks.includes(seeded.deck)) return false;
  return true;
}

/**
 * Overflow: a SILENT begin (pass-the-phone / wheel / shoot opening the
 * night) bypassed the first-night ceiling pin — only START_NIGHT's own
 * first deal got it, so a first night opened any other way dealt a plain
 * (possibly level-1) opener. The pin belongs to the first DEAL, wherever
 * it comes from: drawIndex 0, no explicit kind/level/deck ask of its own.
 */
function firstDealOpts(state: State, opts?: { types?: string[]; minLevel?: number; decks?: DeckId[] }): { minLevel: number } | undefined {
  if (state.night.drawIndex !== 0 || opts?.minLevel !== undefined || opts?.types?.length || opts?.decks) return undefined;
  if (!isFirstNight(state.persisted)) return undefined;
  const cards = (state.night.decks ?? []).flatMap((id) => DECKS[id]?.cards ?? []);
  return firstNightDrawOpts(cards, state.night.heatCeiling ?? DEFAULT_HEAT_CEILING, {
    struck: state.night.strikeOut ?? [],
    retired: state.persisted.retired,
    seen: [...(state.night.seen ?? []), ...recentIds()],
  });
}

function advanceNight(state: State, except?: Card, opts?: { types?: string[]; minLevel?: number; decks?: DeckId[]; boost?: string[]; excludeSeeds?: boolean; strict?: boolean }): State {
  const pin = firstDealOpts(state, opts);
  if (pin) opts = { ...opts, ...pin };
  // ---- seeded authorship (see lib/seeds.ts) ----
  // On/after its card number a seed REPLACES the normal draw — when it may
  // deal (seedDealable). It is dealt in the same shape as any other card and
  // carries no author badge — the finale names the author, which is the
  // whole point. The recipient of this deal is the current turn holder
  // (the flip below hands the NEXT card to the other player).
  const nextCardNumber = state.night.drawIndex + 1;
  // fix300 #40: a request token (COMMAND) must not be spent framing a seed
  // wish as the request — the seed stays due for the next ordinary deal.
  const seed = opts?.excludeSeeds ? undefined : dueSeeds(state.night.seeds, nextCardNumber)
    .find((s) => seedDealable(s, state, nextCardNumber, state.night.turn, opts));
  if (seed) {
    const seeded = seedToCard(seed, nextCardNumber);
    const seeds = (state.night.seeds ?? []).map((s) =>
      s === seed ? { ...s, at: nextCardNumber, cardId: seeded.id } : s,
    );
    const night: NightState = {
      ...state.night,
      seeds,
      drawIndex: nextCardNumber,
      seen: state.night.seen.includes(seeded.id) ? state.night.seen : [...state.night.seen, seeded.id],
      cardId: seeded.id,
      turn: state.night.turn === 'a' ? 'b' : 'a',
      softenNext: false,
      soft: (state.night.softenNext ?? false) && !!seeded.soften,
      timeRemaining: (state.night.softenNext ?? false) && seeded.soften ? undefined : seeded.timebox,
      loveCounts: { ...state.night.loveCounts },
    };
    trackLove(night, seeded); // owns lastType/typeRun (#76)
    markSeen(seeded.id);
    return { ...state, screen: playScreen(seeded, night.soft ?? false, false), night };
  }

  // fix200 #65: a deck-filtered draw (wheel After Dark) excludes custom.
  const drawOpts = { ...opts, excludeCustom: !!opts?.decks };
  let c = draw(
    state.night.mode,
    opts?.decks ?? state.night.decks,
    state.persisted.retired,
    state.night,
    except,
    state.persisted.custom ?? [],
    drawOpts,
  );
  if (!c && opts?.strict) {
    // fix300 #39: the wheel promised a specific kind/level/deck. Dealing a
    // plain card instead is a silent lie (Golden -> level 1, Mystery ->
    // the same kind again, After Dark -> warm landing). Stay on the
    // landed segment, un-count the phantom card, and let the couple
    // skip/exit with the promise intact.
    return { ...state, night: { ...state.night, count: Math.max(0, state.night.count - 1) } };
  }
  if (!c && (opts?.types?.length || opts?.minLevel !== undefined)) {
    // The wheel promised a KIND of card the pool no longer has. A plain card beats
    // ending the night over an empty filter - and the copy on the wheel only ever
    // promised a kind, so a plain card still keeps the promise honest.
    // fix200 #66: same for a level floor (first-night ceiling pin): when no
    // card at the floor is drawable, deal a plain card instead of falling
    // through exhaustion into the warm landing as the night's first card.
    // The deck filter itself is preserved either way (#65).
    c = draw(
      state.night.mode,
      opts?.decks ?? state.night.decks,
      state.persisted.retired,
      state.night,
      except,
      state.persisted.custom ?? [],
      { boost: opts.boost, excludeCustom: !!opts.decks },
    );
  }
  if (!c) {
    // Exhaustion (#72): the caller pre-counted a card that was never dealt.
    // Un-count it before the landing/celebration so the finale never logs a
    // phantom card (the landing, if one deals, counts itself in endNight).
    return endNight({ ...state, night: { ...state.night, count: Math.max(0, state.night.count - 1) } });
  }

  // SAFEWORD GATE (P0): a level>=7 card cannot deal until the couple has set a
  // safeword. The drawn card is HELD in night.gatedCard — seen/drawIndex/turn/
  // lastType untouched, cardId still the previous card — and SET_SAFEWORD
  // releases it with full bookkeeping. App renders the prompt INSTEAD of the
  // card while gatedCard is present, so the text never reaches the DOM.
  // (Seed cards rate at most 6, so this path needs no safeword gate.)
  if (c.level >= NEGOTIATION_GATE && !state.night.safeword?.trim()) {
    return {
      ...state,
      screen: playScreen(c, state.night.softenNext ?? false, false),
      night: { ...state.night, gatedCard: c, gatedFrom: 'play' },
    };
  }

  const night: NightState = {
    ...state.night,
    drawIndex: state.night.drawIndex + 1,
    // fix300 #34: an exhaustion repeat must not duplicate tonight's seen.
    seen: state.night.seen.includes(c.id) ? state.night.seen : [...state.night.seen, c.id],
    cardId: c.id,
    turn: state.night.turn === 'a' ? 'b' : 'a',
    softenNext: false,
    soft: (state.night.softenNext ?? false) && !!c.soften,
    timeRemaining: (state.night.softenNext ?? false) && c.soften ? undefined : c.timebox,
    // trackLove mutates the night it is given — copy the nested map so the input state stays pure.
    // It also owns lastType/typeRun: setting them here too double-counted the
    // run (#76), so the pacing cap banned 2-in-a-row instead of 3.
    loveCounts: { ...state.night.loveCounts },
  };
  trackLove(night, c);

  return {
    ...state,
    screen: playScreen(c, night.soft ?? false, false),
    night,
  };
}

/**
 * Deal one pass-the-phone private card through reducer truth: seeded authorship,
 * the same level>=7 safeword hold as advanceNight, then the private transition.
 * Shared by PTP_NEXT and the PTP-aware GATE_STAY_UNDER so they cannot diverge.
 */
function dealPrivateCard(state: State, except?: Card, opts?: { counted?: boolean }): State {
  const nextCardNumber = state.night.drawIndex + 1;
  // Same dealability as the public path (#7): recipient is the turn holder.
  const seed = dueSeeds(state.night.seeds, nextCardNumber)
    .find((sd) => seedDealable(sd, state, nextCardNumber, state.night.turn));
  const seeded = seed ? seedToCard(seed, nextCardNumber) : null;
  const seeds = seeded
    ? (state.night.seeds ?? []).map((s) => (s === seed ? { ...s, at: nextCardNumber, cardId: seeded.id } : s))
    : state.night.seeds;
  // fix200 #65: custom cards deal privately too — this call never passed them.
  // Overflow: silent PTP begin is a first deal too — same ceiling pin.
  const c = seeded ?? draw(
    state.night.mode,
    state.night.decks,
    state.persisted.retired,
    state.night,
    except,
    state.persisted.custom ?? [],
    firstDealOpts(state),
  );
  if (!c) {
    // fix200 #71: pass-the-phone started with no drawable card must not
    // phantom-deal the warm landing (or log a 0-card night). No card has
    // been dealt yet, so there is no night to end — back to setup.
    if (state.night.count <= 0 && state.night.drawIndex <= 0) {
      return { ...state, screen: { type: 'setup' }, night: { ...state.night, ptp: false, soft: false } };
    }
    return endNight(state);
  }
  // SAFEWORD GATE (P0), the same rule advanceNight applies: a level>=7 private card
  // cannot deal until the couple has set a safeword - it is HELD in gatedCard and
  // SET_SAFEWORD releases it. Seed cards rate at most 6, so a seeded deal skips the gate.
  if (!seeded && c.level >= NEGOTIATION_GATE && !state.night.safeword?.trim()) {
    return { ...state, night: { ...state.night, gatedCard: c, gatedFrom: 'ptp', ptpPending: false } };
  }
  const night: NightState = {
    ...state.night,
    seeds,
    ptp: true,
    // Dealt but unread until PTP_DONE: a reload re-shows this card to the
    // same holder instead of burning it (overflow PTP reload).
    ptpPending: true,
    soft: false,
    // counted: replacing an unread card that no longer resolves inherits
    // its count slot instead of charging the night twice for one read.
    count: opts?.counted ? state.night.count : state.night.count + 1,
    drawIndex: nextCardNumber,
    seen: state.night.seen.includes(c.id) ? state.night.seen : [...state.night.seen, c.id],
    cardId: c.id,
    // trackLove mutates the night it is given - copy the nested map so the input state stays pure
    loveCounts: { ...state.night.loveCounts },
  };
  trackLove(night, c);
  if (seeded) markSeen(c.id);
  return { ...state, night, screen: { type: 'private', card: c, turn: state.night.turn } };
}

/** D5 (optional door, audit 2026-12-22): the closing ritual screen — anchor (touch comfort pick intact). */
function closingRitualScreen(state: State): Screen {
  return {
    type: 'closer',
    game: ANCHOR_ID,
    stage: 'intro',
    round: makeRound(ANCHOR_ID, { turn: state.night.turn }),
    needsReveal: false,
    returnTo: { type: 'setup' },
    closing: true,
  };
}

/** The finale transition: log the night, clear the saved night, show the celebration. */
function finishNight(state: State): State {
  // Capture final state before clearing
  const finalTokens: Tokens = { ...(state.night.tokens ?? { a: 0, b: 0 }) };
  const finalLoves = { ...(state.night.loveCounts ?? {}) };
  const outcomesTop = computeOutcomesTop(state.night.outcomes);

  // Persist the night log
  const nights = [...state.persisted.nights, {
    date: (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })(),
    cards: state.night.count,
    mode: state.night.mode,
    loves: finalLoves,
    tokensSpent: {
      a: Math.max(0, 3 - (finalTokens.a ?? 0)),
      b: Math.max(0, 3 - (finalTokens.b ?? 0)),
    },
    outcomesTop,
    keeper: state.night.keeper ?? null,
  }];
  // fix300 #35: a stale tab finishing its copy must not append its log
  // over (or clear) the live tab's newer night.
  const stored = loadNight();
  const staleTab = !!stored && (stored.rev ?? 0) > 0 && (state.night.rev ?? 0) > 0
    && stored.rev !== state.night.rev;
  if (!staleTab) {
    // Overflow (save atomicity): clearing the saved night when the log
    // write failed lost the night from BOTH stores. Only clear once the
    // log is durably saved; on failure the night stays resumable and a
    // later finish retries the log append exactly once in storage.
    if (save({ ...state.persisted, nights })) clearNight(state.night.rev);
  }

  return {
    ...state,
    screen: {
      type: 'celebrate',
      cards: state.night.count,
      nights: nights.length,
      tokens: finalTokens,
      release: (state.night.release as ReleaseState) ?? null,
    },
    night: { ...state.night, landing: false },
    persisted: { ...state.persisted, nights },
  };
}

function endNight(state: State): State {
  // D5: already inside the closing ritual — END finishes the night, never restarts it.
  if (state.screen.type === 'closer' && state.screen.closing) return finishNight(state);
  // Warm landing: one final gentle card before the celebration (peak-end rule)
  if (!state.night.landing) {
    const w = drawWarmLanding(state.night.decks, state.persisted.retired, state.night);
    if (w) {
      // UI audit 2026-12-10 #4: the landing state's dock offered ONLY "End the night warm", while
      // swipe/NEXT silently kept the night going — an escape the UI hid and a dock that understated
      // the available actions. The escape is now a labeled button, and it exists only when it is
      // true: the probe runs the SAME draw path advanceNight uses (except the landing card), so a
      // couple is never offered "Keep playing" on an exhausted deck — in that case NEXT would fall
      // through to the celebration and the label would be a lie.
      const probe = probeKeepPlaying(
        state.night.mode,
        state.night.decks,
        state.persisted.retired,
        state.night,
        w,
        state.persisted.custom ?? [],
      );
      // The landing is a dealt card and gets a dealt card's bookkeeping
      // (#71): seen (keeper pick can name it), count, drawIndex, cardId
      // (resume lands on it), turn, love/type tracking. Without it the
      // finale under-counted and the keeper pick silently no-opped.
      const night: NightState = {
        ...state.night,
        landing: true,
        ptp: false,
        ptpPending: false,
        count: state.night.count + 1,
        drawIndex: state.night.drawIndex + 1,
        seen: state.night.seen.includes(w.id) ? state.night.seen : [...state.night.seen, w.id],
        cardId: w.id,
        turn: state.night.turn === 'a' ? 'b' : 'a',
        softenNext: false,
        soft: false,
        timeRemaining: w.timebox,
        loveCounts: { ...state.night.loveCounts },
      };
      trackLove(night, w);
      return { ...state, screen: playScreen(w, false, true, Boolean(probe)), night };
    }
  }

  // Audit 2026-12-22 (#3, D5 reopened): END must actually end. From the landing (or
  // when no warm landing card exists) the night goes straight to Celebration. The
  // anchor closing ritual is an OPTIONAL door on the landing (CLOSING_START), never
  // a mandatory stop that reads as "the night cannot end".
  return finishNight(state);
}

/**
 * fix300 #2: may a games-layer deal (wheel payoff / shoot payoff) deal into
 * this night? GAME_AWARD got this guard in fix200 #5; wheel/shoot did not,
 * so they dealt into an unresumed saved night (bypassing consent renewal —
 * a saved Extreme night with adultConsent:false dealt level-9) and
 * resurrected a finished night. A deal is legal only into a night that is
 * live in THIS session: opened from the play screen (returnTo play), or a
 * silent-begin night that has not dealt yet (drawIndex 0 — the payoff is
 * its first card). Adult decks additionally require the recorded opt-in,
 * and a night in its warm landing is ending, never dealable.
 */
function gameDealBlocked(state: State, returnTo: Screen | undefined): boolean {
  if (state.night.landing) return true;
  if (hasAdultDeck(state.night.decks) && !state.night.adultConsent) return true;
  if (returnTo?.type !== 'play' && state.night.drawIndex > 0) return true;
  return false;
}

// ---- The reducer ----

export function reducer(state: State, event: Event): State {
  // While a card is held at the safeword gate, deal-shaped events are no-ops:
  // the dock stays visible under the prompt, and NEXT/SKIP must not be able to
  // spend count/skips or deal past the gate. SET_SAFEWORD and END pass through.
  if (
    state.night.gatedCard &&
    (event.type === 'NEXT' || event.type === 'SKIP' || event.type === 'KEEP_PLAYING' ||
      event.type === 'COMMAND' || event.type === 'RETIRE' || event.type === 'SOFTEN' ||
      // PTP_NEXT while held would re-roll the private draw until a sub-gate
      // card dealt - the hold must be answered, not evaded.
      event.type === 'PTP_NEXT' ||
      // fix200 #4: the games topbar stayed live under the gate prompt, and
      // GAME_AWARD / WHEEL_ACCEPT (and the other game deal/entry events) were
      // not blocked — a minigame/wheel deal bypassed the safeword hold while
      // the gated card stayed held. No game entry or game deal while held;
      // SET_SAFEWORD / GATE_STAY_UNDER / END / GATE_ABANDON still pass.
      event.type === 'GAME_AWARD' || event.type === 'WHEEL_ACCEPT' ||
      event.type === 'WHEEL_START' || event.type === 'CLOSER_START' ||
      event.type === 'SHOOT_START' || event.type === 'SHOOT_ROUND_END' ||
      event.type === 'RELEASE_SPEND' || event.type === 'RELEASE_GIFT' ||
      event.type === 'PTP_EXIT')
  ) {
    return state;
  }
  switch (event.type) {
    case 'START':
      return {
        ...state,
        screen: { type: 'splash', firstNight: state.persisted.nights.length === 0 },
      };

    case 'RESUME': {
      // The saved night's token/turn/release triple is reducer truth, not a set of
      // component writes. App.svelte still owns audio, screen choice, and the private
      // card's privacy path; only the night's state transitions through here.
      return {
        ...state,
        night: {
          ...state.night,
          tokens: { ...event.tokens },
          turn: event.turn,
          release: { ...event.release },
        },
      };
    }

    case 'RESUME_DEAL': {
      // fix200 #63: the saved cardId no longer resolves (deck changed, custom
      // deleted, seed gone). Deal a replacement into the SAME count slot for
      // the SAME recipient instead of dead-ending on setup: pre-flip the turn
      // (advanceNight flips it back), carry the softened state over, and let
      // a landing that cannot resolve become a normal card again.
      if (state.night.count <= 0 || state.night.gatedCard) return state;
      return advanceNight({
        ...state,
        night: {
          ...state.night,
          turn: state.night.turn === 'a' ? 'b' : 'a',
          softenNext: state.night.soft ?? false,
          landing: false,
          ptp: false,
        },
      });
    }

    case 'START_NIGHT': {
      // Fresh-night payloads move initialization into the reducer. No-payload
      // callers keep the legacy count+1/advance behavior; silent resets without
      // dealing. Reset and the first deal are one atomic transition.
      const hasFreshPayload = event.mode !== undefined || event.decks !== undefined ||
        event.seeds !== undefined || event.seen !== undefined ||
        event.heatCeiling !== undefined || event.adultConsent !== undefined ||
        event.safeword !== undefined || event.strikeOut !== undefined;
      let next = state;
      if (event.silent || hasFreshPayload) {
        next = {
          ...state,
          night: {
            ...state.night,
            seen: event.seen ?? [],
            loveCounts: {},
            drawIndex: 0,
            lastBombIndex: -99,
            // Fresh-night identity (audit 2026-12-22 #3/#7): the previous night's
            // count, skips, outcomes, keeper, landing flag and award tally belong to
            // THAT night. Without these, Keep going counted its first card as "2",
            // a Pass from home inherited 5 cards, and a finished landing leaked in.
            count: 0,
            skips: 6,
            outcomes: undefined,
            keeper: null,
            landing: false,
            awardsDealt: 0,
            wheelDeclines: 0,
            wheelDeclinesAtCount: 0,
            pendingAward: false,
            lastAwardCardId: undefined,
            lastType: undefined,
            lastLevel: undefined,
            typeRun: undefined,
            gatedFrom: null,
            // A fresh night inherits NOTHING consent-shaped from the last one
            // (#73): a partial payload used to keep the previous extreme
            // night's decks/ceiling-10/consent/safeword/strike-outs and its
            // stale cardId, then deal from them. Omitted fields take the
            // safe defaults, never the previous night's values.
            cardId: null,
            mode: event.mode ?? 'mixup',
            decks: event.decks ? [...event.decks] : decksForMode(event.mode ?? 'mixup'),
            heatCeiling: event.heatCeiling ?? DEFAULT_HEAT_CEILING,
            adultConsent: event.adultConsent ?? false,
            safeword: event.safeword ?? '',
            strikeOut: event.strikeOut ? [...event.strikeOut] : [],
            timeRemaining: undefined,
            softenNext: false,
            soft: false,
            tokens: { a: 3, b: 3 },
            turn: 'a',
            release: { holder: 'b', state: 'held' },
            gatedCard: null,
            seeds: event.seeds ? event.seeds.map((seed) => ({ ...seed })) : [],
            ptp: false,
            ptpPending: false,
          },
        };
      }
      if (event.silent) return next;
      // count + 1 because this IS the first card. Without it the reducer counted
      // one fewer card than the couple was dealt (4 shown, finale said 3), and the
      // finale is the product's peak-end moment — it must report the night they had.
      const started: State = {
        ...next,
        night: { ...next.night, count: next.night.count + 1 },
      };
      // D6: a first night opens on a card at the couple's OWN ceiling — the highest
      // level their selected decks hold at or under it, never a fixed gentle default.
      // Seen cards (the focusCustom test hook seeds the whole base deck) are not
      // drawable, so they must not set the floor either.
      if (isFirstNight(state.persisted)) {
        const cards = (started.night.decks ?? []).flatMap((id) => DECKS[id]?.cards ?? []);
        const opts = firstNightDrawOpts(cards, started.night.heatCeiling ?? DEFAULT_HEAT_CEILING, {
          struck: started.night.strikeOut ?? [],
          retired: state.persisted.retired,
          // fix200 #66: the floor must be drawable — cards in the cross-night
          // recent window are not in draw()'s first pool, so a floor set by
          // one of them pinned the first deal to an empty pool.
          seen: [...(started.night.seen ?? []), ...recentIds()],
        });
        if (opts) return advanceNight(started, undefined, { ...opts, boost: event.boost });
      }
      // Cascade carry: the lifecycle read the record once and passed promoted
      // anchors as boost; it leans this first deal only, never the whole night.
      return advanceNight(started, undefined, event.boost?.length ? { boost: event.boost } : undefined);
    }

    case 'NEXT':
    case 'SKIP': {
      if (state.screen.type !== 'play') return state;
      // Overflow: keyboard/swipe Next/Skip on the warm landing. The dock
      // hides both there (only End / Keep playing), but arrows and swipe
      // dealt past it — SKIP even burned a skip on the closing card, and
      // with skips at 0 it went to -1 (the button was disabled; the
      // reducer never checked). Landing: SKIP is a no-op, NEXT is exactly
      // KEEP_PLAYING (only when the probe said a card remains).
      if (state.screen.landing) {
        if (event.type === 'SKIP' || !state.screen.keepPlaying) return state;
      }
      if (event.type === 'SKIP' && state.night.skips <= 0) return state;
      const except = state.screen.card;
      return advanceNight({ ...state, night: { ...state.night, count: state.night.count + 1, skips: event.type === 'SKIP' ? state.night.skips - 1 : state.night.skips, ...(event.type === 'SKIP' ? { outcomes: noteOutcome(state.night.outcomes, except.id, 'skipped') } : null) } }, except);
    }

    /* #4 (UI audit 2026-12-10): the landing's visible "Keep playing" door. Same advance path as
       NEXT (the landing card counts as played, the night continues), restricted to the landing
       state so the vocabulary says what the button says. */
    case 'KEEP_PLAYING': {
      if (state.screen.type !== 'play' || !state.screen.landing) return state;
      return advanceNight({ ...state, night: { ...state.night, count: state.night.count + 1 } }, state.screen.card);
    }

    case 'COMMAND': {
      // A request token buys the next card as a command. The token decrement and
      // the advance are ONE reducer transition; App.svelte only mirrors the result.
      if (state.screen.type !== 'play') return state;
      const who = state.night.turn;
      if ((state.night.tokens?.[who] ?? 0) <= 0) return state;
      const tokens = { ...(state.night.tokens ?? {}), [who]: (state.night.tokens?.[who] ?? 0) - 1 };
      const next = advanceNight(
        { ...state, night: { ...state.night, count: state.night.count + 1, tokens } },
        state.screen.card,
        { excludeSeeds: true },
      );
      // fix300 #40: the token buys a request card. If the deal held at the
      // safeword gate or exhausted into the landing/celebration, no request
      // card was dealt — refund it instead of framing the gate/landing as
      // the request. App only shows the banner when the token was spent.
      if (next.night.gatedCard || next.screen.type === 'celebrate'
        || (next.screen.type === 'play' && next.screen.landing)) {
        return { ...next, night: { ...next.night, tokens: state.night.tokens } };
      }
      return next;
    }

    case 'SOFTEN': {
      if (state.screen.type !== 'play' || !state.screen.card.soften) return state;
      const soft = !state.screen.soft;
      return {
        ...state,
        screen: { ...state.screen, soft },
        night: {
          ...state.night,
          // fix200 #62: persist the softened state, and PRESERVE the timer:
          // softening hid it, un-softening used to restart it at full.
          soft,
          timeRemaining: state.night.timeRemaining ?? (soft ? undefined : state.screen.card.timebox),
          // adaptive step 1: record the activation (soft turning ON), not the toggle-off
          ...(soft ? { outcomes: noteOutcome(state.night.outcomes, state.screen.card.id, 'softened') } : null),
        },
      };
    }

    case 'RETIRE': {
      if (state.screen.type !== 'play') return state;
      const id = state.screen.card.id;
      // fix200 #69: a seed card is a one-night wish, not a deck card —
      // retiring it must not block future wishes. Advance without retiring.
      if (id.startsWith('seed-')) {
        return advanceNight({ ...state, night: { ...state.night, count: state.night.count + 1 } }, state.screen.card);
      }
      const persisted = { ...state.persisted, retired: [...state.persisted.retired, id] };
      save(persisted);
      return advanceNight({ ...state, persisted, night: { ...state.night, count: state.night.count + 1 } }, state.screen.card);
    }

    case 'RELEASE_SPEND': {
      // fix300 #38: the copy promises the release ends tonight ("Choose our
      // last move", "release ends tonight") — spending it now actually
      // moves to the warm landing / celebration instead of only marking a
      // flag while the night plays on. A gifted release is spendable by
      // its new holder ("Gift it — they decide" must be true).
      if (!state.night.release || state.night.release.state === 'spent') return state;
      if (state.screen.type !== 'play') return state;
      const spent: State = {
        ...state,
        night: {
          ...state.night,
          release: { holder: state.night.release.holder, state: 'spent', gifted: state.night.release.gifted },
        },
      };
      return endNight(spent);
    }

    case 'RELEASE_GIFT': {
      // Gifting hands the release to the OTHER player to decide. It stays
      // usable (spendable/giftable) and remembers it changed hands, so the
      // finale line can fire (fix300 #38 — 'gifted' used to be a dead
      // state: star hidden, spend refused, celebration line unreachable).
      if (!state.night.release || state.night.release.state === 'spent') return state;
      const to = state.night.release.holder === 'a' ? 'b' : 'a';
      return { ...state, night: { ...state.night, release: { holder: to, state: 'gifted', gifted: true } } };
    }


    case 'PTP_NEXT': {
      // Pass-the-phone private draws are reducer transitions: count, draw index,
      // seen list, love balance and cardId change together, and the card is hidden
      // behind the private screen instead of the public play card.
      // Seeded authorship, the safeword hold and the private transition all live in
      // dealPrivateCard (shared with GATE_STAY_UNDER so the two cannot diverge).
      // Overflow: reload mid-private-card resumes at the handoff with
      // ptpPending set — the tap re-shows the SAME unread card to the same
      // turn holder (no new count/draw/seen burn). If it no longer
      // resolves (custom deleted), the replacement inherits its slot.
      if (state.screen.type === 'handoff' && state.night.ptpPending && state.night.cardId) {
        const id = state.night.cardId;
        const card = seedCardById(id, state.night.seeds)
          ?? (state.persisted.custom ?? []).find((c) => c.id === id)
          ?? Object.values(DECKS).flatMap((d) => d?.cards ?? []).find((c) => c.id === id)
          ?? null;
        if (card) return { ...state, screen: { type: 'private', card, turn: state.night.turn } };
        return dealPrivateCard(
          { ...state, night: { ...state.night, ptpPending: false } },
          undefined,
          { counted: true },
        );
      }
      return dealPrivateCard(state);
    }

    case 'RESTORE_SWIPE':
      // The one-step undo behind the quiet 'Skipped / Next - Undo' bar. It carries a
      // snapshot rather than re-deriving the previous card, so it is exact and pure.
      return { ...state, night: event.night, screen: event.screen };

    case 'PTP_DONE': {
      // The private card has been read; the phone passes to the other player.
      // cardId intentionally stays at the last dealt card so a mid-handoff resume
      // lands on the handoff screen instead of looking like a dead night.
      if (state.screen.type !== 'private') return state;
      const turn = state.night.turn === 'a' ? 'b' : 'a';
      return {
        ...state,
        // Read now: a reload from here must deal the partner a fresh card,
        // never re-show this one to them.
        night: { ...state.night, turn, ptpPending: false },
        screen: { type: 'handoff', turn, ptp: true },
      };
    }

    case 'PTP_EXIT': {
      // Leaving pass-the-phone mid-night. The exit button used to fire NEXT, which
      // the reducer refuses outside 'play' — so "Leave private mode" was a dead
      // button on the handoff screen (passthephone.journey: "exit returns to play").
      // This is the same advance as NEXT, but reachable from handoff/private, and it
      // counts the public card it deals.
      // fix200 #64: exiting from the PRIVATE screen, the turn holder just read
      // their private card — dealing the public card to the same player gave
      // them two in a row and skipped the partner. Flip first so the public
      // card goes to the partner. From handoff the turn already flipped
      // (PTP_DONE), so no flip there.
      const turn = state.screen.type === 'private'
        ? (state.night.turn === 'a' ? 'b' : 'a')
        : state.night.turn;
      return advanceNight({
        ...state,
        night: { ...state.night, count: state.night.count + 1, ptp: false, ptpPending: false, turn },
      });
    }

    case 'GATE_STAY_UNDER': {
      // The gate's second door: keep tonight under level 7 without setting a
      // safeword. Lower the ceiling below the gate, clear the hold, and deal
      // the next card from the shallower pool. The held card was already
      // counted by its caller, so the replacement inherits that count slot
      // exactly — unless the pool is empty at ceiling 6 (Extreme-only), where
      // endNight's finale would over-count by the held card: un-count there.
      if (!state.night.gatedCard) return state;
      // fix300 #3: stay-under only ever LOWERS. Hard-setting 6 raised a
      // ceiling-1 night to 6 — the escape hatch widened the boundary it
      // exists to protect. A forged hold under a low ceiling stays low.
      const stayCeiling = Math.min(state.night.heatCeiling ?? 6, 6) as NightState['heatCeiling'];
      // Pass-the-phone hold: the reducer owns this card and it was NOT counted,
      // so re-deal privately at the lower ceiling instead of advanceNight's public
      // deal (night-lifecycle did exactly this before #467).
      if (state.night.gatedFrom === 'ptp') {
        return dealPrivateCard({
          ...state,
          night: { ...state.night, gatedCard: null, gatedFrom: null, heatCeiling: stayCeiling },
        });
      }
      const lowered: State = {
        ...state,
        night: { ...state.night, gatedCard: null, gatedFrom: null, heatCeiling: stayCeiling },
      };
      const except = state.screen.type === 'play' ? state.screen.card : undefined;
      // The held card's count slot is inherited by the replacement; on
      // exhaustion advanceNight un-counts it (#72) and the landing counts
      // itself, so no celebrate-only correction is needed here any more.
      const next = advanceNight(lowered, except);
      // fix300 #37: the replacement IS the award card when one was pending.
      if (state.night.pendingAward) {
        if (next.screen.type === 'play' && !next.screen.landing && !next.night.gatedCard) {
          return { ...next, night: { ...next.night, pendingAward: false, awardsDealt: (state.night.awardsDealt ?? 0) + 1, lastAwardCardId: typeof next.night.cardId === 'string' ? next.night.cardId : undefined } };
        }
        return { ...next, night: { ...next.night, pendingAward: false } };
      }
      return next;
    }

    /* recap slice 2: the keeper is tonight's ONE picked card, and it is the art-staging
       signal. Restricted to cards actually seen tonight, so a stale id from a previous
       night (or a typo'd testid) can never become a staging input. Clearable on purpose:
       the couple can take the pick back at any time (consent scope line in the UI). */
    case 'GAME_AWARD': {
      // D2: completion (not exit) deals one card through the SAME advanceNight
      // path as the play screen — ceiling/decks/seen filtering lives in draw(),
      // so there is no parallel draw logic to bypass. Guarded to a live night
      // on the closer screen: a stray award from setup or after the night
      // ended is a no-op, never a free deal. Cadence cap (team ruling
      // 2026-12-16, pi-main #8803): max 2 awards per night — the loop stays
      // alive across an evening without letting a 30-second minigame farm it.
      if (state.screen.type !== 'closer' || state.night.drawIndex <= 0) return state;
      // fix200 #5: a finished/abandoned night must not be resurrected by an
      // award deal. The closing ritual and the warm landing mean the night
      // is ending/ended; a round opened from setup/games (returnTo not the
      // play screen) has no live night to award into — drawIndex>0 there is
      // the previous night's residue. Adult decks additionally require the
      // recorded mutual consent, so an award can never deal adult content
      // into a night that never opted in.
      if (state.screen.closing || state.night.landing) return state;
      if (state.screen.returnTo && state.screen.returnTo.type !== 'play') return state;
      if (hasAdultDeck(state.night.decks) && !state.night.adultConsent) return state;
      const awards = typeof state.night.awardsDealt === 'number' ? state.night.awardsDealt : 0;
      if (awards >= 2) return state;
      // count increments at the CALLER (NEXT does the same wrap) — advanceNight
      // itself only moves drawIndex/seen, so the finale tally needs this.
      const next = advanceNight({ ...state, night: { ...state.night, count: state.night.count + 1 } });
      // fix300 #37: an award deal held at the safeword gate has not dealt.
      // Burning the cap and stamping lastAwardCardId (still the PREVIOUS
      // card) framed the wrong card and lost the award. Defer both until
      // the held card actually deals (SET_SAFEWORD / GATE_STAY_UNDER).
      if (next.night.gatedCard) {
        return { ...next, night: { ...next.night, pendingAward: true } };
      }
      // Exhaustion into the landing/celebration dealt no award card either.
      if (next.screen.type !== 'play' || next.screen.landing) return next;
      return { ...next, night: { ...next.night, awardsDealt: awards + 1, lastAwardCardId: typeof next.night.cardId === 'string' ? next.night.cardId : undefined } };
    }
    case 'KEEPER_PICK': {
      if (!state.night.seen.includes(event.cardId)) return state;
      return { ...state, night: { ...state.night, keeper: event.cardId } };
    }
    case 'KEEPER_CLEAR': {
      return { ...state, night: { ...state.night, keeper: null } };
    }

    case 'GATE_ABANDON': {
      // Leaving the private gate without dealing: only a PTP hold can be
      // abandoned here (the app returns to setup and clears the night).
      if (!state.night.gatedCard || state.night.gatedFrom !== 'ptp') return state;
      return {
        ...state,
        screen: { type: 'setup' },
        night: { ...state.night, gatedCard: null, gatedFrom: null, ptp: false, ptpPending: false },
      };
    }

    case 'SET_SAFEWORD': {
      const word = event.word.trim();
      if (!word) return state;
      const gated = state.night.gatedCard;
      if (!gated) return { ...state, night: { ...state.night, safeword: word } };
      // Release the held card with the same bookkeeping advanceNight would have
      // done. Count is NOT incremented again for a play hold: the caller that
      // drew it (NEXT / START_NIGHT / …) already counted it at hold time. A
      // pass-the-phone hold was never counted (dealPrivateCard counts on deal),
      // so its release counts the deal here - otherwise a fresh PTP night
      // persists count:0 and is dropped as corrupt on reload.
      // A hold from the private path releases back to the PRIVATE screen (PTP_DONE flips
      // the turn, not this release); a play hold keeps the play route.
      const fromPtp = state.night.gatedFrom === 'ptp';
      // fix300 #3: boundaries may have tightened while the card was held
      // (resume-renewal edits, a lowered ceiling, a new strike-out), and a
      // forged/imported hold may never have been dealable at all. Release
      // re-checks every constraint a fresh draw obeys; a card that no
      // longer fits is dropped and a replacement deals under tonight's
      // real boundaries instead — the safeword still sets either way.
      const struck = new Set(state.night.strikeOut ?? []);
      const stillDealable =
        gated.level <= (state.night.heatCeiling ?? DEFAULT_HEAT_CEILING)
        && state.night.decks.includes(gated.deck)
        && !gated.tags?.some((tg) => struck.has(tg))
        && !state.persisted.retired.includes(gated.id)
        && !state.night.seen.includes(gated.id)
        // A level>=4 card from a NON-adult deck (or custom) is forged
        // content no entry gate ever consented to; adult-deck holds are
        // consent-gated at night entry / resume renewal.
        && (gated.level < ADULT_GATE || hasAdultDeck([gated.deck]) || state.night.adultConsent);
      if (!stillDealable) {
        const cleared: State = {
          ...state,
          night: { ...state.night, safeword: word, gatedCard: null, gatedFrom: null },
        };
        // Play hold was counted at hold time: replacement inherits the
        // slot. PTP hold was not: dealPrivateCard counts its deal.
        return fromPtp ? dealPrivateCard(cleared, gated) : advanceNight(cleared, gated);
      }
      const wasSoft = state.night.softenNext ?? false;
      const night: NightState = {
        ...state.night,
        safeword: word,
        gatedCard: null,
        gatedFrom: null,
        ptpPending: fromPtp,
        count: fromPtp ? state.night.count + 1 : state.night.count,
        drawIndex: state.night.drawIndex + 1,
        seen: state.night.seen.includes(gated.id) ? state.night.seen : [...state.night.seen, gated.id],
        // fix300 #37: the award burns/stamps now that its card deals.
        pendingAward: false,
        ...(state.night.pendingAward
          ? { awardsDealt: (state.night.awardsDealt ?? 0) + 1, lastAwardCardId: gated.id }
          : null),
        cardId: gated.id,
        turn: fromPtp ? state.night.turn : (state.night.turn === 'a' ? 'b' : 'a'),
        softenNext: false,
        soft: !fromPtp && wasSoft && !!gated.soften,
        timeRemaining: wasSoft && gated.soften ? undefined : gated.timebox,
        // trackLove mutates the night it is given — copy the nested map so the input state stays pure
        loveCounts: { ...state.night.loveCounts },
      };
      trackLove(night, gated); // owns lastType/typeRun (#76)
      markSeen(gated.id); // dealt now, so seen now — not at draw time (#70)
      return { ...state, screen: fromPtp ? { type: 'private', card: gated, turn: state.night.turn } : playScreen(gated, night.soft ?? false, false), night };
    }

    case 'CLOSING_START':
      // The optional closing ritual (anchor): offered on the warm landing as a quiet
      // second door. Only legal there — from anywhere else it is a no-op.
      if (state.screen.type !== 'play' || !state.screen.landing) return state;
      return { ...state, screen: closingRitualScreen(state) };

    case 'END':
      // Ending is legal from the private/handoff screens too: a couple can decide to
      // stop mid-pass-the-phone, and 'End the night' there is a real control, not a
      // no-op. The warm landing + celebration path is identical.
      if (
        state.screen.type === 'play' ||
        state.screen.type === 'handoff' ||
        state.screen.type === 'private' ||
        state.screen.type === 'closer' ||
        state.screen.type === 'shoot' ||
        state.screen.type === 'wheel' ||
        // A resumed first-card gate can sit over setup (#24): ending from
        // the gate must work wherever the prompt is rendered.
        state.night.gatedCard
      ) {
        // Ending from the gate: the held card was counted by the caller that
        // drew it but never dealt/shown — un-count it so the finale is honest.
        const s = state.night.gatedCard
          ? { ...state, night: { ...state.night, gatedCard: null, pendingAward: false, count: state.night.gatedFrom === 'ptp' ? state.night.count : Math.max(0, state.night.count - 1) } }
          : state;
        return endNight(s);
      }
      return state;

    // ---- games layer (2026-11-20) --------------------------------------------
    // The shoot round's PAYOFF is a real card, dealt by advanceNight() - the same path
    // NEXT uses - so the night tally, the seen list, the turn, the retired ids and the
    // warm landing all stay honest. A shoot round that called draw() itself would drift
    // from the night's numbers and the finale would lie.
    case 'SHOOT_START':
      // fix300 #2: no entry into a round whose payoff would deal into an
      // unresumed/finished/unconsented night (see gameDealBlocked).
      if (gameDealBlocked(state, event.returnTo)) return state;
      return {
        ...state,
        screen: { type: 'shoot', mode: event.mode, stage: 'camera', shotCount: 0, returnTo: event.returnTo },
      };

    case 'SHOOT_HIT': {
      if (state.screen.type !== 'shoot') return state;
      return { ...state, screen: { ...state.screen, shotCount: state.screen.shotCount + 1 } };
    }

    case 'SHOOT_FALLBACK': {
      // the camera was refused or is unavailable: the tap-the-shape game is the
      // primary path, not a consolation prize.
      if (state.screen.type !== 'shoot') return state;
      return { ...state, screen: { ...state.screen, stage: 'fallback' } };
    }

    case 'SHOOT_ROUND_END': {
      if (state.screen.type !== 'shoot') return state;
      // fix300 #2: re-check at deal time, not just entry — the night may
      // have ended / lost consent while the round was up.
      if (gameDealBlocked(state, state.screen.returnTo)) return { ...state, screen: state.screen.returnTo };
      return advanceNight({ ...state, night: { ...state.night, count: state.night.count + 1 } });
    }

    case 'SHOOT_EXIT': {
      if (state.screen.type !== 'shoot') return state;
      return { ...state, screen: state.screen.returnTo };
    }

    // ---- closeness / teamwork / togetherness rounds --------------------------
    // A round is NOT a card: it never touches night.count / drawIndex / seen. The
    // round state is built here (not imported) so the reducer stays the single writer
    // of the night's numbers; closer.ts owns the same shape for the component.
    case 'CLOSER_START': {
      // The round is built by closer.ts's makeRound — the games module owns its own
      // round shape. The hand-rolled literal here needed an `as unknown as` cast, and
      // a cast is exactly the hole a shape mismatch would hide.
      const round = makeRound(event.game, {
        seconds: event.seconds,
        turn: state.night.turn,
        players: event.players,
      });
      return {
        ...state,
        screen: {
          type: 'closer',
          game: event.game,
          stage: 'intro',
          round,
          needsReveal: event.needsReveal,
          returnTo: event.returnTo,
        },
      };
    }

    case 'CLOSER_BEGIN': {
      if (state.screen.type !== 'closer') return state;
      return {
        ...state,
        screen: {
          ...state.screen,
          stage: 'run',
          round: { ...state.screen.round, secondsLeft: state.screen.round.secondsTotal },
        },
      };
    }

    case 'CLOSER_TICK': {
      if (state.screen.type !== 'closer') return state;
      const left = Math.max(0, state.screen.round.secondsLeft - 1);
      const round = { ...state.screen.round, secondsLeft: left };
      // The timer is the success signal for most games: at zero the round either
      // reveals its payoff or closes warm - never both, never a dead screen.
      const stage =
        left === 0 && state.screen.stage === 'run'
          ? state.screen.needsReveal
            ? 'reveal'
            : 'close'
          : state.screen.stage;
      return { ...state, screen: { ...state.screen, stage, round } };
    }

    case 'CLOSER_PICK_COMFORT': {
      if (state.screen.type !== 'closer') return state;
      return {
        ...state,
        screen: { ...state.screen, round: { ...state.screen.round, comfort: event.value } },
      };
    }

    case 'CLOSER_TAP': {
      if (state.screen.type !== 'closer') return state;
      return {
        ...state,
        screen: { ...state.screen, round: { ...state.screen.round, rally: state.screen.round.rally + 1 } },
      };
    }

    case 'CLOSER_CLOSE': {
      // The warm line ALWAYS comes before the exit: from 'run' or 'reveal' this moves
      // to the close stage, and only the close stage's button actually leaves. That
      // ordering is the peak-end rule enforced in one place instead of by convention.
      // D5: when the round is the END closing ritual, leaving the close stage is the
      // finale transition (finishNight), never a generic returnTo.
      if (state.screen.type !== 'closer') return state;
      if (state.screen.stage === 'close') {
        if (state.screen.closing) return finishNight(state);
        return { ...state, screen: state.screen.returnTo };
      }
      return { ...state, screen: { ...state.screen, stage: 'close' } };
    }

    case 'CLOSER_LEAVE': {
      // A minigame owns its own stages (intro / run / result), so the prompt runner's close stage
      // never renders for it and CLOSER_SKIP would land on invisible markup. A minigame's peak-end
      // line is its own result screen; leaving is therefore a direct return. A closing ritual is
      // never a minigame; if it somehow reaches here, finish the night rather than skip the finale.
      if (state.screen.type !== 'closer') return state;
      if (state.screen.closing) return finishNight(state);
      return { ...state, screen: state.screen.returnTo };
    }

    case 'CLOSER_SKIP': {
      // Opting out never costs a skip token and never punishes: a skipped round closes
      // on the SAME warm line a completed round gets.
      if (state.screen.type !== 'closer') return state;
      return { ...state, screen: { ...state.screen, stage: 'close' } };
    }

    // ---- the naughty wheel ---------------------------------------------------
    // The reducer picks the segment, so the spin is never the source of truth: a
    // component that claims a DIFFERENT segment landed is overruled here.
    case 'WHEEL_START': {
      // fix300 #2: same entry guard as SHOOT_START.
      if (gameDealBlocked(state, event.returnTo)) return state;
      // Reroll lock (fix300 #29): after WHEEL_MAX_DECLINES declines at this
      // card count, the wheel does not spin again until a card is dealt.
      // Fishing for Golden (~36 free spins) now costs the night its pace.
      if ((state.night.wheelDeclines ?? 0) >= WHEEL_MAX_DECLINES
        && (state.night.wheelDeclinesAtCount ?? -1) === state.night.count) return state;
      // fix300 #33/#39: eligibility reads tonight's actual decks/pool, so
      // After Dark never lands on an Extreme-only night and Golden /
      // Truth-or-Dare / Mystery are only offered when deliverable.
      const ceiling = state.night.heatCeiling ?? 6;
      const poolCards = state.night.decks
        .flatMap((id) => DECKS[id]?.cards ?? [])
        .concat(state.persisted.custom ?? []);
      const base = eligibleSegments({
        heatCeiling: ceiling,
        adultUnlocked: (state.night.adultConsent ?? false)
          && hasAdultDeck(state.night.decks),
        decks: state.night.decks,
        available: poolAvailability(poolCards, ceiling),
        lastType: state.night.lastType,
      });
      // The UI names the segments on the wheel; the reducer picks from THAT list, so
      // the wheel can never land on something the couple was never shown.
      const pool = event.segments?.length
        ? base.filter((s) => event.segments!.includes(s.id))
        : base;
      const target = pickSegment(pool.length ? pool : base);
      return {
        ...state,
        screen: { type: 'wheel', stage: 'spin', targetId: target.id, landedId: null, returnTo: event.returnTo },
      };
    }

    case 'WHEEL_LANDED': {
      if (state.screen.type !== 'wheel') return state;
      // The reducer's own pick wins. If the component reports a different segment,
      // the screen shows the one the reducer chose - the wheel cannot lie.
      const landedId = event.id === state.screen.targetId ? event.id : state.screen.targetId;
      return { ...state, screen: { ...state.screen, stage: 'landed', landedId } };
    }

    case 'WHEEL_ACCEPT': {
      if (state.screen.type !== 'wheel') return state;
      // fix300 #2: re-check at accept time — card segments deal and move
      // segments rewrite tonight's decks/turn, so neither may land on an
      // unresumed/finished/unconsented night.
      if (gameDealBlocked(state, state.screen.returnTo)) return { ...state, screen: state.screen.returnTo };
      const landedId = state.screen.landedId;
      const seg = WHEEL_SEGMENTS.find((s) => s.id === landedId);
      if (!seg) return { ...state, screen: state.screen.returnTo };
      // Taking the segment resets the reroll count (fix300 #29).
      const accepted = { ...state, night: { ...state.night, wheelDeclines: 0, wheelDeclinesAtCount: state.night.count } };
      const softened = event.softenNext
        ? { ...accepted, night: { ...accepted.night, softenNext: true } }
        : accepted;
      if (seg.category === 'card') {
        const opts = wheelDrawOpts(seg, softened, event.types);
        // fix300 #33 backstop: a stale landed H02 whose decks are not in
        // tonight's set must not deal from an empty intersection into the
        // warm landing — stay on the wheel.
        if (opts.decks && opts.decks.length === 0) return softened;
        // The payoff is a REAL card through the same path NEXT uses, so the night's
        // count, seen list, turn and warm landing stay honest. Counted here
        // like every other advanceNight caller (#72). Strict (fix300 #39):
        // a promised kind/level/deck that is exhausted stays on the wheel
        // instead of silently dealing a plain card.
        const strict = seg.id !== 'H01';
        return advanceNight(
          { ...softened, night: { ...softened.night, count: softened.night.count + 1 } },
          undefined,
          { ...opts, strict },
        );
      }
      // Move segments never consume a card. fix200 #61: every branch starts
      // from `softened` — starting from `state` dropped softenNext, so
      // "Soften next" on a move segment did nothing to the next card.
      switch (seg.move) {
        case 'swap-turns':
          return {
            ...softened,
            night: { ...softened.night, turn: state.night.turn === 'a' ? 'b' : 'a' },
            screen: state.screen.returnTo,
          };
        case 'switch-decks': {
          // The reducer owns the night's numbers: the vibe cycles and the decks
          // follow it, exactly like the setup screen's vibe switch. The App only
          // mirrors the result - it does not write the night itself.
          const nextMode: Mode =
            state.night.mode === 'mixup' ? 'heat' : state.night.mode === 'heat' ? 'chill' : 'mixup';
          const nextDecks = decksForMode(nextMode);
          // draw() is sync over RESIDENT decks (#23): switching onto decks
          // nobody loaded emptied the pool and ended the night on the next
          // draw. App preloads before dispatch; if any target deck is still
          // absent, keep tonight's decks rather than deal from nothing.
          if (!nextDecks.every((d) => DECKS[d])) return { ...softened, screen: state.screen.returnTo };
          return {
            ...softened,
            night: { ...softened.night, mode: nextMode, decks: nextDecks },
            screen: state.screen.returnTo,
          };
        }
        case 'double-down': {
          // Double Down keeps the couple's chosen ceiling and moves onto the hot
          // DECKS. The wheel only offers this move after adult opt-in.
          const hotDecks = decksForMode('heat');
          if (!hotDecks.every((d) => DECKS[d])) return { ...softened, screen: state.screen.returnTo };
          return {
            ...softened,
            night: { ...softened.night, decks: hotDecks },
            screen: state.screen.returnTo,
          };
        }
        case 'soften-only':
          return {
            ...softened,
            night: { ...softened.night, softenNext: true },
            screen: state.screen.returnTo,
          };
        case 'wildcard':
        case 'your-call':
          // The player (or the other player) picks the kind; the pick IS the draw.
          // Strict too (fix300 #39): a picked kind with no card left stays
          // on the wheel instead of dealing some other kind silently.
          if (event.types?.length) return advanceNight({ ...softened, night: { ...softened.night, count: softened.night.count + 1 } }, undefined, { types: event.types, strict: true });
          return { ...softened, screen: state.screen.returnTo };
        default:
          return { ...softened, screen: state.screen.returnTo };
      }
    }

    case 'WHEEL_SKIP':
    case 'WHEEL_EXIT': {
      if (state.screen.type !== 'wheel') return state;
      // Leaving after the wheel has LANDED is a decline (fix300 #29): it
      // spends a skip token and counts toward the reroll lock. Leaving
      // mid-spin (nothing seen yet) stays free — nobody is trapped, but
      // nobody fishes for free either. Accepting resets the count.
      if (state.screen.stage !== 'landed') return { ...state, screen: state.screen.returnTo };
      const atSameCount = (state.night.wheelDeclinesAtCount ?? -1) === state.night.count;
      return {
        ...state,
        night: {
          ...state.night,
          skips: Math.max(0, state.night.skips - 1),
          wheelDeclines: (atSameCount ? (state.night.wheelDeclines ?? 0) : 0) + 1,
          wheelDeclinesAtCount: state.night.count,
        },
        screen: state.screen.returnTo,
      };
    }

    case 'HOME':
      return { ...state, screen: { type: 'setup' } };

    case 'BROWSE':
      if (state.screen.type === 'browse') return state;
      return { ...state, screen: { type: 'browse' } };

    case 'BROWSE_CLOSE':
      if (state.screen.type === 'setup') return state;
      return { ...state, screen: { type: 'setup' } };

    case 'CUSTOM':
      if (state.screen.type === 'custom') return state;
      return { ...state, screen: { type: 'custom' } };

    case 'CUSTOM_CLOSE':
      if (state.screen.type === 'setup') return state;
      return { ...state, screen: { type: 'setup' } };

    case 'SET_STAGE_MODE':
      return { ...state, stageMode: event.value };

    default:
      return state;
  }
}