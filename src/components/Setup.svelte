<script lang="ts">
  import Icon from './Icon.svelte';
  import ModePicker from './ModePicker.svelte';
  import HeatMatrix from './HeatMatrix.svelte';
  import GoRow from './GoRow.svelte';
  import WarnBlock from './WarnBlock.svelte';
  import { MODES, type Mode, ALL_DECKS, DECKS, decksStore, DECK_META, decksFor, defaultDecksForMode, hasAdultDeck, loadDeck, loadCustom, load, noteStorageWrite, type DeckId } from '../lib/game.svelte';
  import { loadThemes, themeLines } from '../lib/themes';
  import { schedulePrefetchDecksIdle, prefetchGuardsAllow } from '../lib/pwa/prefetch.svelte';
  import { tick } from 'svelte';
  import SetupHeader from './setup/SetupHeader.svelte';
  import EmberBackdrop from './EmberBackdrop.svelte';
  import { haptics } from '../lib/haptics';
  // counts/matrix read $decksStore (reactive registry #24): loadDeck publishes
  // there, so deriveds re-run natively — no hand-bumped counter proxy. Decks
  // still load lazily after first paint (bundle slice B).
  // Offline prefetch (design-offline-prefetch): the old onMount loadAllDecks() warmed
  // all 8 decks speculatively on every setup mount (~1MB, data-saver included). Speculative
  // warming now waits for the deck selection to settle and loads only the chosen decks,
  // under quota/saveData guards (see lib/pwa/prefetch.svelte.ts). Opening Advanced is
  // explicit intent for the full matrix counts, so HeatMatrix loads everything on open.
  import { NEGOTIATION_GATE, type Card, type HeatLevel } from '../lib/schema';
  import { setupZeroCards, setupSafewordRequired } from '../lib/setup-pool';

  let {
    names = $bindable(),
    mode = $bindable(),
    decks = $bindable(),
    safeword = $bindable(),
    heatCeiling = $bindable(),
    adultConsent = $bindable(),
    resumeConsentPending = $bindable(),
    strikeOut = $bindable<string[]>([]),
    setMode,
    toggleDeck,
    resumeLabel = '',
    onResume,
    onRestart,
    onStart,
    onBrowse,
    onPtp,
    onCustom,
    onGames,
    onPrivacy,
    onRecord,
    seedsPlanted = 0,
    extraAdultContent = false,
    extraConsentRequired = false,
    onSeeds,
    starting = false,
    startError = '',
  }: {
    names: { a: string; b: string };
    mode: Mode;
    decks: DeckId[];
    safeword: string;
    heatCeiling: HeatLevel;
    adultConsent: boolean;
    resumeConsentPending?: boolean;
    strikeOut?: string[];
    setMode: (m: Mode) => void;
    toggleDeck: (id: DeckId) => void;
    resumeLabel?: string;
    onResume: () => void;
    onRestart: () => void;
    onStart: () => void;
    onBrowse?: () => void;
    onPtp?: () => void;
    onCustom?: () => void;
    onGames?: () => void;
    onPrivacy?: () => void;
    onRecord?: () => void;
    seedsPlanted?: number;
    /** fix300 #4/#5: adult content the deck gate cannot see (hot custom
     *  cards, a planted explicit wish) — surfaces the consent chip. */
    extraAdultContent?: boolean;
    /** …and whether starting is blocked until that opt-in is ticked. */
    extraConsentRequired?: boolean;
    onSeeds?: () => void;
    starting?: boolean;
    startError?: string;
  } = $props();

  let warn = $state(false);
  let ceilingRaised = $state(false);
  // ROUND-4 #8 (2026-12-12): with a resumable night present, the whole new-night form
  // (names/vibe/matrix) sat co-equal under the Resume pill, and its gradient-disabled
  // Start read tappable — two competing starts. Collapse the form behind a disclosure;
  // Resume is the single primary path. The go-row (consent chip + Start) stays mounted:
  // legacy resumed nights need the consent renewal there, and journeys drive it.
  let showFreshForm = $state(false);
  // DOCK B2 (2026-12-25, IA ruling: 5 iconed destinations in ONE row, zero clip at 320x568):
  // the secondary rail is five destination doors (Play / Browse / Wishes / New / Privacy).
  // Each door opens an accessible sub-panel anchored ABOVE the dock row; the sub-items keep
  // their original testids and handlers, so no test id was hidden, renamed, or duplicated.
  type DockId = 'play' | 'browse' | 'wishes' | 'new' | 'settings';
  let dockOpen = $state<null | DockId>(null);
  const toggleDock = (id: DockId) => {
    if (dockOpen === id) closeDock(id);
    else dockOpen = id;
  };
  // Closing the panel while focus sits inside it (toggle, outside click)
  // dropped focus to <body>; return it to the owning door like Escape does.
  function closeDock(id: DockId) {
    const panel = document.getElementById(`dock-panel-${id}`);
    const focusInside = !!panel && panel.contains(document.activeElement);
    dockOpen = null;
    if (focusInside) tick().then(() => (document.querySelector(`[data-testid="dock-${id}"]`) as HTMLElement | null)?.focus());
  }
  $effect(() => {
    if (!dockOpen) return;
    const id = dockOpen;
    // Move focus into the panel on open (WCAG 4.1.2) — the panel's buttons are the
    // original entries, so focus lands on real, reachable controls.
    tick().then(() => {
      (document.getElementById(`dock-panel-${id}`)?.querySelector('button') as HTMLElement | null)?.focus();
    });
  });
  // Clicking anywhere outside the dock row closes the open panel (a popover contract,
  // not a modal one — the row behind it stays live).
  function closeDockOutside(e: MouseEvent) {
    if (!dockOpen) return;
    const t = e.target;
    if (t instanceof Element && t.closest('.more')) return;
    closeDock(dockOpen);
  }
  function closeDockEscape(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !dockOpen) return;
    const id = dockOpen;
    dockOpen = null;
    // Return focus to the door that owns the panel, so keyboard users stay oriented.
    tick().then(() => (document.querySelector(`[data-testid="dock-${id}"]`) as HTMLElement | null)?.focus());
  }
  // Land at the top (2026-11-25). The setup column is a scroll container, and the S23 play-test
  // showed it opening mid-page (the resume button cut off at the top) — a restored scroll
  // position from a previous visit, not a layout fault. A returning user should see the brand
  // and headline first, never a half-scrolled setup.
  function landAtTop(node: HTMLElement) {
    node.scrollTop = 0;
    try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch { /* ignore */ }
  }
  const adultSelected = $derived(hasAdultDeck(decks) || extraAdultContent);
  const consentRequired = $derived(hasAdultDeck(decks) || extraConsentRequired);
  // Zero-card Start (P0): Extreme at ceiling <=6 / Mindfuck at <=7 showed
  // "0 cards" yet Start stayed enabled and the night instantly ended.
  // Only block when zero is KNOWN: every selected deck is loaded (an
  // unloaded deck is unknown, not empty - saveData may skip the mount
  // load) and no eligible custom card rescues the pool. The lifecycle
  // re-checks the real pool after loading, before anything is cleared.
  // fix200 #9: pool math lives in lib/setup-pool — the pool is selected
  // decks + custom cards (what draw() deals from), in both directions.
  const poolInput = $derived.by(() => ({
    decks: [...decks],
    loaded: $decksStore,
    custom: loadCustom(),
    heatCeiling,
    retired: load().retired,
    strikeOut: [...strikeOut],
    adultConsent,
  }));
  const zeroCards = $derived(setupZeroCards(poolInput));
  const canStart = $derived(names.a.trim().length > 0 && names.b.trim().length > 0
    && decks.length > 0 && (!consentRequired || adultConsent) && !zeroCards && !starting);
  // Safeword gate reachability (P0): tonight can actually DEAL a level>=7 card —
  // some selected deck holds one at/under the ceiling. The deal itself is gated
  // in the reducer; this only decides whether setup warns + offers the field.
  const safewordRequired = $derived(setupSafewordRequired(poolInput, NEGOTIATION_GATE));
  const poolHasTags = $derived(decks.some((id) => $decksStore[id]?.cards.some((c: Card) => c.tags?.length)));
  // APK surfaces have no Web Push (Capacitor WebView, no FCM bridge — #6 verdict 2026-12-16):
  // the honest signal is counted rooms whose stored turn is yours.
  const waitingLine = $derived.by(() => {
    try {
      const id = JSON.parse(localStorage.getItem('ember.identity.v1') || 'null') as { rooms?: { seat?: string; turn?: string | null }[] } | null;
      const n = (id?.rooms ?? []).filter((r) => r.turn && r.turn === r.seat).length;
      return n > 0 ? `${n} room${n === 1 ? '' : 's'} waiting on you — open Two phones when you're ready` : '';
    } catch { return ''; }
  });
  // Returning-couple line (#15/#18): counted facts only, from the persisted book + themes record.
  const returningLine = $derived.by(() => {
    try {
      const persisted = JSON.parse(localStorage.getItem('ember.v1') || 'null') as { nights?: unknown[] } | null;
      const n = Array.isArray(persisted?.nights) ? persisted.nights.length : 0;
      if (n < 2) return '';
      const tl = themeLines(loadThemes());
      return `night #${n + 1} of yours${tl.length ? ` · ${tl[0]}` : ''}`;
    } catch { return ''; }
  });
    const deckCards = (id: DeckId, loaded: Partial<Record<DeckId, { cards: unknown[] }>>) => DECK_META[id as Exclude<DeckId, 'custom'>]?.cards ?? loaded[id]?.cards.length ?? 0;
    /* MEASURED 2026-11-28, owner misread the counter: "I thought we had way more cards". The pill said
       '600 / 600 cards in reach' for Mixup at ceiling 6. Every number there was true — 600 of the 600
       cards in the SELECTED decks are under the ceiling — but 'X / Y cards in reach' reads as 'the app
       has Y cards', so the library looked like 600 when it is 800 today and 1,400 once the extreme
       deck lands. Both facts are worth keeping: the reachable count is what tonight draws from, the
       library total is what the app actually holds. Computed from DECKS, never hardcoded, because the
       next deck to land changes it. */
    const libraryTotal = $derived.by(() => { const loaded = $decksStore; return ALL_DECKS.reduce((sum, id) => sum + deckCards(id, loaded), 0); });

  // --- ITEM 1 (owner task 1794520593112, 2026-11-20) -------------------------------
  // ONE primary selector: the 4 vibe tiles. The 6 deck pills are DEMOTED to an "Advanced"
  // disclosure with explicit precedence copy, because both sets chose content and both
  // offered Inferno — setMode overwrites `decks`, toggleDeck edits it: two controls, one
  // state, no stated order. The vibe tiles now own that order and say so.
  const vibeDecks = $derived(decksFor(mode));
  // A first-load selection is the vibe's NON-ADULT default (audit 2026-12-14 #4):
  // that is still "Tonight:", not "Your decks" — overrides differ from BOTH the
  // full vibe set and the consent-filtered default.
  const sameDecks = (a: DeckId[], b: DeckId[]) => a.length === b.length && b.every((d) => a.includes(d));
  const customDecks = $derived(!sameDecks(decks, vibeDecks) && !sameDecks(decks, defaultDecksForMode(mode)));
  const modeName = $derived(MODES.find((m) => m.id === mode)?.name ?? 'the vibe');
  const deckSummary = $derived.by(() => decks.map((d) => DECK_META[d as Exclude<DeckId, 'custom'>]?.name ?? d).join(' · '));
  const infernoVibe = $derived(mode === 'inferno');
  // OWNER RULING 2026-11-28: Extreme is its own vibe (board 1794520594375). Like Inferno it is one
  // fixed deck, so the deck chips are disabled for it; unlike Inferno every card is level 7-10, so
  // selecting it also lifts the ceiling instead of opening to zero cards.
  const extremeVibe = $derived(mode === 'extreme');
  // MINDFUCK WIRING 2026-12-04 (kick 8 item 1): its own fixed-deck vibe like Extreme — deck chips
  // disabled, and selecting it lifts the ceiling to 8 (every card is heat 8-10; default ceiling 6
  // would open the tile to zero cards).
  const mindfuckVibe = $derived(mode === 'mindfuck');
  const fixedVibe = $derived(infernoVibe || extremeVibe || mindfuckVibe);

  // Why the button is disabled, said RIGHT THERE instead of leaving a mystery disabled button.
  const startReason = $derived(
    names.a.trim() && names.b.trim()
      ? decks.length === 0
        ? 'Pick at least one deck to start.'
        : consentRequired && !adultConsent
          ? 'Confirm you’re both 18+ and opting in.'
          : zeroCards
            ? 'No cards at this heat — raise the ceiling or pick another deck.'
            : starting
              ? 'Starting…'
              : startError
      : names.a.trim() || names.b.trim()
        ? 'Add the other name to start.'
        : 'Add both names to start.',
  );

  // Mount-default selection loads immediately (guard permitting): the matrix
  // counters and rows are meaningless until the chosen decks are resident, and
  // waiting for settle+idle left them at zero for seconds (setup-item1 CI red).
  // This is chosen-decks-only intent, not the old speculative loadAllDecks;
  // cache warming/badge verification still waits for settle+idle below, and
  // saveData/quota contexts skip this entirely (honest Online-only badge).
  let mountDefaultLoaded = false;
  $effect(() => {
    if (mountDefaultLoaded) return;
    mountDefaultLoaded = true;
    const ids = [...decks];
    void (async () => {
      if (!(await prefetchGuardsAllow())) return;
      for (const id of ids) {
        if (id !== 'custom' && !DECKS[id]) void loadDeck(id);
      }
    })();
  });
  // Selection INTENT loads immediately: tapping a vibe/pill is the user choosing
  // content, and the counters must be truthful the moment they look (consent-release
  // pins reachable counts right after a mode tap). Only the mount-default selection
  // is speculative warming, and that stays on the guarded idle path below.
  let lastIntentKey = '';
  $effect(() => {
    const ids = [...decks];
    const key = ids.join(',');
    if (!lastIntentKey) {
      lastIntentKey = key;
      return;
    }
    if (key === lastIntentKey) return;
    lastIntentKey = key;
    for (const id of ids) {
      if (id !== 'custom' && !DECKS[id]) void loadDeck(id);
    }
  });
  // Settled-selection prefetch: re-arms on every decks change; only a selection
  // stable for 1.5s reaches the idle scheduler (research-spec condition 1).
  $effect(() => {
    const ids = [...decks];
    const t = setTimeout(() => schedulePrefetchDecksIdle(ids), 1500);
    return () => clearTimeout(t);
  });
