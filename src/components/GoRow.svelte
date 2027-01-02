<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { bumpComprehension } from '../lib/instrument/session-counters';
  import { noteStorageWrite } from '../lib/storage-health';
  import type { HeatLevel } from '../lib/schema';

  // Extracted from Setup.svelte (#19 slice 4): the go-row (consent chip +
  // Start) and the safety rails inside it, incl. strike-out tags and the
  // install card. adultConsent/resumeConsentPending/safeword/strikeOut stay
  // $bindable (Setup owns the save/start gates that read them).
  let {
    resumeLabel = '',
    showFreshForm = false,
    resumeConsentPending = $bindable(),
    adultConsent = $bindable(),
    safeword = $bindable(),
    strikeOut = $bindable(),
    heatCeiling,
    adultSelected,
    canStart,
    startReason,
    safewordRequired,
    poolHasTags,
    onStart,
  }: {
    resumeLabel?: string;
    showFreshForm: boolean;
    resumeConsentPending: boolean | undefined;
    adultConsent: boolean;
    safeword: string;
    strikeOut: string[];
    heatCeiling: HeatLevel;
    adultSelected: boolean;
    canStart: boolean;
    startReason: string;
    safewordRequired: boolean;
    poolHasTags: boolean;
    onStart: () => void;
  } = $props();

  let railsOpen = $state(false);
  // Strike-out tags (top50-v2 #6 consumer): the 16-tag limits taxonomy from
  // docs/content-tags.md, grouped so a person can scan them in one screen.
  // Shown only when tonight's pool actually carries tags (extreme, today).
  const TAG_GROUPS = [
    { label: 'Bodies', tags: ['toys', 'hands-mouth-only', 'penetration', 'oral', 'anal'] },
    { label: 'Dynamics', tags: ['power-play', 'watched', 'watching', 'blindfold', 'restraint'] },
    { label: 'Exposure', tags: ['underwear-on', 'photos-video', 'outside-bedroom'] },
    { label: 'Talk', tags: ['dirty-talk', 'role-play', 'teasing-denial'] },
  ];
  function toggleTag(tag: string) {
    bumpComprehension('strikeToggles');
    strikeOut = strikeOut.includes(tag) ? strikeOut.filter((x) => x !== tag) : [...strikeOut, tag];
  }
  // Install first-run card (below the fold, after the rail): shows until dismissed
  // or installed. Button mirrors Privacy's rule — enabled only by a genuine
  // deferred prompt captured in main.ts, one-shot.
  let installDismissed = $state((() => { try { return localStorage.getItem('ember.install-card-dismissed') === '1'; } catch { return false; } })());
  let cardInstalled = $state(!!window.__emberInstalled || window.matchMedia?.('(display-mode: standalone)').matches === true);
  let cardInstallReady = $state(!!window.__emberInstallPrompt);
  let cardInstallMsg = $state('');
  const showInstallCard = $derived(!installDismissed && !cardInstalled);
  const installCardReason = $derived(!cardInstallReady && showInstallCard ? 'Install prompt not captured yet — use your browser menu' : '');
  onMount(() => {
    const onPrompt = () => { cardInstallReady = true; };
    const onInstalled = () => {
      bumpComprehension('installAccepted');
      cardInstalled = true;
      cardInstallReady = false;
      window.__emberInstallPrompt = null;
      try { localStorage.setItem('ember.install-card-dismissed', '1'); noteStorageWrite(true, 'ember.install-card-dismissed'); } catch { noteStorageWrite(false, 'ember.install-card-dismissed'); }
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); };
  });
  async function promptInstallCard() {
    const p = window.__emberInstallPrompt;
    if (!p || cardInstalled) return;
    await p.prompt();
    bumpComprehension('installPromptShown');
    const choice = await p.userChoice.catch(() => ({ outcome: 'dismissed' as const }));
    // installAccepted counts in onInstalled (appinstalled = ground truth, #8950 flag);
    // a non-accepted prompt choice counts as dismissed here.
    if (choice.outcome !== 'accepted') bumpComprehension('installDismissed');
    window.__emberInstallPrompt = null;
    cardInstallReady = false;
    cardInstallMsg = choice.outcome === 'accepted' ? 'Installing Ember…' : 'No problem — install any time from Privacy & data.';
  }
  function dismissInstallCard() {
    bumpComprehension('installDismissed');
    installDismissed = true;
    try { localStorage.setItem('ember.install-card-dismissed', '1'); noteStorageWrite(true, 'ember.install-card-dismissed'); } catch { noteStorageWrite(false, 'ember.install-card-dismissed'); }
  }
  /** Safeword hint (#8449 sev4): the hint used to be inert text pointing into
   *  the collapsed safety rails — the input was unreachable as presented.
   *  Clicking the hint now opens the rails and focuses the field. */
  async function focusSafeword() {
    railsOpen = true;
    await tick();
    document.querySelector<HTMLInputElement>('[data-testid="safeword-input"]')?.focus();
  }
