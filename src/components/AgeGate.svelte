<script lang="ts">
  import { dialogFocus } from '../lib/app-focus';

  let { onconfirm }: { onconfirm: () => void } = $props();
  let declined = $state(false);
  // 11/10 keepsake: a printed dedication on the tuck-box flap when the couple has
  // already set their names; falls back to "For the two of you" on first run.
  let colophon = $state('For the two of you');
  try {
    const stored = JSON.parse(localStorage.getItem('ember.v1') ?? '{}');
    const a = String(stored?.names?.a ?? '').trim();
    const b = String(stored?.names?.b ?? '').trim();
    if (a && b) colophon = `Made for ${a} & ${b}`;
  } catch { /* corrupt storage must never block the consent gate */ }
</script>

<div class="age-gate" data-testid="age-gate" role="dialog" aria-modal="true" aria-labelledby="age-title">
  <div class="mood" aria-hidden="true"><span></span><span></span></div>
  <div class="age-card" use:dialogFocus={{ close: () => {} }}>
    <svg class="mark" viewBox="0 0 40 48" aria-hidden="true">
      <defs>
        <linearGradient id="emberGrad" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stop-color="var(--ember)" />
          <stop offset="1" stop-color="var(--ember-soft)" />
        </linearGradient>
      </defs>
      <path class="flame-outer" d="M20 2c6 9 14 14 14 24a14 14 0 0 1-28 0C6 16 14 11 20 2z" fill="none" stroke="url(#emberGrad)" stroke-width="1.6" />
      <path class="flame-inner" d="M20 18c3 4 6 6 6 11a6 6 0 0 1-12 0c0-5 3-7 6-11z" fill="url(#emberGrad)" opacity="0.9" />
    </svg>
    <p class="brand" aria-hidden="true">EMBER</p>
    <p class="dedication" aria-hidden="true">{colophon}</p>
    <p class="tagline" aria-hidden="true">Get close.</p>
    <div class="rule" aria-hidden="true"><span></span></div>
    <h1 id="age-title" class="display">Adults only.</h1>
    {#if declined}
      <p class="dim">Ember is for people 18 and over. Come back when you are 18+.</p>
      <button class="btn btn-ghost" data-testid="age-gate-reanswer" onclick={() => (declined = false)}>I am 18 or older</button>
    {:else}
      <p class="dim">Ember is an intimate game for adults. By continuing you confirm that you and anyone you play with are 18 or older.</p>
      <button class="btn age-primary" data-testid="age-gate-confirm" onclick={onconfirm}>I am 18 or older</button>
      <button class="age-decline" data-testid="age-gate-decline" onclick={() => (declined = true)}>Not 18+</button>
      <p class="peek" aria-hidden="true">8 decks · 1,820 cards · two players · no account</p>
    {/if}
  </div>
</div>

<style>
  .age-gate {
    position: fixed;
    inset: 0;
    z-index: 200;
    display: grid;
    place-items: center;
    padding: 24px;
    padding-bottom: clamp(24px, 9vmin, 110px); /* optical centre, not dead centre */
    /* Matte linen/felt tabletop: fine woven grain, no emissive glow, no anime backdrop. */
    background:
      repeating-linear-gradient(90deg, color-mix(in srgb, var(--ink) 1.4%, transparent) 0 1px, transparent 1px 4px),
      repeating-linear-gradient(0deg, color-mix(in srgb, var(--ink) 1%, transparent) 0 1px, transparent 1px 4px),
      var(--bg);
  }
  /* Two literal flat printed card backs lying on the felt — no blur, no glow, no float. */
  .mood {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }
  .mood span {
    position: absolute;
    width: 150px;
    height: 210px;
    border-radius: 6px;
    border: 1px solid color-mix(in srgb, var(--gold) 22%, transparent);
    background: repeating-linear-gradient(45deg, var(--stock-ink) 0 5px, var(--stock-deep) 5px 10px);
    box-shadow: 2px 3px 0 color-mix(in srgb, var(--bg) 80%, transparent);
  }
  .mood span:first-child { left: -58px; top: 8%; transform: rotate(-8deg); }
  .mood span:last-child  { right: -58px; top: 62%; transform: rotate(8deg); }
  .age-card {
    position: relative;
    overflow: hidden;
    width: min(92vw, 460px);
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: clamp(24px, 5vmin, 40px);
    border-radius: 10px;
    background: var(--stock-deep); /* opaque matte cardstock — no translucency, no frosted glass */
    border: 1px solid color-mix(in srgb, var(--gold) 30%, var(--edge));
    box-shadow: 0 8px 24px color-mix(in srgb, var(--bg) 80%, transparent);
    text-align: center;
  }
  /* card identity: pressed inset foil rule + fine paper fiber */
  .age-card::before {
    content: '';
    position: absolute;
    inset: 6px;
    border: 1px solid color-mix(in srgb, var(--ember) 16%, transparent);
    border-radius: 5px;
    pointer-events: none;
  }
  .age-card::after {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: repeating-linear-gradient(0deg, color-mix(in srgb, var(--ink) 1%, transparent) 0 1px, transparent 1px 3px);
  }
  .mark { width: 34px; height: 41px; margin: 0 auto -4px; }
  .brand {
    margin: 0;
    font-family: var(--font-display, Georgia, serif);
    font-weight: 700;
    font-size: 12px;
    letter-spacing: 0.32em;
    color: var(--ember);
  }
  .dedication {
    margin: 0;
    font-family: var(--font-display, Georgia, serif);
    font-size: 12px;
    letter-spacing: 0.08em;
    color: var(--ember-soft);
    opacity: 0.85;
  }
  h1 { margin: 0; font-size: clamp(26px, 6vmin, 36px); }
  p { margin: 0; line-height: 1.4; font-family: var(--font-display, Georgia, serif); }
  .tagline {
    font-style: italic;
    font-size: clamp(22px, 5.2vmin, 30px);
    color: var(--ink);
    opacity: 0.92;
  }
  /* Matte ink press-mark, not a glowing gradient pill; 52px hit target preserved. */
  .age-primary {
    min-height: 52px;
    width: 100%;
    border: 1px solid color-mix(in srgb, var(--gold) 55%, transparent);
    border-radius: 6px;
    background: var(--stock-ink);
    color: var(--ember-soft);
    font-family: var(--font-display, Georgia, serif);
    font-weight: 600;
    letter-spacing: 0.04em;
    font-size: 17px;
    box-shadow: inset 0 2px 0 color-mix(in srgb, var(--ink) 14%, transparent), inset 0 -3px 0 color-mix(in srgb, var(--bg) 70%, transparent);
  }
  .age-primary:hover { background: color-mix(in srgb, var(--ember) 22%, var(--stock-ink)); }
  .age-primary:focus-visible { outline: 2px solid var(--ember-soft); outline-offset: 3px; }
  /* editorial separator: hairline rules meeting a small ember diamond */
  .rule { display: flex; align-items: center; gap: 10px; margin: 2px 12px; }
  .rule::before,
  .rule::after {
    content: '';
    flex: 1;
    height: 1px;
    background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--ember) 35%, transparent), transparent);
  }
  .rule span {
    width: 6px;
    height: 6px;
    transform: rotate(45deg);
    background: var(--ember);
    opacity: 0.85;
  }
  .age-decline {
    min-height: 44px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--ink-dim);
    font: inherit;
    font-size: 14px;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .peek {
    font-family: var(--font-display, Georgia, serif);
    font-size: 12px;
    letter-spacing: 0.08em;
    color: var(--ink-dim);
  }
</style>
