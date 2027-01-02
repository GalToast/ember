<script lang="ts">
  import Icon from '../Icon.svelte';
  import { dialogFocus } from '../../lib/app-focus';
  import { type Names } from '../../lib/setup-data';
  import { prefetchState, prefetchBadgeLabel } from '../../lib/pwa/prefetch.svelte';

  let {
    names = $bindable(),
    resumeLabel = '',
    resumeConsentPending = false,
    showFreshForm = $bindable(false),
    onResume,
    onRestart,
  }: {
    names: Names;
    resumeLabel: string;
    resumeConsentPending?: boolean;
    showFreshForm: boolean;
    onResume: () => void;
    onRestart: () => void;
  } = $props();

  // 'start fresh instead' confirmation — local to this panel; onRestart is
  // owned by Setup (the coordinator) and called when the user confirms.
  let freshArmed = $state(false);
</script>

<header>
  <div class="embers" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
  <div class="brand"><Icon name="heart" size={24} /> Ember</div>
  {#if !resumeLabel}
    <h1 class="display">Played best <em>tangled up</em> together.</h1>
    <!-- UX pass 2026-12-15: the second tagline ("Cuddle in, get comfortable…") was cut — the
         teach-line below already says what the screen is for; one line per idea. -->
    <!-- ITEM 1: one plain line that teaches the game. MEASURED: the app has NO session
         length and no timer (no duration anywhere in src), so this line states the four real
         steps and claims no duration. -->
    <p class="teach" data-testid="teach-line">Two names, pick a vibe, draw cards together, skipping is free — stop whenever you want.</p>
  {:else}
    <h1 class="display return-title">Welcome back{#if names.a?.trim()}<em class="return-names">{names.a.trim()}{names.b?.trim() ? ` & ${names.b.trim()}` : ''}</em>{:else}.{/if}</h1>
  {/if}
  {#if prefetchState.status !== 'idle'}
    <p class="dim tiny" data-testid="night-ready-badge" aria-live="polite">{prefetchBadgeLabel(prefetchState.status)}</p>
  {/if}
</header>
{#if resumeLabel}
  <!-- UX rescue 2026-12-25: on a resumed night the old surface showed a bare green pill,
       a black caption pill and an underlined raw link floating over an empty photo — all
       controls below the header were hidden, producing a 2/10 wireframe on the S23.
       One composed welcome-back card gives the return visit a real focal point while
       keeping every testid, label and handler intact. -->
  <section class="resume-card" class:consent-pending={resumeConsentPending} aria-label="Your night in progress">
    <p class="resume-eyebrow">Your night is still open</p>
    <div class="resume-row" data-testid="resume-row">
      <button class="resume" onclick={onResume}>
        <Icon name="pass" size={17} /> {resumeLabel}
      </button>
    </div>
    <p class="resume-or">{resumeConsentPending
      ? 'Confirm you are both 18+ below to resume your night.'
      : showFreshForm ? 'Resuming keeps tonight as-is — starting below begins a new night.' : 'Resuming keeps tonight as-is. Nothing is lost.'}</p>
    <button class="fresh-form-toggle" data-testid="fresh-form-toggle" aria-expanded={showFreshForm} onclick={() => (showFreshForm = !showFreshForm)}>{showFreshForm ? 'Hide new-night setup' : 'Start a new night instead'}</button>
  </section>
  <!-- One new-night control on the default resumed screen (2026-12-20): 'start fresh'
       and the toggle both promised a new night with different effects. The discard link
       now lives only inside the opened new-night form, with its consequence spelled out.
       UX-12 (audit 2026-11-10): the resume counter grows unbounded across test sessions
       and a quiet discard stays available once the form is open. -->
  {#if showFreshForm}
    {#if freshArmed}
      <div class="fresh-confirm" role="alertdialog" aria-modal="true" aria-label="Discard this night?" use:dialogFocus={{ close: () => (freshArmed = false), initial: '[data-testid="fresh-cancel"]' }}>
        <span class="fc-q">Discard the night in progress?</span>
        <button class="fresh fc-yes" data-testid="fresh-confirm" onclick={() => { freshArmed = false; onRestart(); }}>Yes, start over</button>
        <button class="fresh fc-no" data-testid="fresh-cancel" onclick={() => (freshArmed = false)}>Keep it</button>
      </div>
    {:else}
      <button class="fresh" data-testid="fresh" onclick={() => (freshArmed = true)}>Discard this night and start over</button>
    {/if}
  {/if}
{/if}

{#if !resumeLabel || showFreshForm}
<section class="names" data-testid="names">
  <!-- Premium flourish (Fred 2026-12-30: the wavy SVG thread read cheap).
       A jeweller's hairline instead: p1 light fading through ember to p2,
       a cut diamond at the centre where the two meet, and a slow light
       sweep travelling the line like light across a ring band. -->
  <div class="thread" aria-hidden="true"><span class="thread-diamond"></span></div>
  <div class="nfield">
    <label class="plabel p1" for="name-a">
      <span class="dot p1"></span><span class="pname">You</span>
    </label>
    <input id="name-a" data-testid="name-a" type="text" class="p1" placeholder="Your name" maxlength="14" aria-label="Your name (player one)" bind:value={names.a} />
  </div>
  <div class="amp display">&</div>
  <div class="nfield">
    <label class="plabel p2" for="name-b">
      <span class="pname">Them</span><span class="dot p2"></span>
    </label>
    <input id="name-b" data-testid="name-b" type="text" class="p2" placeholder="Their name" maxlength="14" aria-label="Their name (player two)" bind:value={names.b} />
  </div>
  <!-- Silent maxlength truncation was audit #12: say it the moment it bites,
       without adding a counter that costs layout on a 320x568 budget. -->
  {#if names.a.length >= 14 || names.b.length >= 14}
    <p class="dim tiny" role="status" data-testid="name-limit">Names stop at 14 characters.</p>
  {/if}
</section>
{/if}

<style>
  /* The h1 is focused programmatically on open (tabindex -1) for screen readers.
     It is never keyboard-reachable, so the browser's focus ring is noise on screen. */
  h1.display:focus { outline: none; }
  header { position: relative; text-align: center; max-width: 640px; display: flex; flex-direction: column; gap: 12px; }
  /* Ambient ember glow: the dark band gets slow life instead of emptiness. CSS-only,
     behind the content, and still under prefers-reduced-motion. */
  header::before {
    content: '';
    /* Fixed, not absolute: a decorative glow must never add to the page's
       scrollable overflow (tap-targets measured +190px at 780x360 and +105px
       at 320x568 on 2026-12-22). */
    position: fixed; inset: 0;
    background: radial-gradient(closest-side, color-mix(in srgb, var(--ember) 20%, transparent), transparent 72%),
                radial-gradient(closest-side, color-mix(in srgb, var(--ember-soft) 10%, transparent), transparent 50%),
                linear-gradient(color-mix(in srgb, var(--ember) 4%, transparent), transparent 85%);
    animation: ember-breathe 9s ease-in-out infinite alternate;
    pointer-events: none; z-index: 0;
  }
  header > * { position: relative; z-index: 1; }
  @keyframes ember-breathe {
    from { opacity: 0.5; transform: scale(0.95); }
    to   { opacity: 1; transform: scale(1.06); }
  }
  @media (prefers-reduced-motion: reduce) { header::before { animation: none; opacity: 0.7; } }
  /* Drifting embers: motion reads when a tint does not. 4 dots (bundle diet 2026-12-22). */
  .embers { position: absolute; inset: 0; overflow: hidden; pointer-events: none; z-index: 0; }
  .embers i {
    position: absolute; bottom: 14%; width: 3px; height: 3px; border-radius: 50%;
    background: var(--ember-soft); box-shadow: 0 0 6px 2px color-mix(in srgb, var(--ember) 55%, transparent);
    opacity: 0; animation: ember-rise 7s linear infinite;
  }
  .embers i:nth-child(1) { left: 14%; animation-delay: 0s; animation-duration: 6.5s; }
  .embers i:nth-child(2) { left: 27%; animation-delay: 2.5s; animation-duration: 8s; }
  .embers i:nth-child(3) { left: 38%; animation-delay: 1.2s; animation-duration: 7s; }
  .embers i:nth-child(4) { left: 50%; animation-delay: 4s; animation-duration: 9s; }
  @keyframes ember-rise {
    0%   { transform: translateY(0) scale(0.6); opacity: 0; }
    15%  { opacity: 0.9; }
    100% { transform: translateY(-280px) scale(1.1); opacity: 0; }
  }
  @media (prefers-reduced-motion: reduce) { .embers { display: none; } }
  .brand {
    display: inline-flex; align-items: center; gap: 9px; justify-content: center;
    font-family: var(--font-ui);
    font-weight: 700; letter-spacing: 0.3em; text-transform: uppercase; font-size: 12px; color: var(--ember-soft);
  }
  /* eccentric touch: the brand heart breathes with ember light (previously a raw rgba colour) */
  .brand :global(svg) { animation: emberBreathe 3s ease-in-out infinite; }
  @keyframes emberBreathe {
    0%, 100% { filter: drop-shadow(0 0 6px color-mix(in srgb, var(--ember) 40%, transparent)); }
    50% { filter: drop-shadow(0 0 14px color-mix(in srgb, var(--ember) 70%, transparent)); }
  }
  h1 { font-size: clamp(30px, 6vmin, 58px); }
  /* Direction B (quiet luxury, 2026-12-28): one accent. The p1->p2 gradient read as a
     second colour system next to the ember chrome; the italic now carries the voice alone. */
  h1 em {
    font-style: italic;
    font-variation-settings: 'SOFT' 80, 'WONK' 1;
    color: var(--ember-soft);
  }
  header p { font-size: clamp(14px, 1.9vmin, 17px); line-height: 1.55; max-width: 42ch; margin-inline: auto; }
  /* ITEM 1: the one plain teaching line. */
  .teach { font-size: clamp(13.5px, 1.8vmin, 16px); font-weight: 600; color: var(--ink); max-width: 48ch; margin-inline: auto; }

  /* Measured on the S23: the label + 'start fresh' wrapped to two lines and cost 107px. One line now, and
     the label truncates rather than pushing the row taller (the count is repeated on the play screen). */
  /* Composed return card: one ember-tinted surface instead of floating pills on a photo. */
  .resume-card {
    margin-top: clamp(24px, 12vh, 120px);
    display: flex; flex-direction: column; align-items: center; gap: 10px;
    width: min(92vw, 460px); max-width: 100%;
    padding: clamp(18px, 4vmin, 28px) clamp(14px, 4vw, 24px);
    /* 2.9.32: flatten — resume content sits directly on the sheet (no nested card-in-card
       border/bg/shadow). Fred: one homogenous surface, not a card inside a panel. */
    background: none;
    border: 0;
    box-shadow: none;
  }
  /* Consent P0 (device 2026-12-25): when a saved adult night lacks mutual consent,
     only the 18+ consent row below is the real action. De-emphasize the resume CTA
     so two bright CTAs do not compete; it stays clickable for the consent journey. */
  .resume-card.consent-pending .resume {
    background: var(--glass); border-color: var(--edge-strong); color: var(--ink-dim);
    box-shadow: none;
  }
  .resume-eyebrow {
    margin: 0; font-family: var(--font-ui); font-size: 11px; font-weight: 700;
    letter-spacing: .22em; text-transform: uppercase; color: var(--ember-soft);
  }
  .return-title { font-size: clamp(24px, 5.2vmin, 40px); margin: 0; }
  /* 2.9.35: names sat at --ink-dim over the hero artwork -> ~1.48:1 contrast (panel r6).
     Brighten to --ink + soft shadow so the welcoming names stay legible over the art. */
  .return-names { font-size: .62em; display: block; margin-top: 2px; color: var(--ink); text-shadow: 0 1px 3px color-mix(in srgb, var(--bg) 55%, transparent); }
  .resume-row { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: nowrap; width: 100%; }
  .resume-row .resume { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
    padding: 13px 18px; font-size: clamp(14px, 1.9vmin, 16px); }
  .resume {
    display: inline-flex; align-items: center; justify-content: center; gap: 10px;
    width: 100%; min-height: 50px; /* 44px floor + presence */
    padding: 13px 22px; border-radius: var(--cta-radius);
    /* r29 matte: the ember CTA plate, same as every other primary. Dark ink on the
       ember plate clears 7.0:1 (WCAG AA and AAA). */
    background: var(--cta-bg);
    border: 1px solid var(--cta-border);
    color: var(--cta-ink); font-weight: 800; font-size: clamp(13px, 1.8vmin, 15px);
    box-shadow: var(--cta-shadow); }
  .resume:active { transform: scale(0.98); }
  .fresh-confirm {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: center;
    gap: 6px 14px; padding: 8px 12px; border-radius: var(--r-sm);
    /* previously a raw rgba border and background */
    border: 1px solid color-mix(in srgb, var(--ember) 45%, transparent);
    background: color-mix(in srgb, var(--ember) 12%, transparent); }
  .fc-q { font-size: 13px; color: var(--ink); }
  .fresh-confirm .fresh { margin: 0; min-height: 44px; }
  .fc-yes { color: var(--ember-soft); font-weight: 700; }
  .fresh-form-toggle { display: inline-flex; align-items: center; justify-content: center;
    min-height: 44px; padding: 8px 18px; border-radius: var(--r-pill);
    background: none;
    border: none; text-decoration: underline; text-underline-offset: 3px; color: var(--ink); font-size: 13px; font-weight: 600; } /* 2.9.37: de-framed secondary (link, not a box) */
  .resume-or { margin: 0; color: var(--ink); background: none; padding: 4px 10px; font-size: 12.5px; text-align: center; line-height: 1.4; /* 2.9.37: de-framed - reassurance sits on the sheet, no plate */ }
  /* UX-12: quiet link-style discard for a stale night */
  .fresh {
    display: block; margin: 8px auto 0; padding: 6px 14px;
    background: none; border: none; color: var(--ink-dim);
    font-size: 12.5px; text-decoration: underline; text-underline-offset: 3px;
    min-height: 44px; /* was 36: a destructive action needs a reliable target */ }

  /* ITEM 1: each name field is a labelled PLAYER block. The label carries that player's
     name in their colour once it is typed, so the old unexplained dots now mean something. */
  .names { position: relative; display: flex; align-items: flex-end; gap: clamp(8px, 1.6vmin, 16px); width: min(88vw, 520px); max-width: 100%; box-sizing: border-box; padding-inline: 6px; } /* re-audit: You/Them dots clipped at sheet edges */
  @media (prefers-reduced-motion: reduce) {
    }
  .nfield { position: relative; z-index: 1; flex: 1; display: flex; flex-direction: column; gap: 7px; min-width: 0; }
  /* Direction B (2026-12-28): ruled lines, not boxes - scoped to the name fields. */
  .nfield input[type='text'] {
    background: transparent; border: 0; border-bottom: 1px solid var(--edge);
    padding: 8px 2px; min-height: 48px; font-family: var(--font-display); font-style: italic;
  }
  .nfield input[type='text']:focus { border-bottom-color: var(--ember-soft); }
  .plabel {
    display: inline-flex; align-items: center; gap: 8px; min-width: 0; max-width: 100%;
    font-size: 12.5px; font-weight: 700; letter-spacing: 0.03em;
    /* P0 (6308): the thread runs behind this row; a label-sized page-colour plate gives
       it a deliberate gap at the text instead of striking through 'Player one/two'. */
    align-self: flex-start; padding: 1px 5px; border-radius: 6px;
    background: color-mix(in srgb, var(--bg) 82%, transparent); }
  /* 2026-12-30 ruling (muse-vm 8108): bright labels win — full --p1/--p2 tokens,
     not a muted 55% mix. Plate stays the page-colour dark fill (P0 6308) — the
     cream plate fights the dark/homogenous sheet (2.9.25 + dark felt 12-30). */
  .plabel.p1 { color: var(--p1); }
  .plabel.p2 { color: var(--p2); justify-content: flex-end; align-self: flex-end; }
  /* font-scale 1.3: player names must never silently truncate — wrapping to a
     second line beats losing whose name it is. */
  .pname { overflow: hidden; text-overflow: ellipsis; white-space: normal; }
  .dot { width: 7px; height: 7px; border-radius: 50%; flex: none; }
  /* r13k: seat dots are STAMPED pips, not neon LEDs — the same deepening the topbar
     diamonds got, plus a struck-metal edge so they read as punched pins. */
  .dot.p1 { background: color-mix(in srgb, var(--p1) 62%, #3a2a18); box-shadow: inset 0 1px 1px rgba(255, 232, 188, 0.3), inset 0 -1px 1px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(0, 0, 0, 0.5); }
  .dot.p2 { background: color-mix(in srgb, var(--p2) 62%, #3a2a18); box-shadow: inset 0 1px 1px rgba(255, 232, 188, 0.3), inset 0 -1px 1px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(0, 0, 0, 0.5); }
  .amp { position: relative; z-index: 1; padding-bottom: 12px; font-family: var(--font-display); font-size: clamp(22px, 3.4vmin, 34px); color: var(--ink-dim); animation: ampGlow 4s ease-in-out infinite; }
  /* previously a raw rgba text shadow */
  @keyframes ampGlow {
    0%, 100% { opacity: 0.6; }
    50% { opacity: 1; text-shadow: 0 0 20px color-mix(in srgb, var(--ember-soft) 10%, transparent); }
  }

  @media (max-height: 900px) {
    header p.dim { display: none; }
    h1 { font-size: clamp(24px, 5vmin, 34px); }
  }
  @media (max-height: 460px) {
    .brand { display: none; }
    h1 { font-size: clamp(17px, 3.4vmin, 24px); }
    header, .teach { gap: 2px; }
    .teach { display: none; }
    .resume, .fresh { min-height: 40px; }
  }
  @media (max-height: 780px) {
    /* Overflow UI: the You/Them label used to vanish once a name was typed
       (placeholder gone too), leaving two anonymous fields. Keep it as a
       small overlay chip on the field edge — same height budget. */
    /* r33: background none — the final-polish rule below drops the black pill, but this
       higher-specificity media rule kept it alive at <=780px (the S23 height), so the
       You/Them labels sat in dark pills over the art. Halo comes from the later rule. */
    .nfield .plabel { position: absolute; top: -8px; z-index: 2; font-size: 10.5px;
      padding: 0 2px; background: none; }
    .nfield .plabel.p1 { left: 8px; }
    .nfield .plabel.p2 { right: 8px; left: auto; }
    /* B8: with the label (and its plate) gone, the thread svg struck across the field tops.
       Fade it out once typing starts on small screens instead of crossing the inputs. */
    .names:has(input:not(:placeholder-shown)) .thread { opacity: 0; }
    h1 { font-size: clamp(22px, 4.6vmin, 30px); }
  }
  @media (max-height: 660px) {
    /* fontscale13-small pin (support #9): at 320x568 + system font_scale 1.3 the
       Start button sits 22px below the fold in Setup; here the header/h1 shave buys back
       vertical air so the whole first screen stays one screen. */
    header { gap: 6px; }
    h1 { font-size: 17px; }
    .brand :global(svg) { width: 18px; height: 18px; }
    .teach { display: none; }
    /* RESTORED 2026-12-16: at 320x568 this keeps the h1 at 19px on ONE line. */
    h1 { font-size: 19px; margin: 4px 0 0; }
    .brand { font-size: 11px; }
    .names { margin-top: 14px; }
  }
  @media (max-height: 480px) and (min-width: 640px) {
    .names { grid-area: names; }
    .teach { display: none; }

  }
  /* Micro-polish 2026-12-30: drifting embers crossed the headline text.
     Confine them to the brand row's band so the type stays clean. */
  .embers { inset: 0 0 auto; height: 34px; }
  .embers i { bottom: 2px; }
  @keyframes ember-rise {
    0%   { transform: translateY(0) scale(0.6); opacity: 0; }
    15%  { opacity: 0.85; }
    100% { transform: translateY(-26px) scale(1.1); opacity: 0; }
  }
  /* Name fields: faint ruled lines gave no input affordance (and the focused
     field suddenly grew a rounded box its sibling lacked). Both fields now
     wear the same quiet plate; focus only deepens it. Height unchanged. */
  .nfield input[type='text'] {
    /* r13k (setup jury 5.5-7.0: "name inputs use classic SaaS frosted glass / stroke
       styling"): the field is now a DEBOSSED PRESS BOX — opaque shell stock (never
       translucent), fibre grain, dark top inset + lit lower lip, and NO outer glow.
       You are writing onto the card, not into a text field. */
    background:
      url('../textures/paper-fiber.webp'),
      color-mix(in srgb, var(--gold) 8%, var(--bg));
    background-size: 120px 120px, auto;
    background-blend-mode: multiply, normal;
    border: 1px solid color-mix(in srgb, var(--gold) 26%, #1b0f0a);
    border-radius: 6px 5px 7px 5px / 5px 7px 5px 6px;
    padding: 8px 12px;
    box-shadow:
      inset 0 2px 3px rgba(0, 0, 0, 0.55),
      inset 0 -1px 0 rgba(255, 226, 178, 0.16),
      0 1px 0 rgba(255, 226, 178, 0.10);
  }
  .nfield input[type='text']::placeholder { color: var(--ink-dim); opacity: 0.72; }
  .nfield input[type='text']:focus {
    border-color: color-mix(in srgb, var(--gold) 55%, #1b0f0a);
    background: color-mix(in srgb, var(--gold) 12%, var(--bg));
    box-shadow:
      inset 0 2px 3px rgba(0, 0, 0, 0.5),
      inset 0 -1px 0 rgba(255, 226, 178, 0.22),
      0 0 0 1px rgba(0, 0, 0, 0.45);
    outline: none;
  }
  /* Final polish 2026-12-30: one column edge (names match picker/matrix/Start
     at 92vw), thread ends under the dots instead of streaking past the labels,
     teach line steps below the headline, labels lose the black pill. */
  .names { width: min(92vw, 480px); padding-inline: 0; }
  .teach { font-weight: 550; color: color-mix(in srgb, var(--ink) 84%, transparent); }
  .plabel { background: none; padding-inline: 0; text-shadow: 0 0 9px var(--bg), 0 0 5px var(--bg); }
  /* r34: the rounded --r-sm box overrode the r13k die-cut press box and read as a
     modern rounded input (jurors: "SaaS chrome"). Restore the uneven press-box corner. */
  .nfield input[type='text'] { border-radius: 6px 5px 7px 5px / 5px 7px 5px 6px; }

  /* --- premium flourish: hairline + diamond + light sweep --- */
  .thread {
    position: absolute; left: 10px; right: 10px; top: 13px; height: 1px;
    pointer-events: none; z-index: 0;
    background: linear-gradient(90deg,
      transparent,
      color-mix(in srgb, var(--p1) 75%, transparent) 18%,
      color-mix(in srgb, var(--ember-soft) 90%, transparent) 50%,
      color-mix(in srgb, var(--p2) 75%, transparent) 82%,
      transparent);
    box-shadow: 0 0 10px color-mix(in srgb, var(--ember) 45%, transparent);
    transition: opacity 0.4s ease;
  }
  /* travelling light: a bright segment sweeps the band every 6s */
  .thread::before {
    content: ''; position: absolute; inset: -1px 0;
    background: linear-gradient(90deg, transparent, var(--ink) 50%, transparent);
    background-size: 22% 100%; background-repeat: no-repeat;
    animation: thread-sweep 6s ease-in-out infinite;
    opacity: 0.85;
  }
  @keyframes thread-sweep {
    0% { background-position: -30% 0; }
    55%, 100% { background-position: 130% 0; }
  }
  /* the cut diamond where You and Them meet */
  .thread-diamond {
    position: absolute; left: 50%; top: 50%;
    width: 7px; height: 7px;
    transform: translate(-50%, -50%) rotate(45deg);
    background: linear-gradient(135deg, var(--ink), var(--ember-soft) 55%, var(--ember));
    box-shadow: 0 0 12px color-mix(in srgb, var(--ember) 80%, transparent),
                inset 0 0 2px color-mix(in srgb, white 90%, transparent);
    animation: diamond-breathe 4s ease-in-out infinite;
  }
  @keyframes diamond-breathe {
    0%, 100% { box-shadow: 0 0 8px color-mix(in srgb, var(--ember) 55%, transparent), inset 0 0 2px color-mix(in srgb, white 90%, transparent); }
    50% { box-shadow: 0 0 18px color-mix(in srgb, var(--ember) 95%, transparent), inset 0 0 3px white; }
  }
  @media (prefers-reduced-motion: reduce) {
    .thread::before { animation: none; opacity: 0; }
    .thread-diamond { animation: none; }
  }
</style>
