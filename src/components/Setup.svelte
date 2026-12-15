<script lang="ts">
  import Icon from './Icon.svelte';
  import HeatMatrix from './HeatMatrix.svelte';
  import { MODES, type Mode, ALL_DECKS, DECKS, decksStore, DECK_META, decksFor, defaultDecksForMode, hasAdultDeck, loadAllDecks, loadDeck, type DeckId } from '../lib/game.svelte';
  import { prefetchState, prefetchBadgeLabel, schedulePrefetchDecksIdle, prefetchGuardsAllow } from '../lib/pwa/prefetch.svelte';
  import { onMount, tick } from 'svelte';
  // counts/matrix read $decksStore (reactive registry #24): loadDeck publishes
  // there, so deriveds re-run natively — no hand-bumped counter proxy. Decks
  // still load lazily after first paint (bundle slice B).
  // Offline prefetch (design-offline-prefetch): the old onMount loadAllDecks() warmed
  // all 8 decks speculatively on every setup mount (~1MB, data-saver included). Speculative
  // warming now waits for the deck selection to settle and loads only the chosen decks,
  // under quota/saveData guards (see lib/pwa/prefetch.svelte.ts). Opening Advanced is
  // explicit intent for the full matrix counts, so that path still loads everything.
  import { NEGOTIATION_GATE, type Card, type HeatLevel } from '../lib/schema';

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
    onSeeds,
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
    onSeeds?: () => void;
  } = $props();

  let warn = $state(false);
  let railsOpen = $state(false);
  /** Safeword hint (#8449 sev4): the hint used to be inert text pointing into
   *  the collapsed safety rails — the input was unreachable as presented.
   *  Clicking the hint now opens the rails and focuses the field. */
  async function focusSafeword() {
    railsOpen = true;
    await tick();
    document.querySelector<HTMLInputElement>('[data-testid="safeword-input"]')?.focus();
  }
  let ceilingRaised = $state(false);
  // 'start fresh instead' sits one thumb-width under 'Resume your night' and throws away a night
  // in progress. It now asks first (2026-11-25); the confirm is inline so it never leaves setup.
  let freshArmed = $state(false);
  // ROUND-4 #8 (2026-12-12): with a resumable night present, the whole new-night form
  // (names/vibe/matrix) sat co-equal under the Resume pill, and its gradient-disabled
  // Start read tappable — two competing starts. Collapse the form behind a disclosure;
  // Resume is the single primary path. The go-row (consent chip + Start) stays mounted:
  // legacy resumed nights need the consent renewal there, and journeys drive it.
  let showFreshForm = $state(false);
  // Land at the top (2026-11-25). The setup column is a scroll container, and the S23 play-test
  // showed it opening mid-page (the resume button cut off at the top) — a restored scroll
  // position from a previous visit, not a layout fault. A returning user should see the brand
  // and headline first, never a half-scrolled setup.
  function landAtTop(node: HTMLElement) {
    node.scrollTop = 0;
    try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch { /* ignore */ }
  }
  // UX-1 (audit 2026-11-10): on Inferno select, the inline warning mounts below the fold —
  // bring it into view so the state change is visible feedback, not a silent no-op.
  function warnReveal(node: HTMLElement) {
    node.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  const adultSelected = $derived(hasAdultDeck(decks));
  const eligibleCount = $derived.by(() => decks.reduce((sum, id) =>
    sum + ($decksStore[id]?.cards.filter((card) => card.level <= heatCeiling).length ?? 0), 0));
  const canStart = $derived(names.a.trim().length > 0 && names.b.trim().length > 0
    && decks.length > 0 && (!adultSelected || adultConsent));
  // Safeword gate reachability (P0): tonight can actually DEAL a level>=7 card —
  // some selected deck holds one at/under the ceiling. The deal itself is gated
  // in the reducer; this only decides whether setup warns + offers the field.
  const safewordRequired = $derived.by(() => heatCeiling >= NEGOTIATION_GATE && decks.some((id) => $decksStore[id]?.cards.some((c: Card) => c.level >= NEGOTIATION_GATE && c.level <= heatCeiling)));
  // Strike-out tags (top50-v2 #6 consumer): the 16-tag limits taxonomy from
  // docs/content-tags.md, grouped so a person can scan them in one screen.
  // Shown only when tonight's pool actually carries tags (extreme, today).
  const TAG_GROUPS = [
    { label: 'Bodies', tags: ['toys', 'hands-mouth-only', 'penetration', 'oral', 'anal'] },
    { label: 'Dynamics', tags: ['power-play', 'watched', 'watching', 'blindfold', 'restraint'] },
    { label: 'Exposure', tags: ['underwear-on', 'photos-video', 'outside-bedroom'] },
    { label: 'Talk', tags: ['dirty-talk', 'role-play', 'teasing-denial'] },
  ];
  const poolHasTags = $derived(decks.some((id) => $decksStore[id]?.cards.some((c: Card) => c.tags?.length)));
  function toggleTag(tag: string) {
    strikeOut = strikeOut.includes(tag) ? strikeOut.filter((x) => x !== tag) : [...strikeOut, tag];
  }
  // Install first-run card (below the fold, after the rail): shows until dismissed
  // or installed. Button mirrors Privacy's rule — enabled only by a genuine
  // deferred prompt captured in main.ts, one-shot.
  let installDismissed = $state(localStorage.getItem('ember.install-card-dismissed') === '1');
  let cardInstalled = $state(!!window.__emberInstalled || window.matchMedia?.('(display-mode: standalone)').matches === true);
  let cardInstallReady = $state(!!window.__emberInstallPrompt);
  let cardInstallMsg = $state('');
  const showInstallCard = $derived(!installDismissed && !cardInstalled);
  onMount(() => {
    const onPrompt = () => { cardInstallReady = true; };
    const onInstalled = () => {
      cardInstalled = true;
      cardInstallReady = false;
      window.__emberInstallPrompt = null;
      try { localStorage.setItem('ember.install-card-dismissed', '1'); } catch { /* private mode */ }
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); };
  });
  async function promptInstallCard() {
    const p = window.__emberInstallPrompt;
    if (!p || cardInstalled) return;
    await p.prompt();
    const choice = await p.userChoice.catch(() => ({ outcome: 'dismissed' as const }));
    window.__emberInstallPrompt = null;
    cardInstallReady = false;
    cardInstallMsg = choice.outcome === 'accepted' ? 'Installing Ember…' : 'No problem — install any time from Privacy & data.';
  }
  function dismissInstallCard() {
    installDismissed = true;
    try { localStorage.setItem('ember.install-card-dismissed', '1'); } catch { /* private mode */ }
  }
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
  let advancedOpen = $state(false);
  const vibeDecks = $derived(decksFor(mode));
  // A first-load selection is the vibe's NON-ADULT default (audit 2026-12-14 #4):
  // that is still "Tonight:", not "Your decks" — overrides differ from BOTH the
  // full vibe set and the consent-filtered default.
  const sameDecks = (a: DeckId[], b: DeckId[]) => a.length === b.length && b.every((d) => a.includes(d));
  const customDecks = $derived(!sameDecks(decks, vibeDecks) && !sameDecks(decks, defaultDecksForMode(mode)));
  const modeName = $derived(MODES.find((m) => m.id === mode)?.name ?? 'the vibe');
  const deckSummary = $derived.by(() => decks.map((d) => $decksStore[d]?.name ?? d).join(' · '));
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
        : adultSelected && !adultConsent
          ? 'Confirm you’re both 18+ and opting in.'
          : ''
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
  $effect(() => {
    if (advancedOpen) void loadAllDecks();
  });
</script>