</script>

<div class="wrap enter" data-vibe={mode} use:landAtTop>
  <!-- same entry atmosphere as the age gate and splash; lighter here because setup is text-dense -->
  <EmberBackdrop strength={0.82} calm vibe={mode} heat={heatCeiling} />
  <SetupHeader bind:names {resumeLabel} {resumeConsentPending} bind:showFreshForm {onResume} {onRestart} />

  {#if !resumeLabel || showFreshForm}

  <!-- ITEM 1: ONE primary selector. The vibe tiles choose the content; the deck pills are
       demoted to an "Advanced" disclosure and the copy says which one wins. -->
  <ModePicker bind:mode bind:heatCeiling bind:ceilingRaised bind:warn {customDecks} {deckSummary} {modeName} {returningLine} {waitingLine} {setMode} />
  {/if}

  <!-- ORDER (2026-12-30 re-audit): heat/count/Advanced BEFORE Start — the controls
       that change what starting means are read before the primary action, not after it. -->
  {#if !resumeLabel || showFreshForm}
  <!-- THE SURFACE (2026-11-28, #59 option C 2026-12-23): the matrix IS the edge, and fine deck
       control is the one closed-by-default "Advanced" disclosure inside it (per-deck rows), so the
       default page stays one screen and the vibe stays the only selector on the surface. -->
  <div class="matrix-inline" data-testid="matrix-inline">
    <HeatMatrix bind:heatCeiling {decks} modeName={customDecks ? null : modeName} vibeDecks={customDecks ? null : vibeDecks} libraryTotal={libraryTotal} onToggle={(id) => { ceilingRaised = false; toggleDeck(id); }} locked={fixedVibe} compact decksCollapsed />
  </div>
  {/if}

  <!-- WarnBlock + GoRow MUST stay outside the collapsed fresh-form block above: GoRow self-hides
       on a resumed night unless resumeConsentPending is set, and a legacy adult night needs the
       consent chip + notice + Start reachable there (tests/consent-release.journey.mjs,
       tests/resume-consent.journey.mjs). ae2fc1e moved them inside and dead-ended legacy resumes. -->
  <WarnBlock {warn} {mindfuckVibe} {extremeVibe} />
  <GoRow bind:resumeConsentPending bind:adultConsent bind:safeword bind:strikeOut {resumeLabel} {showFreshForm} {heatCeiling} {adultSelected} {canStart} {startReason} {safewordRequired} {poolHasTags} onStart={() => { haptics.start(); onStart(); }} />

  <!-- Safety rails shown before a night. Soften and Never again live in the dock under
       the card. The heat ceiling is chosen here (default 6) and draw() enforces it with
       `clampLevel(c.level) <= ceiling`. Adult decks also require the explicit mutual
       opt-in above. Pause/resume is available on the play screen and is verified by
       tests/consent-release.journey.mjs rather than duplicated in this compact panel. -->
  <!-- ITEM 1: the safety rails + the call to action share one row. On a phone they stack
       (rails, then the reason, then the button). On a wide screen they sit side by side,
       which is what pulls the Start button back above the fold: MEASURED at 1280x900 the
       button sat at y=906..960 (below the 900 fold) and at 1280x720 at y=821..875, while
       the pre-ITEM-1 baseline had it visible at y~589 on a 1280x720 screen. -->
  <!-- ONE THUMB FOR THE LAST DECISION. The consent checkbox and the Start button were two stacked blocks
       with a paragraph between them; they are one row now, with the real <input type=checkbox> inside the
       chip (so tests and screen readers still get a checkbox) and the reason line underneath. -->
  <!-- ONE THUMB, ONE LINE (2026-11-28). This block measured 166px stacked: chip, reason paragraph, button.
       The chip and the button now share a row (the chip carries the real checkbox, so tests and screen
       readers still get one), with the reason and the safety detail as a single slim line beneath. -->
  <!-- The secondary entries keep every handler and testid but sit in a two-column grid, so the fold ends after Start. -->
  <!-- DOCK B2: five destination doors in one row; each opens an accessible sub-panel anchored
       above the dock row. Sub-items keep their ORIGINAL testids and handlers (games-open, browse-open,
       ptp-open, custom-open, record-open, privacy-open, seeds-open) — the doors are the new layer. -->
  <div class="more" data-testid="more">
    <button class="browse-btn door primary" class:open={dockOpen === 'play'} data-testid="dock-play"
      onclick={onGames} title="spin the wheel, shoot, and play the closeness games">
      <Icon name="challenge" size={15} /><span class="blbl">Play a game</span><span class="bsm">Play</span>
    </button>
    <button class="browse-btn door" class:open={dockOpen === 'browse'} data-testid="dock-browse"
      onclick={onBrowse} title="flip through any deck without starting a night">
      <Icon name="truth" size={15} /><span class="blbl">Browse decks</span><span class="bsm">Browse</span>
    </button>
    <button class="browse-btn door" class:planted={seedsPlanted > 0} class:open={dockOpen === 'wishes'} data-testid="dock-wishes"
      aria-label={seedsPlanted > 0 ? `Wishes — ${seedsPlanted} sealed` : 'Wishes'}
      onclick={onSeeds} title="each of you writes one wish the other won't see — it arrives tonight as a card, and they find out it was you at the end">
      {#if seedsPlanted > 0}<span class="wish-badge" aria-hidden="true">{seedsPlanted}</span>{/if}
      <Icon name="request" size={15} /><span class="blbl">Wishes</span><span class="bsm">Wishes</span>
    </button>
    <button class="browse-btn door" class:open={dockOpen === 'new'} data-testid="dock-new"
      aria-haspopup="true" aria-expanded={dockOpen === 'new'} aria-controls="dock-panel-new"
      onclick={() => toggleDock('new')} title="write a card, keep the record, or pass the phone">
      <Icon name="heart" size={15} /><span class="blbl">New</span><span class="bsm">New</span>
    </button>
    <button class="browse-btn door" class:open={dockOpen === 'settings'} data-testid="dock-settings"
      onclick={onPrivacy} title="export, import, or delete everything Ember stores">
      <Icon name="expand" size={15} /><span class="blbl">Privacy &amp; data</span><span class="bsm">Privacy</span>
    </button>

    <!-- Sub-panels: mounted so the testids are never hidden/deceptive; inert + display:none while
         their door is closed, so they are never off-screen bait — they exist only as the open state. -->
    <div class="dock-panel" id="dock-panel-play" role="group" aria-label="Play" class:open={dockOpen === 'play'} inert={dockOpen !== 'play'}>
      <button class="browse-btn" onclick={onGames} data-testid="games-open" title="spin the wheel, shoot, and play the closeness games">
        <Icon name="challenge" size={15} /> <span class="blbl">Play a game</span><span class="bsm">Play</span>
      </button>
    </div>
    <div class="dock-panel" id="dock-panel-browse" role="group" aria-label="Browse" class:open={dockOpen === 'browse'} inert={dockOpen !== 'browse'}>
      <button class="browse-btn" onclick={onBrowse} data-testid="browse-open" title="flip through any deck without starting a night">
        <Icon name="truth" size={15} /> <span class="blbl">Browse decks</span><span class="bsm">Browse</span>
      </button>
    </div>
    <div class="dock-panel" id="dock-panel-wishes" role="group" aria-label="Wishes" class:open={dockOpen === 'wishes'} inert={dockOpen !== 'wishes'}>
      <button class="browse-btn planted" class:on={seedsPlanted > 0} onclick={onSeeds} data-testid="seeds-open" aria-label={seedsPlanted > 0 ? `Planted — ${seedsPlanted} sealed` : 'Plant a wish'} title="each of you writes one wish the other won't see — it arrives tonight as a card, and they find out it was you at the end">
        <Icon name="request" size={15} /> <span class="blbl">{seedsPlanted > 0 ? `Planted — ${seedsPlanted} sealed` : 'Plant a wish'}</span><span class="bsm">Wishes</span>
      </button>
    </div>
    <div class="dock-panel" id="dock-panel-new" role="group" aria-label="New" class:open={dockOpen === 'new'} inert={dockOpen !== 'new'}>
      <button class="browse-btn" onclick={onCustom} data-testid="custom-open" title="write your own cards — dealt into every mode">
        <Icon name="heart" size={15} /> <span class="blbl">Write a card</span><span class="bsm">Write</span>
      </button>
      <button class="browse-btn" onclick={onPtp} data-testid="ptp-open" title="pass-the-phone: private cards each player reads alone">
        <Icon name="skip" size={15} /> <span class="blbl">Pass the phone</span><span class="bsm">Pass</span>
      </button>
      <button class="browse-btn" onclick={onRecord} data-testid="record-open" title="what you two have kept: counted, never scored"><Icon name="target" size={15} /><span class="blbl">the record</span><span class="bsm">Record</span></button>
    </div>
    <div class="dock-panel" id="dock-panel-settings" role="group" aria-label="Privacy &amp; data" class:open={dockOpen === 'settings'} inert={dockOpen !== 'settings'}>
      <button class="browse-btn" onclick={onPrivacy} data-testid="privacy-open" title="export, import, or delete everything Ember stores">
        <Icon name="heart" size={15} /> <span class="blbl">Privacy &amp; data</span><span class="bsm">Privacy</span>
      </button>
    </div>
  </div>

</div>

<svelte:window onclick={closeDockOutside} onkeydown={closeDockEscape} />

<style>
  .wrap {
    flex: 1;
    /* Dark felt play field (Fred 2026-12-30): setup is dealt on the same table
       as the card and games — no cream sheet, no brown ink. Felt + vignette live
       on #app (app.css), hero figures breathe behind at the edges, and this
       column carries only ember light: a warm crown over the headline and a low
       glow under Start, so the eye falls brand -> names -> vibe -> fire. */
    margin: 0;
    color: var(--ink);
    --room-glow: var(--ember);
    --room-glow-2: var(--pink);
    background:
      radial-gradient(95% 52% at 50% -6%, color-mix(in srgb, var(--room-glow) 12%, transparent), transparent 66%),
      radial-gradient(75% 42% at 50% 106%, color-mix(in srgb, var(--room-glow-2) 10%, transparent), transparent 70%),
      linear-gradient(180deg, transparent 55%, color-mix(in srgb, var(--bg) 42%, transparent));

    display: flex; flex-direction: column; justify-content: safe center; align-items: center;
    /* ITEM 1: tightened 14px -> 12px. The screen grew a teaching line and a safety-rails
       panel, and the measurement showed the Start button pushed to y=809..863 in an
       844-tall .wrap scroll container — i.e. the primary CTA fell below the fold. The
       rail panel and the summary line pay for it back (see .rails below). */
    gap: clamp(12px, 2.4vmin, 24px);
    /* S23 play-test defect 1 (2026-11-10), CORRECTED 07:1xZ. Two attempts, only one works:
       (1) env(safe-area-inset-top) does NOT help here — MainActivity sets
           SYSTEM_UI_FLAG_FULLSCREEN, which hides the status bar entirely, so the inset
           resolves to 0 and max(clamp(16px,3vmin,40px), 0) is byte-identical padding.
       (2) The real cause: this column's content is TALLER than the viewport, and
           `justify-content: center` centres an OVERFLOWING flex box — which pushes the
           first row above the scroll origin, so it is unreachable by scrolling, not merely
           hidden. `safe center` is the spec-correct answer: centre when the content fits,
           fall back to start alignment when it overflows. Keeps the desktop look, fixes the APK.
       Regression test: uiautomator dump -> the h1 bounds top must be > 0. */
    /* CUTOUT (2026-11-25): the S23's front camera is a centred punch-hole and the brand line sat
       24px from the top edge, i.e. straight under it. env(safe-area-inset-top) is 0 in this WebView
       (the activity draws fullscreen), so the clearance has to be an explicit floor, not a max()
       that resolves to the old 16-24px clamp. */
    padding: clamp(16px, 3vmin, 40px); padding-top: calc(var(--safe-top) + clamp(16px, 3vmin, 40px)); /* surface fills to the glass; brand clears the punch-hole */
    z-index: 1; overflow-y: auto;
    position: relative;
  }
  /* Content paints ABOVE the entry backdrop. The backdrop is an absolutely positioned
     first child, so static siblings painted UNDER it: in landscape the hero glow sat on
     the right column and washed "Start the night" (enabled=true) to grey-on-orange (S21
     capture 2026-12-22). No extra specificity, so the sticky .more rule still wins. */
  .wrap > :global(*:not(.hero-bg)) { position: relative; z-index: 1; }
  /* vibe-reactive room light (11/10): the whole table re-lights with the pick */
  .wrap[data-vibe='chill'] { --room-glow: var(--p1); --room-glow-2: var(--ember-soft); }
  .wrap[data-vibe='heat'] { --room-glow: var(--ember); --room-glow-2: #ff3d2e; }
  .wrap[data-vibe='all'] { --room-glow: var(--ember); --room-glow-2: #b04dff; }
  .wrap[data-vibe='inferno'] { --room-glow: #ff3d2e; --room-glow-2: var(--ember); }
  .wrap[data-vibe='extreme'] { --room-glow: #b04dff; --room-glow-2: #ff2e88; }
  .wrap[data-vibe='mindfuck'] { --room-glow: #ff2e88; --room-glow-2: #b04dff; }
  /* ITEM 1: the one plain teaching line. */

  /* Measured on the S23: the label + 'start fresh' wrapped to two lines and cost 107px. One line now, and
     the label truncates rather than pushing the row taller (the count is repeated on the play screen). */
  /* UX-12: quiet link-style discard for a stale night */

  /* ITEM 1: each name field is a labelled PLAYER block. The label carries that player's
     name in their colour once it is typed, so the old unexplained dots now mean something. */
  /* font-scale 1.3: player names must never silently truncate — wrapping to a
     second line beats losing whose name it is. */

  /* ITEM 1: the rails and the call to action share a row on wide screens so the Start
     button stays above the fold. Measured before this rule: at 1280x900 the button sat
     at y=906..960 (below the fold) and at 1280x720 at y=821..875. */
  /* .wrap is a flex row, so a wide child (the horizontal chip strip is ~700px of content) becomes the flex
     item's MIN-CONTENT width and the whole matrix starts off-screen to the left. min-width:0 + width:100%
     lets it shrink to the screen and carry its own horizontal scroller. */
  .matrix-inline { width: 100%; min-width: 0; max-width: 100%; }
  /* Phone widths: the 1-10 tick row under the heat rail is 7px - below any legibility
     floor. The visible "Heat ceiling" label and the "N of 10" value stay. */
  @media (max-width: 420px) { .matrix-inline :global(.mx-scale) { display: none; } }
  .browse-btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
    /* 44px floor: the 2026-11-25 compaction had these at 33px, which is below both the WCAG
       2.5.5 (44x44) and Android (48dp) guidance. Accessibility outranks the last few pixels of
       fold budget — the primary CTA stays above the fold either way. */
    min-height: 44px;
    min-width: 44px;
    /* UX rescue 2026-12-25: these read as real navigation tabs — icon + short label
       on a quiet tinted plate — not a bare word list. Full-bleed gradient footer
       keeps them grounded against the hero photo. */
    padding: 8px 8px 7px; border-radius: 12px;
    background: color-mix(in srgb, var(--shell-stock) 72%, transparent);
    border: 1px solid var(--edge); color: var(--ink);
    font-size: clamp(11.5px, 1.5vmin, 13px); font-weight: 650; text-align: center;
    transition: all 0.2s var(--spring);
  }
  /* Row 18 (round 2): at phone widths the full labels clipped mid-word in the first viewport
     ("Write a car…") and read as an overflow bug rather than a scroll affordance. Short labels
     keep every visible button whole at <=430px; the scroller and its mask carry the remainder. */
  .bsm { display: none; }
  @media (max-width: 430px) {
    .browse-btn .blbl { display: none; }
    .browse-btn .bsm { display: inline; }
    .browse-btn { padding: 11px 10px; }
  }
  /* ONE swipeable row (2026-11-25). As a 2-column grid these five entries cost three rows and the
     first page still scrolled ~35px with a resumed night — the exact "unnecessary scroll" the owner
     reported. A single horizontal row keeps every entry reachable with one thumb swipe and pulls the
     whole page inside the fold. The mask is the affordance that says "there is more to the right". */
  /* UX pass 2026-12-15: un-clipped. The single horizontal scroller cut the last entries mid-word
     (measured: 'Priva…' at 390px) behind a fade. A small wrap keeps every entry whole and visible
     at phone widths — no mask, no horizontal scroll. */
  .more {
    /* composition: pin the entries to the bottom so the empty space sits above a
       deliberate footer instead of under an orphaned nav */
    margin-top: auto;
    display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 6px;
    /* Consent's heat preflight makes this column taller than base Setup. Without a hard
       basis, the flex column shrinks the horizontal scroller to 0px and its 44px buttons
       overflow the scroll container, leaving games-open unclickable below the fold. */
    flex: 0 0 auto; min-height: 44px;
    /* UI audit 2026-12-10 #6: sticky to the bottom of the scroll column keeps every entry
       reachable at any text scale; at scale 1.0 there is no scroll and nothing changes. */
    position: sticky;
    bottom: 0;
    z-index: 3;
    /* Full-bleed row (S23 audit 2026-12-22): the gradient used to be bounded by the row's
       min(92vw, 560px) width and painted a dark band with hard vertical edges on the warm page.
       The row itself now spans the viewport (the negative inline margin cancels .wrap's padding,
       so it adds no horizontal scroll) and carries the gradient edge to edge; the buttons stay
       inset by the row's padding. Desktop and landscape reset the width/background below. */
    width: 100vw;
    margin-inline: calc(50% - 50vw);
    padding-inline: clamp(12px, 4vw, 20px);
    background: none;
  }
  .more::-webkit-scrollbar { display: none; }
  .more > .browse-btn { flex: 0 0 auto; white-space: nowrap; }
  /* Balanced wrap (2026-12-22, on-device audit): at 360 CSS px the seven shortcuts wrapped
     6+1, orphaning "Wishes" on its own line. A ~25% basis forces 4+3 rows, still centred by
     justify-content, with every pill >= 44px. */
  @media (max-width: 430px) {
    /* DOCK B2 2026-12-25: five destinations in ONE row. One row is the IA, so the phone
       grid is five columns; doors stack icon over the short label because at 390x844 the
       height-780 column rule does not reach and an inline 12px "Wishes" (~63px) would not
       fit its 67px cell. At 320 the widest door is "Privacy" at 11px (~52px incl. padding)
       inside a 54px cell — it fits. (Measured after: zero clip, pin GREEN at 320x568.) */
    .more { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
    .more > .browse-btn { flex: none; width: 100%; max-width: none; }
    .more > .browse-btn.door { flex-direction: column; gap: 2px; font-size: 11px; }
  }

  /* Tall phones (2026-12-30 re-audit): at 390x844 the column ended at ADVANCED
     and ~85px of empty felt sat above the dock — margin-top:auto on .more
     parked ALL the slack in one dead band. On tall screens the slack is
     distributed between sections instead (space-between; the auto margin
     must go or it absorbs everything first). Overflow still falls back to
     start alignment, so scrolling screens are unchanged. */
  @media (min-height: 781px) and (max-width: 699px) {
    .wrap { justify-content: space-between; }
    .more { margin-top: 0; }
  }

  /* Phone-height budget (2026-11-25). Measured on a 393x851 viewport: five stacked pills plus
     four rail lines pushed the primary CTA past the fold, so the first screen scrolled for no
     reason. On short viewports the decorative intro line yields (the teaching line below it says
     the same thing in fewer words) and the column tightens, so setup fits one screen. */
  @media (max-height: 900px) {
    /* Phone ordering (2026-11-25). S23 reports 360x780 CSS px (1080x2340 @ density 480), and
       with a RESUMED night the column ran past the fold even after compaction: name fields,
       four vibe tiles, the Advanced disclosure and the rails summary all sat between the user
       and the only action that matters. `display: contents` lets the CTA and the details become
       direct children of the column, so order can put Start right under the vibe picker and
       leave the rails/Advanced/secondary entries below it — same DOM, same handlers, same
       testids; only the visual order changes on short screens. */
    /* .wrap is a flex row, so a wide child (the horizontal chip strip is ~700px of content) becomes the flex
     item's MIN-CONTENT width and the whole matrix starts off-screen to the left. min-width:0 + width:100%
     lets it shrink to the screen and carry its own horizontal scroller. */
  .matrix-inline { width: 100%; min-width: 0; max-width: 100%; }

    .more { order: 4; }
    .wrap { gap: 9px; padding-block: 14px; }
    .more { gap: 6px; }
    .browse-btn { padding: 9px 10px; font-size: 12px; gap: 6px; min-height: 44px; }
  }

  /* Landscape phones (<=460px tall). Measured 2026-11-25 at 780x360: the column needed 709px
     against a 360px fold, so the CTA sat at y=446 — completely off screen — and the four vibe
     tiles stacked two-by-two. Landscape is a real surface here: the Android manifest sets no
     screenOrientation, so the app rotates. One row of vibes, no blurbs, no brand, and the CTA
     lands inside the fold; the secondary entries stay below it. */
  @media (max-height: 460px) {
    .wrap { gap: 5px; padding-block: 6px; }

  }

  /* Very short phones (<=780 CSS px, e.g. 360x740). Measured: the last row of
     secondary entries still cost 54px more than the viewport, so trim padding and the
     disclosure summary rather than hiding any entry. */
  @media (max-height: 780px) {
    /* Last 50px with a RESUMED night on the S23 (360x780): once a name is typed its label
       repeats the input under it, and the deck summary is the longest text on screen. Both are
       redundant vertically, so they give up their second line rather than pushing the optional
       entries (and the page scroll) past the fold. Nothing is removed from the DOM. */
    /* B8: with the label (and its plate) gone, the thread svg struck across the field tops.
       Fade it out once typing starts on small screens instead of crossing the inputs. */
    .wrap { gap: 6px; padding-block: 9px; }
    .more { gap: 6px; }
    /* S23 is 360x780 CSS px: hiding the icons here turned the footer into 7 bare words.
       Stack a compact icon above the short label so every tab is recognisable at a glance. */
    .browse-btn { flex-direction: column; gap: 2px; padding: 5px 4px 4px; font-size: 11px; min-height: 44px; }
    .browse-btn :global(svg) { width: 15px; height: 15px; color: var(--ember-soft); }
  }
  .browse-btn:active { transform: scale(0.96); }
  .browse-btn:hover { color: var(--ink); border-color: var(--edge-strong); }
  .browse-btn.planted.on {
    border-color: var(--ember);
    color: var(--ink);
    box-shadow: 0 0 20px rgba(255, 122, 61, 0.18);
  }
  /* DOCK B2: the sealed-count badge on the Wishes door (the seeds-open entry inside the
     panel keeps its planted glow too). Doors are the only badge carriers, so position
     lives on .door. */
  .browse-btn.door { position: relative; }
  .browse-btn.door.open { color: var(--ink); border-color: var(--edge-strong); }
  .wish-badge {
    position: absolute; top: -5px; right: -3px;
    min-width: 17px; height: 17px; padding: 0 4px;
    display: inline-flex; align-items: center; justify-content: center;
    /* r13u: a wax TALLY dot, not a notification badge — deep ember seal, debossed
       numeral, struck edge (matches the door index strip). */
    border-radius: 9px 8px 10px 8px; background: color-mix(in srgb, var(--ember) 66%, #3a1508); color: #f7e8cd;
    font-family: var(--font-display, Georgia, serif); font-size: 11px; font-weight: 700; line-height: 1;
    box-shadow: inset 0 1px 1px rgba(255, 232, 188, 0.28), inset 0 -1px 2px rgba(0, 0, 0, 0.5), 0 1px 2px rgba(0, 0, 0, 0.45);
    text-shadow: 0 1px 0 rgba(0, 0, 0, 0.6);
  }

  /* SHORT SCREENS (2026-11-28). At 320x568 the content measured 676px in 534 and scrolled — the last size
     where the first screen was not one screen. Nothing interactive drops below its 44px floor here: what
     goes is the onboarding line (read once), the oversized headline, the name captions (the inputs keep
     their aria-labels) and the vertical air. Appended last on purpose — a media block placed before the
     rules it overrides loses to source order, which is how the first attempt "did nothing". */
  @media (max-height: 660px) {
    /* fontscale13-small pin (support #9): at 320x568 + system font_scale 1.3 the
       Start button sat 22px below the fold (bottom=590 in a 568 viewport) while
       the page itself did not scroll — unreachable CTA. Shave wrap/header gaps
       (~6 gaps x ~4px + header) to buy back >=37px at this breakpoint. */
    .wrap { gap: 4px; padding-bottom: 6px; }
    /* RESTORED 2026-12-16 (a371eeb deleted it with the stale `.hero h1` selector in the same
       list): at 320x568 this keeps the h1 at 19px on ONE line; without it the max-height:780
       clamp (22px) wraps the title to two lines -> header 61->84px -> 20px over the wrap
       (tap-targets gate, bisected 067f852=0 -> a371eeb=20). */
    .matrix-inline { margin-top: 4px; }
    .more { margin-top: 6px; }
  }
  /* W1 #473 visible count recipe adds a line at 320x568; reclaim vertical air (never
     touch-target height) so Linux CI font metrics cannot push the wrap into scroll. */
  @media (max-height: 660px) and (max-width: 340px) {
    .wrap { gap: 3px; padding-block: 3px; }
    .matrix-inline { margin-top: 0; }
    .more { margin-top: 0; }
  }

  /* LANDSCAPE (2026-11-28, found by the new per-viewport budget gate): at 780x360 the stacked layout
     exceeded the wrap by 162px and Start sat at y=457 in a 360px viewport. Landscape has width to spend and
     no height, so it becomes two columns: what you read on the left, what you act on the right. */
  @media (max-height: 480px) and (min-width: 640px) {
    .wrap {
      display: grid;
      /* MEASURED 2026-11-30 (landscape audit): this was `1fr 1fr`, and `1fr` keeps an automatic min-content
         floor — .names bottoms out at its 520px max-width and .go-row at ~270px, so the row measured 826px
         inside a 780px viewport and BODY CLIPPED IT: "Start the night" ran 46px off the right edge at the very
         780x360 size this layout exists for (worse at 666 and 640). Introduced by 6dbda59, the commit that
         claimed one screen at every supported size.

         Second measurement, on the S23 itself (CSS 640x360 with the wm-size override): proportional tracks
         fixed the clipping but the CTA column fell to ~205px and "Start the night" wrapped to THREE lines,
         spilling out of its 52px button and below the fold. So the CTA gets a FLOOR instead of a share —
         `minmax(0, 300px)` — and the left column takes the rest. Measured at 640, 666 and 780 wide: Start is
         223px, one line at the real 15px size, inside the viewport, no horizontal scroll, no overlap. */
      gap: 2px;
      padding-block: 2px;
      grid-template-columns: minmax(0, 1fr) minmax(0, 300px);
      grid-template-areas:
        "head matrix"
        "names matrix"
        "strip cta"
        "warn cta"
        "more more";
      column-gap: 20px;
      align-items: start;
    }
    /* Tracks only shrink if their children do; the fixed widths below are single-column sizes and would
       otherwise push straight back out of the column. Component roots (header, names, picker, warning,
       go-row) do not carry this component's scoping class, so the cap must be global to reach them —
       without it .picker stayed 480px wide inside a ~430px track and slid under Start. */
    .wrap > *, .wrap > :global(*:not(.hero-bg)) { min-width: 0; max-width: 100%; }
    .matrix-inline { grid-area: matrix; }
    /* Back to the quiet centered row: two columns, no full-bleed band (S23 audit 2026-12-22). */
    .more { grid-area: more; margin-top: 0; width: min(92vw, 560px); margin-inline: 0; padding-inline: 0; background: none; }
  }

  /* NAVIGATION IS NOT SELECTION (2026-11-28). The deck chips own the capsule; these are navigation and read
     as quiet text with an icon. Appended AFTER .browse-btn so the override actually wins — my first attempt
     sat before it and lost to source order, which is the same trap as the media query earlier. */
  /* r13m (setup jury x3: "bottom nav icons + labels read as flat digital menu rendering,
     no engraved/letterpress depth"): the doors stay QUIET (2026-11-28 ruling: navigation
     is not selection) but the row is now a PRESSED INDEX STRIP — a gold rule struck
     across the header of the block, and every label cut INTO the stock (dark up-shadow
     + lit lower lip) in the display serif. Weight unchanged, no pill, no fill. */
  .more { position: relative; }
  .more::before {
    content: '';
    position: absolute;
    left: 6%; right: 6%;
    top: -1px;
    height: 2px;
    pointer-events: none;
    background:
      linear-gradient(90deg, transparent, color-mix(in srgb, var(--gold) 34%, transparent) 18%, color-mix(in srgb, var(--gold) 46%, transparent) 50%, color-mix(in srgb, var(--gold) 34%, transparent) 82%, transparent);
    box-shadow: 0 1px 0 rgba(0, 0, 0, 0.65);
    opacity: 0.85;
  }
  .more > .browse-btn {
    border: 0;
    background: transparent;
    box-shadow: none;
    color: var(--ink-dim);
    font-family: var(--font-display, Georgia, serif);
    letter-spacing: 0.035em;
    text-shadow: 0 1px 0 rgba(0, 0, 0, 0.7), 0 -1px 0 rgba(255, 226, 178, 0.10);
    :global(svg) { filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.7)); }
    /* padding-inline-end 10→4 (next-50 A10): THIS rule wins the cascade at phone widths
       (specificity + appended last) — measured at 360px the row overflowed by 33px leaving
       a 17px peek sliver deep in the 44px fade. −4px × 7 items buys a >=28px peek
       (setup-item1 journey). min-width/min-height 44px floors from the base rule stand. */
    padding: 0 4px 0 2px;
    gap: 6px;
  }
  .more > .browse-btn:hover { color: var(--ink); }
  /* UX hierarchy 2026-12-25: 'Play a game' is the primary next-step on Setup, not a
     seventh identical grey tab. Placed last so it wins the flat-nav cascade above. */
  .more > .browse-btn.primary {
    /* Density 2026-12-30: filled gradient made Play a second primary competing
       with Start. Tinted outline keeps it first among doors, Start stays the CTA. */
    background: none;
    border: 0;
    color: var(--ember-soft);
    :global(svg) { color: var(--ember-soft); }
    font-weight: 800;
  }

  /* MEASURED 2026-12-09 (desktop 1424x800): .more stayed a 560px horizontal scroller even with
     ~1300px of free width, so 'the record' was half-clipped and Privacy & data + Plant a wish sat
     behind the mask with no scrollbar - the same unreachable-control class the topbar fix addressed,
     but in the footer. On pointer-sized viewports the row wraps instead: every entry visible, no
     hidden content. The phone layout (<=699px) is untouched - the scroller is a thumb gesture there
     and its snap behaviour is deliberate. */
  @media (min-width: 700px) {
    .more {
      flex-wrap: wrap; justify-content: center; row-gap: 6px;
      width: min(92vw, 700px); margin-inline: 0; padding-inline: 0; background: none; overflow-x: visible;
      mask-image: none; -webkit-mask-image: none;
    }
  }
  /* UX pass 2026-12-15: un-clipped wrap is the phone default (all 7 entries visible); on short
     screens (<=600px tall) the zero-scroll budget cannot take a second row, so fall back to the
     single-row scroller with the fade there. */
  /* DOCK B2: the five destinations fit one row at every short width (320: 5 x 54px doors +
     4 x 6px gaps inside the 320px full-bleed band), so the scroller and its 44px fade mask
     are gone. The tap-targets pin "dock doors have zero horizontal clipping" measures exactly
     this: scrollOver must be <= 1px. */
  @media (max-height: 600px) {
    .more { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); overflow-x: visible; mask-image: none; -webkit-mask-image: none; }
  }

  /* DOCK B2 sub-panels: one per destination, anchored above the sticky dock row (bottom:100%
     of .more). All five are mounted — the sub-item testids are never hidden or deceptive —
     but each is display:none + inert while its door is closed, so a closed panel is not
     off-screen bait; it is simply not there. One panel is open at a time; Escape returns
     focus to the owning door. */
  .dock-panel {
    position: absolute;
    bottom: calc(100% + 8px);
    left: 50%;
    transform: translateX(-50%);
    display: none;
    z-index: 4;
    flex-direction: column; gap: 6px;
    width: min(78vw, 220px);
    min-width: 180px;
    padding: 8px;
    border-radius: 14px;
    /* Grade 2026-12-31: 88%-opaque panel let the Start button ghost through
       the New sheet — read as a rendering bug. Fully opaque matte stock,
       ember-tinted edge, deeper shadow; scrim below dims the page behind. */
    background: var(--shell-stock);
    border: 1px solid color-mix(in srgb, var(--ember) 30%, var(--edge));
    box-shadow: 0 18px 44px rgba(0, 0, 0, 0.62), inset 0 1px 0 color-mix(in srgb, var(--ember-soft) 10%, transparent);
  }
  .dock-panel.open { display: flex; }
  /* Scrim: the panel's translateX makes it the containing block for fixed
     descendants, so size/centre the scrim on the panel and overshoot the
     viewport (200dvh) instead of inset:0. pointer-events:none keeps the
     existing popover contract — outside taps still close via the window
     handler, doors stay tappable. z-index:-1 sits behind the panel's
     buttons, above the page (panel is its own stacking context). */
  .dock-panel.open::before {
    content: '';
    position: fixed;
    left: 50%; top: 50%;
    width: 100vw; height: 200dvh;
    transform: translate(-50%, -50%);
    background: rgba(8, 5, 4, 0.58);
    z-index: -1;
    pointer-events: none;
  }
  .dock-panel .browse-btn {
    width: 100%;
    flex-direction: column; gap: 2px;
    font-size: 11px;
    padding: 6px 8px;
  }
  /* 320x568 floor (2026-12-25): the short-screen flex scroller gave each door width:100%
     (~294px), so 6 of 7 doors were 1800px off-screen horizontally while tap-targets stayed green
     via its inHScroller exemption. Keep all 7 doors wholly visible in one 44px row here;
     360/390 keep the team's 4-column x 2-row grid untouched. Long labels remain accessible
     via aria-label/title; the short .bsm + 15px icon are the visual label. */
  @media (max-height: 600px) and (max-width: 340px) {
    .more { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 1px;
      padding-inline: 2px; justify-content: center; overflow-x: visible;
      mask-image: none; -webkit-mask-image: none; }
    .more > .browse-btn { width: 100%; min-width: 44px; flex-direction: column; gap: 2px;
      padding: 4px 0; font-size: 11px; align-items: center; justify-content: center; }
    .more > .browse-btn .blbl { display: none; }
  }
</style>