</script>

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
  <!-- S23 audit 2026-12-22 V4: the de-emphasised class is for the COLLAPSED resume screen only.
       The fresh form renders inside this same branch (resumeLabel set + showFreshForm), so include
       !showFreshForm or the primary CTA reads as plain text there. -->
  <button class={resumeLabel && !showFreshForm && !resumeConsentPending ? 'btn start-btn' : 'btn btn-primary start-btn'} onclick={onStart} disabled={!canStart} data-testid="start">
    Start the night
  </button>
  <section class="rails" data-testid="rails">
    <details class="rails-d" bind:open={railsOpen}>
      <summary><span class="glance dim">Safety: soften · never again · safe word</span></summary>
      <ul class="rail-list">
        <li><strong>Heat ceiling</strong> — cards above level {heatCeiling} of 10 stay out of tonight’s pool.</li>
        <li><strong>Soften</strong> — under the card, shows the easier version.</li>
        <li><strong>Never again</strong> — under the card, retires it for good.</li>
        <li><strong>Safe word</strong> — required before any level 7 or higher card can deal; it appears on those cards while you play.
          <label class="sw-field">Safeword
            <input class="sw-input" data-testid="safeword-input" bind:value={safeword} maxlength="24" placeholder="a word that stops everything" autocomplete="off" aria-label="Safeword" />
          </label>
        </li>
        {#if poolHasTags}
          <!-- Strike-out tags (top50-v2 #6 consumer) live INSIDE the collapsed safety rails,
               like the install card: zero closed-state height, so the first screen keeps its
               ITEM-1 no-scroll budget (measured 2026-12-16: chips were a 379px block on setup
               → 344px overflow at 390x844 once afterdark/curious tags made poolHasTags true). -->
          <li class="strikeout-li" data-testid="strikeout-li">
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
          </li>
        {/if}
        {#if showInstallCard}
          <li data-testid="install-card"><strong>Take Ember with you.</strong> Installed, it opens like an app and plays offline — no account, nothing leaves this phone.
            <span class="ic-row">
              <button class="btn btn-primary" data-testid="install-card-btn" disabled={!cardInstallReady} onclick={promptInstallCard}>Add to home screen</button>
              <button class="btn btn-ghost" data-testid="install-card-dismiss" onclick={dismissInstallCard} aria-label="Dismiss install reminder">Not now</button>
            </span>
            {#if cardInstallMsg}<span class="ic-msg" role="status">{cardInstallMsg}</span>{/if}
            {#if installCardReason}<p class="ic-reason" role="status" data-testid="install-card-reason">{installCardReason}</p>{/if}
          </li>
        {/if}
        <!-- UI audit 2026-12-10 #20: the product's only contract line was spoken once, in the
             first-night splash, at the worst possible moment, and never restated. It lives here
             too — behind the tap, not on the first screen, because 320x568 spends its whole
             zero-scroll budget on the names and the vibe. -->
        <li class="more-help-li" data-testid="more-help"><strong>What the shortcuts do</strong>
          <ul class="more-help-list">
            <li><strong>Play a game</strong> - spin the wheel, shoot, and play the closeness games.</li>
            <li><strong>Browse decks</strong> - flip through any deck without starting a night.</li>
            <li><strong>Pass the phone</strong> - private cards each player reads alone.</li>
            <li><strong>Write a card</strong> - your own cards, dealt into every mode.</li>
            <li><strong>the record</strong> - what you two have kept: counted, never scored.</li>
            <li><strong>Privacy &amp; data</strong> - export, import, or delete everything Ember stores.</li>
            <li><strong>Plant a wish</strong> - each of you writes one wish the other won't see; it arrives tonight as a card.</li>
          </ul>
        </li>
        <li><strong>The contract</strong> — skipping is always free, and ending warm is the only rule.</li>
      </ul>
    </details>
  </section>
  {#if startReason && !(resumeConsentPending && !adultConsent)}<p class="start-reason" data-testid="start-reason" role="status">{startReason}</p>{/if}
  {#if safewordRequired && !safeword.trim()}<button type="button" class="start-reason sw-hint" data-testid="safeword-hint" onclick={focusSafeword}>Level 7+ cards need a safeword first — set one in the safety rails, or at the first level-7 card.</button>{/if}
</div>
{/if}

<style>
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
  /* r13v: the safeword field gets the same debossed press-box treatment as the name
     fields (SetupHeader r13k) — writing INTO the stock, not onto a line. */
  .sw-input { min-height: 44px; padding: 8px 10px; border: 1px solid color-mix(in srgb, var(--gold) 26%, #1b0f0a); border-radius: 6px 5px 7px 5px / 5px 7px 5px 6px; background: color-mix(in srgb, var(--shell-stock) 94%, #000 6%); color: var(--ink); font-family: var(--font-display); font-size: 14px; text-transform: none; letter-spacing: normal;
    box-shadow: inset 0 2px 3px rgba(0, 0, 0, 0.55), inset 0 -1px 0 rgba(255, 226, 178, 0.16), 0 1px 0 rgba(255, 226, 178, 0.10); }
  .sw-input:focus { outline: none; border-color: color-mix(in srgb, var(--gold) 55%, #1b0f0a); }
  .ic-row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 6px; }
  .ic-msg { display: block; margin-top: 4px; font-size: 12px; }
  .ic-reason { margin: 4px 0 0; font-size: 11.5px; color: var(--ink-dim); }
  .more-help-list { margin: 6px 0 0; padding-left: 16px; display: flex; flex-direction: column; gap: 3px; }
  .rail-list strong { color: var(--ink); font-weight: 700; }

  /* ITEM 1: the rails and the call to action share a row on wide screens so the Start
     button stays above the fold. Measured before this rule: at 1280x900 the button sat
     at y=906..960 (below the fold) and at 1280x720 at y=821..875. */
  /* Strike-out chips (top50-v2 #6): 44px targets, grouped scan; struck = ember fill. */
  .strikeout { width: 100%; display: flex; flex-direction: column; gap: 8px; padding: 4px 0 2px; }
  .strikeout-head { margin: 0; font-size: 12px; letter-spacing: 0.04em; }
  .tag-group { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .tag-group-label { font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; min-width: 64px; }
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
      "swhint swhint"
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
  .consent-chip:focus-within { outline: 2px solid var(--ember-soft); outline-offset: 2px; border-radius: 10px; }
  .consent-chip .tick { width: 18px; height: 18px; border-radius: 6px; border: 1.5px solid var(--edge-strong); }
  .consent-chip.on { border-color: color-mix(in srgb, var(--good) 60%, transparent); background: color-mix(in srgb, var(--good) 10%, transparent); color: var(--good); }
  .consent-chip.on .tick { background: var(--good); border-color: transparent; }
  .start-btn { grid-area: start; height: 52px; border-radius: var(--cta-radius, 5px); font-size: 15px; }
  /* r13q (setup jury x3: "START THE NIGHT is a plain sans-serif button; typography
     tension flattens"): the CTA label sets in the display serif at cap-height, wide
     tracked, stamped into the plate — matching the engraved-letterpress read of the
     card titles. The ghost-tile overrides below are media-query duplicates; this
     scoped rule (with .btn-primary cascade) wins for the fresh form. */
  .start-btn:not(:disabled) {
    font-family: var(--font-display, Georgia, serif);
    font-weight: 640;
    font-variation-settings: 'SOFT' 30, 'WONK' 1, 'opsz' 40;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    text-shadow: 0 -1px 0 rgba(255, 232, 190, 0.18), 0 1px 1px rgba(0, 0, 0, 0.6);
  }
  /* Figure-ground on a warm backdrop: the button is fully opaque yet read as disabled
     against the lit haze. The shared card shadow (a token, not a raw colour) lifts it back. */
  .start-btn:not(:disabled) { box-shadow: var(--cta-shadow); }
  /* The rails summary is the ONLY entry to the safeword field, the strike-out
     chips and the install card, so it is never display:none (audit #12: below
     661px height all three were unreachable unless the ceiling was >=7).
     Closed, it costs one 44px summary row; the setup column scrolls and the
     dock stays sticky if a short phone cannot fit it. */
  .go-row .rails { grid-area: safety; display: block; background: none; border: 0; padding: 0; box-shadow: none; }
  /* Compact opened panel on short screens: the decision rows (safeword input,
     strike-out chips, install) stay; reference rows yield. */
  @media (max-height: 660px) {
    .go-row .rail-list li:not(:has(.sw-input)):not(.strikeout-li):not([data-testid="install-card"]) { display: none; }
  }
  /* It is a <summary>: a control, so the 44px floor applies (tap-targets caught a 18px version immediately).
     The space is paid for by the strip and the rail, not by shrinking a target. */
  .go-row .rails-d summary { list-style: none; min-height: 44px; display: flex; align-items: center;
    justify-content: center; font-size: 11px; }
  .go-row .rails-d summary::-webkit-details-marker { display: none; }
  .go-row .rails-d summary { padding: 2px 2px; }
  .go-row .start-reason { grid-area: reason; margin: 0; font-size: 11.5px; color: var(--ink-dim); }
  .start-reason { font-size: 13px; color: var(--ink-dim); text-align: center; margin: 0; }
  .sw-hint { background: none; border: 0; font: inherit; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; width: 100%; min-height: 44px; padding: 6px 0; }
  /* Own grid row: both carry .start-reason, and sharing the 'reason' cell stacked the safeword
     hint on top of 'Add both names to start.' whenever the names were empty on a level-7+ vibe. */
  .go-row .sw-hint { grid-area: swhint; }

  @media (min-width: 1000px) {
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
      "swhint swhint"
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
  .consent-chip.on { border-color: color-mix(in srgb, var(--good) 60%, transparent); background: color-mix(in srgb, var(--good) 10%, transparent); color: var(--good); }
  .consent-chip.on .tick { background: var(--good); border-color: transparent; }
  .start-btn { grid-area: start; height: 52px; border-radius: 14px; font-size: 15px; }
  }
  @media (max-height: 900px) {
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
      "swhint swhint"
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
  .consent-chip.on { border-color: color-mix(in srgb, var(--good) 60%, transparent); background: color-mix(in srgb, var(--good) 10%, transparent); color: var(--good); }
  .consent-chip.on .tick { background: var(--good); border-color: transparent; }
  .start-btn { grid-area: start; height: 52px; border-radius: 14px; font-size: 15px; }
  }
  /* B8 reservation, sized to the real line (UI audit 2026-12-10): B8 reserved minmax(40px) so the
     reason row could not shift the layout, but a fresh setup ALWAYS has a reason ("Add both names
     to start."), so the 40px was charged on every visit and cost the 320x568 setup its whole
     zero-scroll budget (tap-targets: 14px over). 26px = the one-line reason at every scale; a
     two-line reason (1.3 scale, resume consent) can still shift by one line — that trade is on
     the board for the B8 lane. */
  .go-row.reserve { grid-template-rows: minmax(26px, auto) auto auto; }
  @media (max-height: 900px) {
    .rail-list { font-size: 12.5px; }
  }
  @media (max-height: 780px) {
    .rails-d > summary { font-size: 12px; }
    .rails-d > summary { padding-block: 4px; }
  }
  @media (max-height: 660px) {
    .go-row { gap: 2px 8px; }
    .go-row .start-reason { font-size: 11px; }
    .consent-chip { min-height: 48px; }
    .start-btn { height: 44px; }
  }
  @media (max-height: 460px) {
    .rails-d > summary { padding-block: 4px; }
  }
  @media (max-height: 480px) and (min-width: 640px) {
    /* The cta cell is 300px wide: the safeword rails kept their 560px min(92vw,560px) width and
       blew the grid out to 1024px (Start ran off the right edge). Cap every part to the cell. */
    .go-row { width: 100%; max-width: 100%; min-width: 0; grid-area: cta; grid-template-columns: auto minmax(0, 1fr); }
    .go-row .rails { width: 100%; max-width: 100%; }
    .rail-list { grid-template-columns: 1fr; }
    .go-row .sw-hint { font-size: 11px; line-height: 1.3; padding: 2px 0; }
  }
  /* Direction B (2026-12-28): stamped outline, not a filled slab. Appended LAST to win
     source order over the media-block copies; .btn-primary is untouched elsewhere. */
  .start-btn {
    border-radius: 2px; font-size: 13px;
    letter-spacing: 0.18em; text-transform: uppercase; font-weight: 700;
    background: transparent; background-image: none;
    border: 1px solid color-mix(in srgb, var(--ember) 75%, transparent);
    color: var(--ember-soft);
    box-shadow: none;
  }
  /* Visual audit 2026-12-30: the rails' 92vw width forced the grid wider than the
     setup sheet, so Start bled off the right edge; and the transparent stamped
     outline was the lowest-contrast element on screen. Contain every track to
     the sheet and give the primary CTA a filled, high-contrast face. */
  .go-row { width: min(100%, 640px); max-width: 100%; min-width: 0; box-sizing: border-box;
    grid-template-columns: auto minmax(0, 1fr); }
  .go-row .rails { width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box; }
  .start-btn { width: 100%; min-width: 0; box-sizing: border-box;
    border-radius: var(--cta-radius);
    background: var(--cta-bg);
    border: 1px solid var(--cta-border); color: var(--cta-ink);
    box-shadow: var(--cta-shadow); }
  /* r35 (jury: "glowing gradient button / standard dark container"): the breathing
     ember halo is gone. Enabled Start is a raised stamped plate: fibre grain, lit top
     lip, inked foot, letterpress label — no glow, no animation. */
  .start-btn:not(:disabled) {
    background-image: url('../textures/paper-fiber.webp');
    background-size: 120px 120px;
    background-blend-mode: multiply;
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--ember-soft) 34%, transparent),
      inset 0 -2px 0 color-mix(in srgb, var(--bg) 48%, transparent),
      0 1px 0 color-mix(in srgb, var(--bg) 75%, transparent);
    text-shadow: 0 1px 0 color-mix(in srgb, var(--bg) 55%, transparent);
    animation: none;
  }
  .start-btn:not(:disabled):hover { filter: brightness(1.05); }
  .consent-chip { transition: transform 0.38s var(--spring-pop), border-color 0.2s ease, background-color 0.2s ease; }
  .consent-chip:active { transform: scale(0.94, 0.92); transition-duration: 0.08s; }
  .consent-chip.on .tick { box-shadow: 0 0 10px -1px rgba(126, 201, 138, 0.8); }
  .tag-chip { transition: transform 0.38s var(--spring-pop), background-color 0.2s ease, border-color 0.2s ease, box-shadow 0.25s ease; }
  .tag-chip:active { transform: scale(0.92, 0.9); transition-duration: 0.08s; }
  .tag-chip.on { box-shadow: 0 4px 16px -6px rgba(255, 122, 61, 0.7); }
  /* r34 (setup jury x2: "disabled Start reads as frosted glass"): 12% white ink over
     the felt was a translucent pale slab. The disabled CTA is now a dark EMPTY PLATE
     pressed into the table — opaque near-black stock, hairline rim, un-inked label.
     Still solid colour only: fontscale13-small pins bgImage=none + shadow=none. */
  .start-btn:disabled { background: color-mix(in srgb, var(--bg) 90%, var(--gold) 5%);
    border-color: color-mix(in srgb, var(--edge) 55%, transparent); color: var(--ink-dim); box-shadow: none; }
  /* ROUND-6 #11 (r6-02, 2027-01-01): disabled Start was the largest element on
     setup, inviting the dead tap. It steps DOWN (44px/13px/dim label) instead of
     fading — full opacity kept per the 2026-12-23 disabled-CTA decision.
     Enabled state untouched: 52px + breathe stay the wake-up affordance. */
  .start-btn:disabled { height: 44px; font-size: 13px; letter-spacing: 0.16em; color: var(--ink-dim); }
  /* Final polish 2026-12-30: empty chip column + gap inset Start 8px from the
     column edge every other section shares; gap moves onto the chip itself. */
  .go-row { column-gap: 0; }
  .consent-chip { margin-right: 8px; }
  .start-btn { font-size: 14.5px; letter-spacing: 0.14em; }
  .go-row .rails-d summary { font-size: 12px; }
</style>