<div class="wrap enter" use:landAtTop>

  <header>
    <div class="brand" aria-label="Ember"><Icon name="heart" size={24} /> Ember</div>
    <h1 class="display">Played best <em>tangled up</em> together.</h1>
    <!-- UX pass 2026-12-15: the second tagline ("Cuddle in, get comfortable…") was cut — the
         teach-line below already says what the screen is for; one line per idea. -->
    <!-- ITEM 1: one plain line that teaches the game. MEASURED: the app has NO session
         length and no timer (no duration anywhere in src), so this line states the four real
         steps and claims no duration. -->
    {#if !resumeLabel}
      <p class="teach" data-testid="teach-line">Two names, pick a vibe, draw cards together — stop whenever you want.</p>
    {/if}
    {#if prefetchState.status !== 'idle'}
      <p class="dim tiny" data-testid="night-ready-badge" aria-live="polite">{prefetchBadgeLabel(prefetchState.status)}</p>
    {/if}
  </header>
  <p class="contract-strip" data-testid="contract-strip">Skipping is always free — ending warm is the only rule.</p>

  {#if resumeLabel}
    <!-- ONE ROW (2026-11-28): the resume pill stacked above a separate 'start fresh' link measured ~110px
         on the S23 — with a saved night that alone pushed Start off the first screen. Same controls, same
         testids, one line. -->
    <div class="resume-row" data-testid="resume-row">
    <button class="resume" onclick={onResume}>
      <Icon name="pass" size={15} /> {resumeLabel}
    </button>
    <!-- UX-12 (audit 2026-11-10): the resume counter grows unbounded across test sessions
         and there was no way to discard an old night. A quiet 'start fresh' link, not a
         destructive-looking control — most nights you just resume. -->
    {#if freshArmed}
      <div class="fresh-confirm" role="alertdialog" aria-label="Discard this night?">
        <span class="fc-q">Discard the night in progress?</span>
        <button class="fresh fc-yes" data-testid="fresh-confirm" onclick={() => { freshArmed = false; onRestart(); }}>Yes, start over</button>
        <button class="fresh fc-no" data-testid="fresh-cancel" onclick={() => (freshArmed = false)}>Keep it</button>
      </div>
    {:else}
      <button class="fresh" data-testid="fresh" onclick={() => (freshArmed = true)}>start fresh</button>
    {/if}
    </div>
    <p class="resume-or dim">{showFreshForm ? 'Resuming keeps tonight as-is — starting below begins a new night.' : 'Resuming keeps tonight as-is.'}</p>
    <button class="fresh-form-toggle" data-testid="fresh-form-toggle" aria-expanded={showFreshForm} onclick={() => (showFreshForm = !showFreshForm)}>{showFreshForm ? 'Hide new-night setup' : 'Start a new night instead'}</button>
  {/if}

  {#if !resumeLabel || showFreshForm}
  <section class="names" data-testid="names">
    <!-- ONE signature: a continuous thread from p1 blue through ember to p2 pink, anchored to
         the two player dots. Numeric viewBox + preserveAspectRatio=none keeps the endpoints on
         both dots at every viewport width; CSS/variables do the colour and the reduced-motion stop. -->
    <svg class="ember-thread" data-ember-thread viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="name-thread-gradient" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="var(--p1)" />
          <stop offset="50%" stop-color="var(--ember)" />
          <stop offset="100%" stop-color="var(--p2)" />
        </linearGradient>
      </defs>
      <path class="ember-path" data-ember-thread d="M0 13 Q50 2 100 13" fill="none" stroke="url(#name-thread-gradient)" stroke-width="2" stroke-linecap="round" vector-effect="non-scaling-stroke" />
    </svg>
    <!-- ITEM 1: the two dots were unexplained. Each field is now labelled as a PLAYER, and
         the label becomes that player's name in their colour once it is typed. The input's
         accessible name stays stable (aria-label wins over <label for>) so a screen reader
         does not lose the role when the visible label changes to a name. -->
    <div class="nfield">
      <label class="plabel p1" for="name-a">
        <span class="dot p1"></span><span class="pname">{names.a.trim() || 'Player one'}</span>
      </label>
      <input id="name-a" data-testid="name-a" type="text" class="p1" placeholder="Your name" maxlength="14" aria-label="Your name (player one)" bind:value={names.a} />
    </div>
    <div class="amp display">&</div>
    <div class="nfield">
      <label class="plabel p2" for="name-b">
        <span class="pname">{names.b.trim() || 'Player two'}</span><span class="dot p2"></span>
      </label>
      <input id="name-b" data-testid="name-b" type="text" class="p2" placeholder="Their name" maxlength="14" aria-label="Their name (player two)" bind:value={names.b} />
    </div>
  </section>


  <!-- ITEM 1: ONE primary selector. The vibe tiles choose the content; the deck pills are
       demoted to an "Advanced" disclosure and the copy says which one wins. -->
  <section class="picker" data-testid="modes">
    <div class="phead">
      <span class="sec-label">Pick a vibe</span>
      <span class="dim tiny">the vibe picks your decks</span>
    </div>
      <!-- VIBES AS A STRIP (2026-11-28): the 2x2 tile grid cost 215px of a 746px screen — the single
           biggest reason the page scrolled. A horizontal snap-strip keeps every tile, every testid and every
           handler, costs ~66px, and is a thumb gesture instead of a reading task. Selection follows the
           centred card, so swiping IS choosing. -->
      <div class="modes">
        {#each MODES as m (m.id)}
          <button
            class="mode"
            class:on={mode === m.id}
            class:deep={m.id === 'extreme' || m.id === 'mindfuck'}
            data-mode={m.id}
            data-testid="mode-{m.id}"
            aria-pressed={mode === m.id}
            onclick={() => {
              setMode(m.id);
              warn = m.id === 'inferno' || m.id === 'extreme' || m.id === 'mindfuck';
              ceilingRaised = false;
              // Fred GO 2026-12-15 (#8499): lift to 8, not deck-min 7 — staged art is levels 8-10 only,
              // so 7 opened zero-art Extreme nights. Level-7 cards stay in pool (<=8). Audit: /c/tmp/extreme-ceiling-audit.md
              if (m.id === 'extreme' && heatCeiling < 8) { heatCeiling = 8; ceilingRaised = true; }
              if (m.id === 'mindfuck' && heatCeiling < 8) { heatCeiling = 8; ceilingRaised = true; }
            }}
          >
            <span class="m-top">
              <span class="m-name">{m.name}</span>
              {#if mode === m.id}<span class="m-check" aria-hidden="true">✓</span>{/if}
            </span>
            <span class="m-blurb dim">{m.blurb}</span>
          </button>
        {/each}
      </div>
    <p class="deckline dim" data-testid="deck-summary">
      {#if customDecks}
        <span class="custom-flag">Your decks</span> {deckSummary}
        <button class="linkbtn" data-testid="back-to-vibe" onclick={() => setMode(mode)}>back to {modeName}</button>
      {:else}
        Tonight: {deckSummary}
      {/if}
    </p>
  </section>

  <!-- THE SURFACE (2026-11-28). No sheet, no Advanced, no second control: the matrix IS the edge and the
       deck rows, so it sits on the page between the vibes and the call to action, and the page stays one
       screen. Measured at 360x780: total 688px of 780, nothing to scroll. The old sheet was a patch over
       a page that had grown to 2.5 screens; removing the duplication removed the scroll. -->
  <div class="matrix-inline" data-testid="matrix-inline">
    <HeatMatrix bind:heatCeiling {decks} libraryTotal={libraryTotal} onToggle={(id) => { ceilingRaised = false; toggleDeck(id); }} locked={fixedVibe} compact decksCollapsed />
  </div>
  {/if}

  {#if poolHasTags}
    <div class="strikeout" data-testid="strikeout">
      <p class="strikeout-head dim">Off tonight — anything struck out stays out of the pool</p>
      {#each TAG_GROUPS as group (group.label)}
        <div class="tag-group">
          <span class="tag-group-label dim">{group.label}</span>
          {#each group.tags as tag (tag)}
            <button type="button" class="tag-chip" class:on={strikeOut.includes(tag)} aria-pressed={strikeOut.includes(tag)} data-testid={`tag-${tag}`} onclick={() => toggleTag(tag)}>{tag}</button>
          {/each}
        </div>
      {/each}
    </div>
  {/if}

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
  {#if !resumeLabel || showFreshForm || resumeConsentPending}
  <div class="go-row" class:reserve={Boolean(resumeConsentPending) || Boolean(startReason) || (safewordRequired && !safeword.trim())} class:safeword-needed={safewordRequired}>
    {#if adultSelected}
      <label class="consent-chip" class:on={adultConsent} class:needs-consent={resumeConsentPending && !adultConsent}>
        <input type="checkbox" data-testid="adult-consent" bind:checked={adultConsent} />
        <span class="tick" aria-hidden="true"></span>
        <span class="chip-text">18+</span>
      </label>
      {#if resumeConsentPending && !adultConsent}
        <p class="start-reason resume-reason" data-testid="resume-consent-notice" role="status">Confirm you are both 18+ to resume your night.</p>
      {/if}
    {/if}
    <button class={resumeLabel && !resumeConsentPending ? 'btn start-btn' : 'btn btn-primary start-btn'} onclick={onStart} disabled={!canStart} data-testid="start">
      Start the night
    </button>
    <section class="rails" data-testid="rails">
      <details class="rails-d" bind:open={railsOpen}>
        <summary><span class="glance dim">heat ≤{heatCeiling} · soften · never again · safe word</span></summary>
        <ul class="rail-list">
          <li><strong>Heat ceiling</strong> — cards above level {heatCeiling} of 10 stay out of tonight’s pool.</li>
          <li><strong>Soften</strong> — under the card, shows the easier version.</li>
          <li><strong>Never again</strong> — under the card, retires it for good.</li>
          <li><strong>Safe word</strong> — required before any level 7 or higher card can deal; it appears on those cards while you play.
            <label class="sw-field">Safeword
              <input class="sw-input" data-testid="safeword-input" bind:value={safeword} maxlength="24" placeholder="a word that stops everything" autocomplete="off" aria-label="Safeword" />
            </label>
          </li>
          {#if showInstallCard}
            <li data-testid="install-card"><strong>Take Ember with you.</strong> Installed, it opens like an app and plays offline — no account, nothing leaves this phone.
              <span class="ic-row">
                <button class="btn btn-primary" data-testid="install-card-btn" disabled={!cardInstallReady} onclick={promptInstallCard}>Add to home screen</button>
                <button class="btn btn-ghost" data-testid="install-card-dismiss" onclick={dismissInstallCard} aria-label="Dismiss install reminder">Not now</button>
              </span>
              {#if cardInstallMsg}<span class="ic-msg" role="status">{cardInstallMsg}</span>{/if}
            </li>
          {/if}
          <!-- UI audit 2026-12-10 #20: the product's only contract line was spoken once, in the
               first-night splash, at the worst possible moment, and never restated. It lives here
               too — behind the tap, not on the first screen, because 320x568 spends its whole
               zero-scroll budget on the names and the vibe. -->
          <li><strong>The contract</strong> — skipping is always free, and ending warm is the only rule.</li>
        </ul>
      </details>
    </section>
    {#if startReason && !(resumeConsentPending && !adultConsent)}<p class="start-reason" data-testid="start-reason" role="status">{startReason}</p>{/if}
    {#if safewordRequired && !safeword.trim()}<button type="button" class="start-reason sw-hint" data-testid="safeword-hint" role="status" onclick={focusSafeword}>Level 7+ cards need a safeword first — set one in the safety rails, or at the first level-7 card.</button>{/if}
  </div>
  {/if}
  {#if warn}
    <div class="warning pop" data-testid="inferno-warning" use:warnReveal>
      <Icon name="warning" size={18} />
      <div><strong>{mindfuckVibe ? "Mindfuck is the whole deck — every card is level 8 to 10." : extremeVibe ? "Extreme is the whole deck — every card is level 7 to 10." : "Inferno is the whole deck, filtered by your heat ceiling."}</strong>{#if ceilingRaised}<span class="dim"> Your heat ceiling was raised to {heatCeiling} to match — change it any time in the matrix below.</span>{/if}</div>
    </div>
  {/if}
  <!-- The five secondary entries used to be five full-width pills stacked under the CTA — the
       single biggest reason a phone user had to scroll past the primary action. They keep every
       handler and testid but sit in a two-column grid, so the fold ends after Start. -->
  <div class="more" data-testid="more">
    <button class="browse-btn" onclick={onGames} data-testid="games-open" title="spin the wheel, shoot, and play the closeness games">
      <Icon name="challenge" size={15} /> <span class="blbl">Play a game</span><span class="bsm">Play</span>
    </button>
    <button class="browse-btn" onclick={onBrowse} data-testid="browse-open" title="flip through any deck without starting a night">
      <Icon name="truth" size={15} /> <span class="blbl">Browse decks</span><span class="bsm">Browse</span>
    </button>
    <button class="browse-btn" onclick={onPtp} data-testid="ptp-open" title="pass-the-phone: private cards each player reads alone">
      <Icon name="skip" size={15} /> <span class="blbl">Pass the phone</span><span class="bsm">Pass</span>
    </button>
    <button class="browse-btn" onclick={onCustom} data-testid="custom-open" title="write your own cards — dealt into every mode">
      <Icon name="heart" size={15} /> <span class="blbl">Write a card</span><span class="bsm">Write</span>
    </button>
    <button class="browse-btn" onclick={onRecord} data-testid="record-open" title="what you two have kept: counted, never scored"><span class="blbl">the record</span><span class="bsm">Record</span></button>
    <button class="browse-btn" onclick={onPrivacy} data-testid="privacy-open" title="export, import, or delete everything Ember stores">
      <Icon name="heart" size={15} /> <span class="blbl">Privacy &amp; data</span><span class="bsm">Privacy</span>
    </button>
    <button class="browse-btn planted" class:on={seedsPlanted > 0} onclick={onSeeds} data-testid="seeds-open" aria-label={seedsPlanted > 0 ? `Planted — ${seedsPlanted} sealed` : 'Plant a wish'} title="each of you writes one wish the other won't see — it arrives tonight as a card, and they find out it was you at the end">
      <Icon name="request" size={15} /> <span class="blbl">{seedsPlanted > 0 ? `Planted — ${seedsPlanted} sealed` : 'Plant a wish'}</span><span class="bsm">Wishes</span>
    </button>
  </div>
</div>

<style>
  .wrap {
    flex: 1;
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
    padding: clamp(16px, 3vmin, 40px); /* top clearance now owned by #app (--safe-top) */
    z-index: 1; overflow-y: auto;
  }
  header { text-align: center; max-width: 640px; display: flex; flex-direction: column; gap: 12px; }
  .brand {
    display: inline-flex; align-items: center; gap: 9px; justify-content: center;
    font-family: var(--font-ui);
    font-weight: 700; letter-spacing: 0.3em; text-transform: uppercase; font-size: 12px; color: var(--ember-soft);
  }
  /* eccentric touch: the brand heart breathes with ember light */
  .brand :global(svg) { animation: emberBreathe 3s ease-in-out infinite; }
  @keyframes emberBreathe {
    0%, 100% { filter: drop-shadow(0 0 6px rgba(255, 122, 61, 0.4)); }
    50% { filter: drop-shadow(0 0 14px rgba(255, 122, 61, 0.7)); }
  }
  h1 { font-size: clamp(30px, 6vmin, 58px); }
  h1 em {
    font-style: italic;
    font-variation-settings: 'SOFT' 80, 'WONK' 1;
    background: linear-gradient(120deg, var(--p1) 10%, var(--p2) 90%);
    -webkit-background-clip: text; background-clip: text; color: transparent;
  }
  header p { font-size: clamp(14px, 1.9vmin, 17px); line-height: 1.55; max-width: 42ch; margin-inline: auto; }
  /* ITEM 1: the one plain teaching line. */
  .teach { font-size: clamp(13.5px, 1.8vmin, 16px); font-weight: 600; color: var(--ink); max-width: 48ch; margin-inline: auto; }
  .contract-strip { font-size: clamp(12.5px, 1.7vmin, 15px); font-weight: 600; color: var(--ember-soft); text-align: center; margin: 0; }

  /* the one-line edge summary: a real 44px target, no border chrome, reads as a sentence */
  .edge-line { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: nowrap;
    min-height: 44px; width: min(100%, 640px); margin: 0 auto; padding: 8px 12px; border-radius: var(--r-pill);
    background: var(--glass); border: 1px solid var(--edge); color: var(--ink); font: inherit; cursor: pointer;
    font-size: 12.5px; white-space: nowrap; overflow: hidden; }
  .edge-line .dim { overflow: hidden; text-overflow: ellipsis; }
  .edge-num { font-weight: 700; font-size: 13px; letter-spacing: 0.04em; color: var(--warm, #ffd9a8); }
  .edge-jump { flex: none; font-size: 11.5px; font-weight: 700; color: var(--ember);
    text-decoration: underline; text-underline-offset: 3px; }
  .heat-picker {
    display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 8px 12px;
    width: min(100%, 640px); padding: 10px 14px; border-radius: var(--r-pill);
    background: var(--glass); border: 1px solid var(--edge);
  }
  /* MEASURED ON THE S23 (2026-11-27): this label is a `<label for="heat-ceiling">`, so tapping it
     activates the select — it is a tap target, and it measured 124.6 x 19.7 CSS px. The journeys missed
     it because their selector listed button/a/input/select but not a standalone label[for]; the device
     CDP measurement caught it. The floor applies to the whole label box, not to its 12px text. */
  .heat-picker label { display: flex; align-items: center; min-height: 44px; font-size: 12px; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: var(--ink-dim); }
  .heat-picker select { min-height: 44px; padding: 0 14px; border-radius: var(--r-pill); background: var(--glass-strong); border: 1px solid var(--edge-strong); color: var(--ink); font: inherit; }
  /* MEASURED 2026-11-26: the LABEL is the tap target for this checkbox, and in landscape (780x360) the
     copy fits on one line, so the label measured 41px — under the 44px floor — while portrait measured
     56px and looked fine. The floor is on the label, not the 20px box. */
  .consent-check { display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px; min-height: 44px; box-sizing: border-box; font-size: 13px; line-height: 1.4; color: var(--ink); cursor: pointer; }
  .consent-check input { width: 20px; height: 20px; flex: none; margin-top: 1px; accent-color: var(--ember); }
  /* Measured on the S23: the label + 'start fresh' wrapped to two lines and cost 107px. One line now, and
     the label truncates rather than pushing the row taller (the count is repeated on the play screen). */
  .resume-row { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: nowrap; }
  .resume-row .resume { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
    padding: 11px 12px; font-size: clamp(12px, 1.7vmin, 14px); }
  .resume-row .fresh { flex: none; min-height: 44px; border: 0; background: none; color: var(--ink-dim); font-size: 11.5px;
    text-decoration: underline; text-underline-offset: 3px; padding: 0 6px; }
  .resume {
    display: inline-flex; align-items: center; gap: 8px;
    min-height: 44px; /* 44px floor */
    padding: 11px 22px; border-radius: var(--r-pill);
    background: rgba(126, 201, 138, 0.1); border: 1px solid rgba(126, 201, 138, 0.4);
    color: var(--good); font-weight: 600; font-size: clamp(13px, 1.8vmin, 15px);
  }
  .fresh-confirm {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: center;
    gap: 6px 14px; padding: 8px 12px; border-radius: var(--r-sm);
    border: 1px solid rgba(255, 122, 61, 0.45); background: rgba(179, 69, 31, 0.12);
  }
  .fc-q { font-size: 13px; color: var(--ink); }
  .fresh-confirm .fresh { margin: 0; min-height: 44px; }
  .fc-yes { color: var(--ember-soft); font-weight: 700; }
  .fresh-form-toggle { display: block; margin: 4px auto 0; min-height: 44px; padding: 6px 14px; background: none; border: 0; color: var(--ink-dim); font-size: 12.5px; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  /* UX-12: quiet link-style discard for a stale night */
  .fresh {
    display: block; margin: 8px auto 0; padding: 6px 14px;
    background: none; border: none; color: var(--ink-dim);
    font-size: 12.5px; text-decoration: underline; text-underline-offset: 3px;
    min-height: 44px; /* was 36: a destructive action needs a reliable target */
  }

  /* ITEM 1: each name field is a labelled PLAYER block. The label carries that player's
     name in their colour once it is typed, so the old unexplained dots now mean something. */
  .names { position: relative; display: flex; align-items: flex-end; gap: clamp(8px, 1.6vmin, 16px); width: min(92vw, 520px); max-width: 100%; }
  .ember-thread {
    position: absolute; left: 0; top: 0; width: 100%; height: 24px;
    overflow: visible; pointer-events: none; z-index: 0;
  }
  .ember-path {
    opacity: 0.82; filter: drop-shadow(0 0 5px var(--ember));
    animation: threadGlow 4s ease-in-out infinite;
  }
  @keyframes threadGlow {
    0%, 100% { opacity: 0.65; }
    50% { opacity: 1; }
  }
  @media (prefers-reduced-motion: reduce) {
    .ember-path { animation: none !important; opacity: 0.82; }
  }
  .nfield { position: relative; z-index: 1; flex: 1; display: flex; flex-direction: column; gap: 7px; min-width: 0; }
  .plabel {
    display: inline-flex; align-items: center; gap: 8px; min-width: 0; max-width: 100%;
    font-size: 12.5px; font-weight: 700; letter-spacing: 0.03em;
    /* P0 (6308): the thread runs behind this row; a label-sized page-colour plate gives
       it a deliberate gap at the text instead of striking through 'Player one/two'. */
    align-self: flex-start; padding: 1px 5px; border-radius: 6px;
    background: var(--bg);
  }
  .plabel.p1 { color: var(--p1); }
  .plabel.p2 { color: var(--p2); justify-content: flex-end; align-self: flex-end; }
  /* font-scale 1.3: player names must never silently truncate — wrapping to a
     second line beats losing whose name it is. */
  .pname { overflow: hidden; text-overflow: ellipsis; white-space: normal; }
  .dot { width: 9px; height: 9px; border-radius: 50%; flex: none; box-shadow: 0 0 12px currentColor; }
  .dot.p1 { background: var(--p1); color: var(--p1); }
  .dot.p2 { background: var(--p2); color: var(--p2); }
  .amp { position: relative; z-index: 1; font-family: var(--font-display); font-size: clamp(22px, 3.4vmin, 34px); color: var(--ink-dim); animation: ampGlow 4s ease-in-out infinite; }
  @keyframes ampGlow {
    0%, 100% { opacity: 0.6; }
    50% { opacity: 1; text-shadow: 0 0 20px rgba(255, 179, 92, 0.3); }
  }

  /* ITEM 1: the vibe tiles are the ONE primary selector; the deck pills live under
     "Advanced" below them. */
  .picker { width: min(92vw, 480px); display: flex; flex-direction: column; gap: 8px; }
  .phead { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
  .sec-label { font-size: 12px; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; color: var(--ember-soft); }
  .tiny { font-size: 12.5px; line-height: 1.35; } /* was 11.5px: below the 12px mobile floor */
  /* horizontal snap strip: 215px -> ~66px, and swiping selects */
  .modes { display: flex; gap: 7px; width: 100%; overflow-x: auto; overscroll-behavior-x: contain;
    scroll-snap-type: x proximity; padding: 2px 2px 0; scrollbar-width: none;
    /* P0 (6308): the horizontal strip must never end in a hard mid-word slice. Fade the
       last 28px so a partly-visible card reads as a swipe affordance, not a clipped word. */
    -webkit-mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 28px), transparent 100%);
    mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 28px), transparent 100%);
    -webkit-overflow-scrolling: touch; }
  .modes::-webkit-scrollbar { display: none; }
  /* Width is free in a horizontal scroller; height is not. So the blurbs get room sideways instead of
     being clamped to "easy, warm…" — and the tile keeps its height, because the page budget is exact. */
  .modes > .mode { flex: 0 0 auto; width: 136px; scroll-snap-align: start; padding: 6px 10px; }
  .modes > .mode.deep { grid-column: auto; flex-direction: column; align-items: flex-start; gap: 2px; }
  .mode {
    display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
    padding: 12px 16px; border-radius: var(--r-sm);
    background: var(--glass); border: 1px solid var(--edge);
    text-align: left; min-height: 58px;
    transition: all 0.25s var(--spring);
  }
  .mode:active { transform: scale(0.97); }
  .mode:focus-visible { outline: 2px solid var(--ember-soft); outline-offset: 2px; }
  .mode.on {
    background: linear-gradient(135deg, rgba(255, 122, 61, 0.2), rgba(255, 82, 115, 0.18));
    border-color: var(--ember);
    box-shadow: 0 0 28px rgba(255, 122, 61, 0.18);
  }
  .mode.on .m-name { color: var(--ink); }
  .mode.on .m-blurb { color: var(--ink-dim); }
  /* mode-specific accent colors: each mode has its own temperature */
  .mode[data-mode="chill"].on { border-color: rgba(74, 158, 255, 0.5); box-shadow: 0 0 28px rgba(74, 158, 255, 0.12); }
  .mode[data-mode="mixup"].on { border-color: var(--ember); box-shadow: 0 0 28px rgba(255, 122, 61, 0.18); }
  .mode[data-mode="heat"].on { border-color: rgba(255, 61, 110, 0.5); box-shadow: 0 0 28px rgba(255, 61, 110, 0.15); }
  .mode[data-mode="inferno"].on { border-color: rgba(255, 61, 110, 0.6); box-shadow: 0 0 32px rgba(255, 61, 110, 0.22); animation: infernoPulse 2s ease-in-out infinite; }
  @keyframes infernoPulse {
    0%, 100% { box-shadow: 0 0 32px rgba(255, 61, 110, 0.22); }
    50% { box-shadow: 0 0 44px rgba(255, 61, 110, 0.35); }
  }
  .m-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; }
  /* MEASURED 2026-11-28: with five vibes the 2-column grid left the fifth tile alone in an orphan row
     (and 4+1 on the wide layout). The extreme deck spans the full row instead: the asymmetry is
     deliberate — the width itself reads as "this is the deep end" — and it removes the dangling tile
     without touching any other tile's size. Row layout so the name and its constraint sit side by side. */
  .mode.deep {
    grid-column: 1 / -1;
    flex-direction: row; align-items: center; justify-content: space-between; gap: 12px;
    border-color: rgba(255, 122, 61, 0.35);
    background: linear-gradient(100deg, rgba(255,122,61,0.10), rgba(255,82,115,0.05)), var(--glass);
  }
  .mode.deep .m-top { width: auto; gap: 8px; }
  .mode.deep .m-blurb { text-align: right; }
  .m-check { color: var(--ember); font-size: 13px; line-height: 1; flex: none; }
  .m-name { font-weight: 700; font-size: clamp(14px, 1.9vmin, 16px); letter-spacing: 0.02em; }
  .m-blurb { font-size: clamp(11px, 1.5vmin, 12.5px); line-height: 1.3; }

  /* S23 play-test defect 2 (2026-11-10): the wrapping flex row landed 3/2/1 at density
     480 and left 'Inferno 200' alone + dimmed on its own line, reading as DISABLED.
     Fixed grid: 2 columns on every phone width (6 decks = clean 3 rows), desktop keeps
     the roomy auto layout. The dimmed state now also keeps an explicit disabled style so
     .off never looks like a rendering accident. */
  /* The deck CHIPS are gone (replaced by the heat matrix, 2026-11-28), so this container must not keep a
     flex/grid row built for pills: as a flex item the matrix was squashed to min-content and rendered at
     ~138 CSS px on the phone — cells became slivers and labels clipped. It is a block that stretches. */
  .decks { display: block; width: 100%; max-width: 100%; }
  .dchip {
    display: inline-flex; align-items: center; gap: 5px;
    padding: 6px 12px; border-radius: var(--r-pill); min-height: 36px; font-size: clamp(11px, 1.5vmin, 13px);
    font-weight: 600;
    background: var(--glass); border: 1px solid var(--edge); color: var(--ink);
    transition: all 0.2s var(--spring);
  }
  .dchip:active { transform: scale(0.96); }
  .dchip:focus-visible { outline: 2px solid var(--ember-soft); outline-offset: 2px; }
  .dchip .count { font-size: 11px; font-weight: 400; }
  /* S23 play-test defect 2b (2026-11-10): `.off` used to be opacity:0.3, which reads as
     DISABLED/AVAILABLE-NO rather than DESELECTED. Measured on device: the Inferno chip had
     enabled=true, clickable=true, checked=false - it was fully tappable, just not selected,
     and it looked broken next to five orange neighbours. A toggle must look unselected, not
     unavailable: dim the SURFACE only, keep the label at full contrast and the border intact. */
  .dchip.off {
    background: rgba(255, 255, 255, 0.02);
    border-color: var(--edge);
    color: var(--ink-dim);
    opacity: 1;
  }
  .dchip.off .count { opacity: 0.75; }
  .dchip.on {
    background: linear-gradient(135deg, rgba(255, 122, 61, 0.22), rgba(255, 82, 115, 0.22));
    border-color: var(--ember);
    color: var(--ink);
    box-shadow: 0 0 20px rgba(255, 122, 61, 0.18);
  }
  .dchip.adult:not(.off) { border-color: rgba(255, 82, 115, 0.45); }
  .dchip.adult.on { border-color: var(--ember); box-shadow: 0 0 20px rgba(255, 82, 115, 0.2); }
  /* ITEM 1: the Inferno vibe owns the Inferno deck, so its chips are locked while that
     vibe is active. The ACTIVE chip keeps full contrast (it is the current choice, locked);
     only the unselected ones dim. */
  .dchip:disabled { cursor: not-allowed; }
  .dchip:disabled.off { opacity: 0.45; }

  /* ITEM 1: the deck summary line under the vibe tiles. */
  .deckline { font-size: 12.5px; display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; text-align: center; }
  .custom-flag { color: var(--ember-soft); font-weight: 700; text-transform: uppercase; letter-spacing: 0.12em; font-size: 10.5px; }
  .linkbtn {
    background: none; border: none; color: var(--ember-soft); cursor: pointer;
    font-size: 12.5px; text-decoration: underline; text-underline-offset: 3px; padding: 2px 4px;
  }
  .linkbtn:focus-visible { outline: 2px solid var(--ember-soft); outline-offset: 2px; }

  /* ITEM 1: the demoted deck selector. */
  .advanced { width: min(92vw, 480px); display: flex; flex-direction: column; gap: 8px; }
  .adv-toggle {
    display: inline-flex; align-items: center; justify-content: center; gap: 8px; align-self: center;
    padding: 9px 18px; border-radius: var(--r-pill); min-height: 44px; /* 44px floor */
    background: transparent; border: 1px solid var(--edge); color: var(--ink-dim);
    font-size: 13px; font-weight: 600; cursor: pointer; transition: color 0.2s var(--spring), border-color 0.2s var(--spring);
  }
  .adv-toggle:hover { color: var(--ink); border-color: var(--edge-strong); }
  .adv-toggle:focus-visible { outline: 2px solid var(--ember-soft); outline-offset: 2px; }
  .adv-body { display: flex; flex-direction: column; align-items: center; gap: 8px; }
  .adv-copy { font-size: 12.5px; text-align: center; max-width: 46ch; }

  /* ITEM 1: the safety rails, one compact panel before the night starts. */
  .rails {
    width: min(92vw, 560px); display: flex; flex-direction: column; gap: 6px;
    padding: 12px 16px; border-radius: var(--r-md);
    background: var(--glass); border: 1px solid var(--edge);
  }
  /* Measured 2026-11-25: the safety disclosure rendered 297x24 — the smallest target in the app
     and the only way into the consent rails. 44px floor, same as every other control. */
  .rails-d > summary {
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
    min-height: 44px; padding-block: 8px; cursor: pointer;
  }
  .rail-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px 20px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  @media (max-width: 560px) { .rail-list { grid-template-columns: 1fr; } }
  .rail-list li { font-size: 12.5px; color: var(--ink-dim); line-height: 1.38; }
  .sw-field { display: flex; flex-direction: column; gap: 4px; margin-top: 6px; font-size: 11.5px; letter-spacing: 0.08em; text-transform: uppercase; }
  .sw-input { min-height: 44px; padding: 9px 12px; border-radius: 999px; background: var(--glass-strong); border: 1px solid var(--edge-strong); color: var(--ink); font: inherit; font-size: 14px; text-transform: none; letter-spacing: normal; }
  .ic-row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 6px; }
  .ic-msg { display: block; margin-top: 4px; font-size: 12px; }
  .rail-list strong { color: var(--ink); font-weight: 700; }

  /* ITEM 1: the rails and the call to action share a row on wide screens so the Start
     button stays above the fold. Measured before this rule: at 1280x900 the button sat
     at y=906..960 (below the fold) and at 1280x720 at y=821..875. */
  /* .wrap is a flex row, so a wide child (the horizontal chip strip is ~700px of content) becomes the flex
     item's MIN-CONTENT width and the whole matrix starts off-screen to the left. min-width:0 + width:100%
     lets it shrink to the screen and carry its own horizontal scroller. */
  .matrix-inline { width: 100%; min-width: 0; max-width: 100%; }
  /* Strike-out chips (top50-v2 #6): 44px targets, grouped scan; struck = ember fill. */
  .strikeout { width: 100%; display: flex; flex-direction: column; gap: 8px; padding: 4px 0 2px; }
  .strikeout-head { margin: 0; font-size: 12px; letter-spacing: 0.04em; }
  .tag-group { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .tag-group-label { font-size: 10px; letter-spacing: 0.12em; text-transform: uppercase; min-width: 64px; }
  .tag-chip { min-height: 44px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink); font: inherit; font-size: 12.5px; cursor: pointer; }
  .tag-chip.on { background: color-mix(in srgb, var(--ember) 45%, transparent); border-color: var(--ember); text-decoration: line-through; }

  .go-row {
    display: grid;
    /* the reason must stay ABOVE the button (UX-1, 2026-11-10: a disabled Start with its reason below the
       fold reads as a dead button). Chip on the left spans both rows so nothing grows. */
    grid-template-columns: auto 1fr;
    /* B8: reserve the reason row so its appearance/disappearance cannot shift the layout (~60px at 1.3). */
    grid-template-rows: auto auto auto;
    /* Measured on the S23: with the reason beside the button, Start was squeezed to a narrow column and its
       label wrapped to three lines. The reason gets its own full-width line ABOVE (UX-1 still holds), Start
       then takes everything the chip does not need. */
    grid-template-areas:
      "reason reason"
      "chip start"
      "safety safety";
    gap: 4px 8px;
    width: min(100%, 640px);
    margin: 0 auto;
    align-items: center;
  }
  .consent-chip { grid-area: chip; align-self: stretch; height: auto; min-height: 52px; display: flex; align-items: center; gap: 7px; height: 52px; padding: 0 12px;
    border-radius: 14px; border: 1px solid var(--edge-strong); background: var(--glass);
    font-size: 12px; font-weight: 700; color: var(--ink-dim); cursor: pointer; }
  .consent-chip input { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .consent-chip .tick { width: 18px; height: 18px; border-radius: 6px; border: 1.5px solid var(--edge-strong); }
  .consent-chip.on { border-color: rgba(126, 201, 138, 0.6); background: rgba(126, 201, 138, 0.1); color: var(--good); }
  .consent-chip.on .tick { background: var(--good); border-color: transparent; }
  .start-btn { grid-area: start; height: 52px; border-radius: 14px; font-size: 15px; }
  /* reference text, not a decision: it lives under the CTA only when there is room. */
  .go-row .rails { grid-area: safety; display: none; background: none; border: 0; padding: 0; box-shadow: none; }
  @media (min-height: 661px) {
    .go-row .rails { display: block; }
  }
  /* It is a <summary>: a control, so the 44px floor applies (tap-targets caught a 18px version immediately).
     The space is paid for by the strip and the rail, not by shrinking a target. */
  .go-row .rails-d summary { list-style: none; min-height: 44px; display: flex; align-items: center;
    justify-content: center; font-size: 11px; }
  .go-row .rails-d summary::-webkit-details-marker { display: none; }
  .go-row .rails-d summary { padding: 2px 2px; }
  .go-row .start-reason { grid-area: reason; margin: 0; font-size: 11.5px; color: var(--ink-dim); }
  .cta-row { display: flex; flex-direction: column; gap: 12px; width: min(92vw, 560px); }
  .cta { display: flex; flex-direction: column; align-items: stretch; gap: 8px; }
  .cta .start { align-self: center; }
  @media (min-width: 1000px) {
    /* .wrap is a flex row, so a wide child (the horizontal chip strip is ~700px of content) becomes the flex
     item's MIN-CONTENT width and the whole matrix starts off-screen to the left. min-width:0 + width:100%
     lets it shrink to the screen and carry its own horizontal scroller. */
  .matrix-inline { width: 100%; min-width: 0; max-width: 100%; }

  .go-row {
    display: grid;
    /* the reason must stay ABOVE the button (UX-1, 2026-11-10: a disabled Start with its reason below the
       fold reads as a dead button). Chip on the left spans both rows so nothing grows. */
    grid-template-columns: auto 1fr;
    /* B8: reserve the reason row so its appearance/disappearance cannot shift the layout (~60px at 1.3). */
    grid-template-rows: auto auto auto;
    /* Measured on the S23: with the reason beside the button, Start was squeezed to a narrow column and its
       label wrapped to three lines. The reason gets its own full-width line ABOVE (UX-1 still holds), Start
       then takes everything the chip does not need. */
    grid-template-areas:
      "reason reason"
      "chip start"
      "safety safety";
    gap: 4px 8px;
    width: min(100%, 640px);
    margin: 0 auto;
    align-items: center;
  }
  .consent-chip { grid-area: chip; align-self: stretch; height: auto; min-height: 52px; display: flex; align-items: center; gap: 7px; height: 52px; padding: 0 12px;
    border-radius: 14px; border: 1px solid var(--edge-strong); background: var(--glass);
    font-size: 12px; font-weight: 700; color: var(--ink-dim); cursor: pointer; }
  .consent-chip input { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .consent-chip .tick { width: 18px; height: 18px; border-radius: 6px; border: 1.5px solid var(--edge-strong); }
  .consent-chip.on { border-color: rgba(126, 201, 138, 0.6); background: rgba(126, 201, 138, 0.1); color: var(--good); }
  .consent-chip.on .tick { background: var(--good); border-color: transparent; }
  .start-btn { grid-area: start; height: 52px; border-radius: 14px; font-size: 15px; }
  /* reference text, not a decision: it lives under the CTA only when there is room. */
  .go-row .rails { grid-area: safety; display: none; background: none; border: 0; padding: 0; box-shadow: none; }
  @media (min-height: 661px) {
    .go-row .rails { display: block; }
  }
  /* It is a <summary>: a control, so the 44px floor applies (tap-targets caught a 18px version immediately).
     The space is paid for by the strip and the rail, not by shrinking a target. */
  .go-row .rails-d summary { list-style: none; min-height: 44px; display: flex; align-items: center;
    justify-content: center; font-size: 11px; }
  .go-row .rails-d summary::-webkit-details-marker { display: none; }
  .go-row .rails-d summary { padding: 2px 2px; }
  .go-row .start-reason { grid-area: reason; margin: 0; font-size: 11.5px; color: var(--ink-dim); }
  .cta-row {
      width: min(92vw, 860px);
      display: grid; grid-template-columns: minmax(0, 1fr) 250px; gap: 20px; align-items: end;
    }
    .cta-row .rails { width: 100%; }
    /* the Inferno warning is a full-width panel, not a column beside the rails */
    .cta-row .warning { grid-column: 1 / -1; width: 100%; }
    /* four vibes in one row instead of two by two — the same row the old deck pills had */
    .picker { width: min(92vw, 860px); }

    .advanced { width: min(92vw, 860px); }
  }

  /* ITEM 1: why the start button is disabled, said right there. */
  .start-reason { font-size: 13px; color: var(--ink-dim); text-align: center; margin: 0; }
  /* safeword hint is a button (opens rails + focuses input, #8449): reset chrome, keep the
     reason-line look, underline so the affordance reads as tappable. */
  .sw-hint { background: none; border: 0; font: inherit; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; width: 100%; }
  /* inside the Inferno warning the reason is a full-width row directly above the button */
  .warning .start-reason { flex: 1 0 100%; text-align: left; margin-bottom: 2px; }

  .warning {
    width: min(92vw, 560px);
    display: flex; align-items: center; gap: 14px; padding: 18px 20px; border-radius: var(--r-md);
    background: linear-gradient(135deg, rgba(179, 69, 31, 0.24), rgba(143, 29, 58, 0.24));
    border: 1px solid rgba(255, 122, 61, 0.55);
    box-shadow: 0 0 30px rgba(179, 69, 31, 0.14), inset 0 1px 0 rgba(255, 122, 61, 0.3); flex-wrap: wrap;
  }
  .warning > :global(svg) { color: var(--ember-soft); flex: none; }
  .warning div { flex: 1; display: flex; flex-direction: column; gap: 8px; font-size: clamp(13px, 1.7vmin, 15px); }
  .warning strong { color: var(--ember-soft); }
  .warning input { min-height: 44px; padding: 10px 14px; font-size: 15px; }
  .warning .btn { min-height: 48px; padding: 10px 22px; }
  .start { font-size: clamp(17px, 2.4vmin, 22px); padding: 17px 42px; }
  .start:not(:disabled) { animation: startGlow 2.5s ease-in-out infinite; }
  @keyframes startGlow {
    0%, 100% { box-shadow: 0 10px 30px rgba(255, 90, 60, 0.3); }
    50% { box-shadow: 0 10px 40px rgba(255, 90, 60, 0.5); }
  }
  .browse-btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
    /* 44px floor: the 2026-11-25 compaction had these at 33px, which is below both the WCAG
       2.5.5 (44x44) and Android (48dp) guidance. Accessibility outranks the last few pixels of
       fold budget — the primary CTA stays above the fold either way. */
    min-height: 44px;
    min-width: 44px;
    padding: 11px 14px; border-radius: var(--r-pill);
    background: var(--glass); border: 1px solid var(--edge); color: var(--ink-dim);
    font-size: clamp(12.5px, 1.6vmin, 14px); font-weight: 700; text-align: center;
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
    display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 6px; width: min(92vw, 560px);
    /* Consent's heat preflight makes this column taller than base Setup. Without a hard
       basis, the flex column shrinks the horizontal scroller to 0px and its 44px buttons
       overflow the scroll container, leaving games-open unclickable below the fold. */
    flex: 0 0 auto; min-height: 44px;
    /* UI audit 2026-12-10 #6: sticky to the bottom of the scroll column keeps every entry
       reachable at any text scale; at scale 1.0 there is no scroll and nothing changes. */
    position: sticky;
    bottom: 0;
    z-index: 3;
    background: linear-gradient(to bottom, rgba(10, 6, 9, 0) 0%, var(--bg) 46%);
  }
  .more::-webkit-scrollbar { display: none; }
  .more > .browse-btn { flex: 0 0 auto; white-space: nowrap; }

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

  .go-row {
    display: grid;
    /* the reason must stay ABOVE the button (UX-1, 2026-11-10: a disabled Start with its reason below the
       fold reads as a dead button). Chip on the left spans both rows so nothing grows. */
    grid-template-columns: auto 1fr;
    /* B8: reserve the reason row so its appearance/disappearance cannot shift the layout (~60px at 1.3). */
    grid-template-rows: auto auto auto;
    /* Measured on the S23: with the reason beside the button, Start was squeezed to a narrow column and its
       label wrapped to three lines. The reason gets its own full-width line ABOVE (UX-1 still holds), Start
       then takes everything the chip does not need. */
    grid-template-areas:
      "reason reason"
      "chip start"
      "safety safety";
    gap: 4px 8px;
    width: min(100%, 640px);
    margin: 0 auto;
    align-items: center;
  }
  .consent-chip { grid-area: chip; align-self: stretch; height: auto; min-height: 52px; display: flex; align-items: center; gap: 7px; height: 52px; padding: 0 12px;
    border-radius: 14px; border: 1px solid var(--edge-strong); background: var(--glass);
    font-size: 12px; font-weight: 700; color: var(--ink-dim); cursor: pointer; }
  .consent-chip input { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .consent-chip .tick { width: 18px; height: 18px; border-radius: 6px; border: 1.5px solid var(--edge-strong); }
  .consent-chip.on { border-color: rgba(126, 201, 138, 0.6); background: rgba(126, 201, 138, 0.1); color: var(--good); }
  .consent-chip.on .tick { background: var(--good); border-color: transparent; }
  .start-btn { grid-area: start; height: 52px; border-radius: 14px; font-size: 15px; }
  /* reference text, not a decision: it lives under the CTA only when there is room. */
  .go-row .rails { grid-area: safety; display: none; background: none; border: 0; padding: 0; box-shadow: none; }
  /* Safeword-required exception (UX50 #5, device #8449): below 661px the rails are
     display:none as reference text -- but the safeword INPUT is a required decision,
     not reference. .safeword-needed keys on safewordRequired ALONE (latched: typing
     the first character must not hide the field mid-entry, and the broader .reserve
     would force the rails into states that do not need them). Specificity (0,3,0)
     beats the (0,2,0) hide rules above at every breakpoint. */
  .go-row.safeword-needed .rails { display: block; }
  /* compact: only the safeword row shows — the full list would force scroll at small heights */
  .go-row.safeword-needed .rail-list li:not(:has(.sw-input)) { display: none; }
  @media (min-height: 661px) {
    .go-row .rails { display: block; }
  }
  /* It is a <summary>: a control, so the 44px floor applies (tap-targets caught a 18px version immediately).
     The space is paid for by the strip and the rail, not by shrinking a target. */
  .go-row .rails-d summary { list-style: none; min-height: 44px; display: flex; align-items: center;
    justify-content: center; font-size: 11px; }
  .go-row .rails-d summary::-webkit-details-marker { display: none; }
  .go-row .rails-d summary { padding: 2px 2px; }
  .go-row .start-reason { grid-area: reason; margin: 0; font-size: 11.5px; color: var(--ink-dim); }
  .cta-row { display: contents; }
    .cta { order: 1; width: min(92vw, 560px); }
    .advanced { order: 2; }
    .rails { order: 3; width: min(92vw, 560px); }
    .more { order: 4; }
    .wrap { gap: 9px; padding-block: 14px; }
    header p.dim { display: none; }
    h1 { font-size: clamp(24px, 5vmin, 34px); }
    .mode { padding: 9px 12px; gap: 1px; }
    /* one line of blurb per vibe: the full text stays in the DOM for screen readers/tests,
       the tile just stops charging 2 lines of height for it */
    .m-blurb { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .rail-list { font-size: 12.5px; }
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
    .brand { display: none; }
    h1 { font-size: clamp(17px, 3.4vmin, 24px); }
    header, .teach { gap: 2px; }
    .teach, .contract-strip { display: none; }
    .resume, .fresh { min-height: 40px; }

    .m-blurb { display: none; }
    .mode { padding: 7px 9px; }
    .start { padding: 10px 26px; font-size: 15px; }
    .rails-d > summary { padding-block: 4px; }
  }

  /* Very short phones (<=780 CSS px, e.g. 360x740). Measured: the last row of
     secondary entries still cost 54px more than the viewport, so trim padding and the
     disclosure summary rather than hiding any entry. */
  @media (max-height: 780px) {
    /* Last 50px with a RESUMED night on the S23 (360x780): once a name is typed its label
       repeats the input under it, and the deck summary is the longest text on screen. Both are
       redundant vertically, so they give up their second line rather than pushing the optional
       entries (and the page scroll) past the fold. Nothing is removed from the DOM. */
    .nfield:has(input:not(:placeholder-shown)) .plabel { display: none; }
    /* B8: with the label (and its plate) gone, the thread svg struck across the field tops.
       Fade it out once typing starts on small screens instead of crossing the inputs. */
    .names:has(input:not(:placeholder-shown)) .ember-thread { opacity: 0; }
    /* The deck list under the tiles repeats what the selected vibe already says and what the
       Advanced panel lists in full, and it is the longest single line on the screen. On a phone
       it yields entirely so that a RESUMED night still fits one screen; the information stays one
       tap away in Advanced. */
    .picker .deckline { display: none; }
    /* round-4 #18 strip yields at phone heights (38px over at 320x568, tap-targets gate);
       the rails list still carries the contract here, and the strip shows on taller screens. */
    .contract-strip { display: none; }
    .deckline { display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }
    .rails-d > summary { font-size: 12px; }
    .wrap { gap: 6px; padding-block: 9px; }
    h1 { font-size: clamp(22px, 4.6vmin, 30px); }
    .rails-d > summary { padding-block: 4px; }
    .more { gap: 5px; }
    .browse-btn { padding: 8px 9px; font-size: 11.5px; min-height: 44px; }
    .browse-btn :global(svg) { display: none; }
  }
  .browse-btn:active { transform: scale(0.96); }
  .browse-btn:hover { color: var(--ink); border-color: var(--edge-strong); }
  .browse-btn.planted.on {
    border-color: var(--ember);
    color: var(--ink);
    box-shadow: 0 0 20px rgba(255, 122, 61, 0.18);
  }

  /* P0 (6308): on phone widths the third vibe card was the one clipped mid-word. Three equal
     cards fit the strip; the fourth begins under the edge fade, which is the swipe cue.
     Round-4 #10 (measured): calc((100% - 14px)/3) makes 3 tiles + 2 gaps = exactly 100%, so
     tile 4 started 3px PAST the strip edge — peek measured -3px at 360px (no affordance).
     Subtracting a further 24px (38 total) puts tile 4's leading edge ~24px inside the strip,
     under the fade: the peek is the cue. Guarded by tests/vibe-strip.journey.mjs. */
  @media (max-width: 480px) {
    .modes > .mode { width: calc((100% - 38px) / 3); min-width: 0; }
  }

  /* SHORT SCREENS (2026-11-28). At 320x568 the content measured 676px in 534 and scrolled — the last size
     where the first screen was not one screen. Nothing interactive drops below its 44px floor here: what
     goes is the onboarding line (read once), the oversized headline, the name captions (the inputs keep
     their aria-labels) and the vertical air. Appended last on purpose — a media block placed before the
     rules it overrides loses to source order, which is how the first attempt "did nothing". */
  @media (max-height: 660px) {
    .teach { display: none; }
    .hero h1, h1 { font-size: 19px; margin: 4px 0 0; }
    .brand { font-size: 10.5px; }
    .names { margin-top: 8px; }
    .plabel { display: none; }
    .modes > .mode { width: calc((100% - 38px) / 3); min-width: 0; padding: 3px 9px; } /* #10: same 24px tile-4 peek arithmetic as the max-width:480 rule above (was fixed 108px: peek4 measured -51px at 320px). Vertical padding 6px->3px reclaims the +5px tile height the narrower width costs (blurb wraps one more line) — tap-targets @320x568 has zero slack (measured fail by exactly 5px before this shave). */
    .matrix-inline { margin-top: 4px; }
    .go-row { gap: 2px 8px; }
    .go-row .start-reason { font-size: 10.5px; }
    .consent-chip { min-height: 48px; }
    .start-btn { height: 48px; }
    .more { margin-top: 6px; }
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
      grid-template-columns: minmax(0, 1fr) minmax(0, 300px);
      grid-template-areas:
        "head matrix"
        "names matrix"
        "strip cta"
        "more more";
      column-gap: 20px;
      align-items: start;
    }
    /* Tracks only shrink if their children do; the fixed widths below are single-column sizes and would
       otherwise push straight back out of the column. */
    .wrap > * { min-width: 0; max-width: 100%; }
    .names, .picker, .cta-row, .advanced { width: 100%; }
    .go-row { width: 100%; }
    .hero { grid-area: head; }
    .names { grid-area: names; }
    .picker { grid-area: strip; }
    .matrix-inline { grid-area: matrix; }
    .go-row { grid-area: cta; }
    .more { grid-area: more; margin-top: 4px; }
    .teach { display: none; }
    .deckline { font-size: 11px; }
  }

  /* NAVIGATION IS NOT SELECTION (2026-11-28). The deck chips own the capsule; these are navigation and read
     as quiet text with an icon. Appended AFTER .browse-btn so the override actually wins — my first attempt
     sat before it and lost to source order, which is the same trap as the media query earlier. */
  .more > .browse-btn {
    border: 0;
    background: transparent;
    box-shadow: none;
    color: var(--ink-dim);
    /* padding-inline-end 10→4 (next-50 A10): THIS rule wins the cascade at phone widths
       (specificity + appended last) — measured at 360px the row overflowed by 33px leaving
       a 17px peek sliver deep in the 44px fade. −4px × 7 items buys a >=28px peek
       (setup-item1 journey). min-width/min-height 44px floors from the base rule stand. */
    padding: 0 4px 0 2px;
    gap: 6px;
  }
  .more > .browse-btn:hover { color: var(--ink); }

  /* MEASURED 2026-12-09 (desktop 1424x800): .more stayed a 560px horizontal scroller even with
     ~1300px of free width, so 'the record' was half-clipped and Privacy & data + Plant a wish sat
     behind the mask with no scrollbar - the same unreachable-control class the topbar fix addressed,
     but in the footer. On pointer-sized viewports the row wraps instead: every entry visible, no
     hidden content. The phone layout (<=699px) is untouched - the scroller is a thumb gesture there
     and its snap behaviour is deliberate. */
  @media (min-width: 700px) {
    .more {
      flex-wrap: wrap; justify-content: center; row-gap: 6px;
      width: min(92vw, 700px); overflow-x: visible;
      mask-image: none; -webkit-mask-image: none;
    }
  }
  /* B8 reservation, sized to the real line (UI audit 2026-12-10): B8 reserved minmax(40px) so the
     reason row could not shift the layout, but a fresh setup ALWAYS has a reason ("Add both names
     to start."), so the 40px was charged on every visit and cost the 320x568 setup its whole
     zero-scroll budget (tap-targets: 14px over). 26px = the one-line reason at every scale; a
     two-line reason (1.3 scale, resume consent) can still shift by one line — that trade is on
     the board for the B8 lane. */
  .go-row.reserve { grid-template-rows: minmax(26px, auto) auto auto; }
  /* UX pass 2026-12-15: un-clipped wrap is the phone default (all 7 entries visible); on short
     screens (<=600px tall) the zero-scroll budget cannot take a second row, so fall back to the
     single-row scroller with the fade there. */
  @media (max-height: 600px) {
    .more { flex-wrap: nowrap; justify-content: flex-start; overflow-x: auto; overscroll-behavior-x: contain;
      scroll-snap-type: x proximity; scrollbar-width: none; -webkit-overflow-scrolling: touch;
      mask-image: linear-gradient(to right, #000 calc(100% - 44px), transparent 100%);
      -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 44px), transparent 100%); }
    .more > .browse-btn { scroll-snap-align: start; }
  }
</style>
