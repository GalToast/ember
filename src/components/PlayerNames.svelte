<script lang="ts">
  // Extracted from Setup.svelte (#19 slice 3): the two PLAYER name fields
  // and their ember thread. `names` stays $bindable in Setup (the save
  // $effect and start flow read it there); this component owns only markup+CSS.
  let {
    names = $bindable(),
  }: {
    names: { a: string; b: string };
  } = $props();
</script>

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

<style>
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


@media (max-height: 780px) {
    .nfield:has(input:not(:placeholder-shown)) .plabel { display: none; }
    /* B8: with the label (and its plate) gone, the thread svg struck across the field tops.
       Fade it out once typing starts on small screens instead of crossing the inputs. */
    .names:has(input:not(:placeholder-shown)) .ember-thread { opacity: 0; }
  }

@media (max-height: 660px) {
    .names { margin-top: 8px; }
    .plabel { display: none; }
  }

@media (max-height: 480px) and (min-width: 640px) {
    .names { grid-area: names; }
  }
</style>
