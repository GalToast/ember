<script lang="ts">
  /**
   * Seed entry — the private half of two-sided authorship.
   *
   * One holder at a time. Neither partner ever sees the other's words on this
   * screen, and the handoff is explicit so there is no half-second where the
   * phone shows the wrong person's secret.
   *
   * The BOUNDARY is not a card and is never dealt. It is stored so the night can
   * honour it (and so the finale can say "one line stayed off the table").
   */
  import Icon from './Icon.svelte';
  import { BOUNDARY_TAGS, type Seed } from '../lib/seeds';

  let {
    names = { a: '', b: '' },
    existing = [] as Seed[],
    onDone,
    onClose,
  }: {
    names?: { a: string; b: string };
    existing?: Seed[];
    onDone: (seeds: Seed[]) => void;
    onClose: () => void;
  } = $props();

  type Step = 'a' | 'handoff' | 'b';
  let step = $state<Step>('a'); // always starts at a; existing seeds load below (tautology removed)
  let wish = $state('');
  let boundary = $state('');
  let boundaryTags = $state<string[]>([]);
  /** who just sealed — `holder` flips to 'b' on the handoff screen, so the copy
   *  must remember the author or it credits the wrong partner. */
  let sealedBy = $state<'a' | 'b'>('a');
  // fix200 #7: only wishes sealed in THIS flow carry into tonight. Seeding
  // from `existing` meant a stale partner wish survived "Just one tonight" /
  // B's "Not tonight" and was dealt unreconfirmed. `existing` stays a prop
  // (the caller owns persistence; cancelling at A's step via onClose leaves
  // it untouched), but it is never silently re-planted here.
  void existing;
  const seeds = $state<Seed[]>([]);

  const holder = $derived(step === 'a' ? 'a' : 'b');
  const holderName = $derived(holder === 'a' ? (names.a || 'you') : (names.b || 'you'));
  const otherName = $derived(holder === 'a' ? (names.b || 'them') : (names.a || 'them'));
  const canSeal = $derived(wish.trim().length >= 4);
  const sealReason = $derived(wish.trim().length > 0 && !canSeal ? 'Wish must be at least 4 characters' : '');

  function seal() {
    if (!canSeal) return;
    sealedBy = holder;
    const prior = seeds.findIndex((s) => s.who === holder);
    const entry: Seed = { who: holder, wish: wish.trim(), boundary: boundary.trim(), ...(boundaryTags.length ? { boundaryTags: [...boundaryTags] } : {}) };
    if (prior >= 0) seeds[prior] = entry; else seeds.push(entry);
    wish = '';
    boundary = '';
    boundaryTags = [];
    if (holder === 'a') step = 'handoff';
    else onDone([...seeds]);
  }

  function skipRest() {
    // one seed is still a night-maker; never block a couple on the second phone pass
    onDone([...seeds]);
  }

  // Focus follows the step: mount, the partner handoff, and step-b all swap the panel content,
  // which drops focus to <body> — a keyboard/SR user (and the partner receiving the phone) starts
  // lost. Land focus on the step heading instead. preventScroll: the panel is already in view.
  let headingEl: HTMLElement | undefined = $state();
  $effect(() => {
    void step;
    headingEl?.focus({ preventScroll: true });
  });
</script>

<div class="wrap enter">
  <div class="glass panel" data-testid="seed-setup">
    {#if step === 'handoff'}
      <div class="crown"><Icon name="pass" size={26} /></div>
      <h1 class="display" tabindex="-1" bind:this={headingEl} data-testid="seed-heading">Pass the phone.</h1>
      <p class="dim">
        {sealedBy === 'a' ? (names.a || 'They') : (names.b || 'They')} sealed one thing.
        {(sealedBy === 'a' ? names.b : names.a) || 'They'} get the phone next — whatever was just
        written is nobody's business but theirs.
      </p>
      <button class="btn btn-primary" onclick={() => (step = 'b')} data-testid="seed-handoff">I'm {names.b || 'next'} — my turn</button>
      <button class="btn btn-ghost" onclick={skipRest} data-testid="seed-handoff-skip">Just one tonight</button>
    {:else}
      <div class="crown"><Icon name="heart" size={26} /></div>
      <p class="who dim">{holderName}'s turn — {otherName} can't see this screen.</p>
      <h1 class="display" tabindex="-1" bind:this={headingEl} data-testid="seed-heading">Plant one thing.</h1>
      <p class="dim small" id="seed-wish-hint">
        One thing you want more of. It arrives tonight as a card {otherName} reads out loud —
        without your name on it. They find out it was you at the end.
      </p>

      <label class="field">
        <span>What you want more of</span>
        <textarea
          aria-describedby="seed-wish-hint"
          bind:value={wish}
          maxlength="180"
          rows="3"
          placeholder="Slow mornings. Your hand on my back in the kitchen."
          data-testid="seed-wish"
        ></textarea>
      </label>

      <!-- fix300 #55: chips and the text input used to share one label element, so
           label activation focused the input on every chip tap — the keyboard
           popped up each time. The chips are their own group now; only the
           input keeps a label. -->
      <div class="field" role="group" aria-labelledby="seed-boundary-label">
        <span id="seed-boundary-label">Off the table tonight <em class="dim">(tap any that apply — these are enforced, cards carrying them are never dealt)</em></span>
        <span class="tag-row">
          {#each BOUNDARY_TAGS as tag (tag)}
            <button type="button" class="tag-chip" class:on={boundaryTags.includes(tag)} aria-pressed={boundaryTags.includes(tag)} data-testid={`seed-tag-${tag}`}
              onclick={() => (boundaryTags = boundaryTags.includes(tag) ? boundaryTags.filter((t) => t !== tag) : [...boundaryTags, tag])}>{tag}</button>
          {/each}
        </span>
        <label class="field">
          <span class="dim small">Anything else, in your words — a note for the end of the night. Words alone can't filter cards, so tap a tag above for anything that must stay off the table.</span>
          <input
            bind:value={boundary}
            maxlength="180"
            placeholder="Not tonight: anything about work."
            data-testid="seed-boundary"
          />
        </label>
      </div>

      <!-- Grade 2026-12-31: Seal sat cut at the fold under the chips. The
           actions ride a sticky footer (see .seed-actions) so Seal/Not
           tonight stay reachable while the fields scroll beneath. -->
      <div class="seed-actions">
        <button class="btn btn-primary" onclick={seal} disabled={!canSeal} data-testid="seed-seal">
          Seal it <Icon name="pass" size={15} />
        </button>
        {#if sealReason}<p class="seed-reason" role="status" data-testid="seed-seal-reason">{sealReason}</p>{/if}
        <!-- On B's step, declining must not discard A's already-sealed wish:
             only the handoff skip persisted it, so "Not tonight" here silently
             dropped it. B declining = one seed tonight, same as the skip. -->
        <button class="btn btn-ghost back" onclick={step === 'b' ? skipRest : onClose} data-testid="seed-back">Not tonight</button>
      </div>
    {/if}
  </div>
</div>

<style>
  .wrap { flex: 1; display: grid; place-items: center; padding: clamp(20px, 4vmin, 48px); z-index: 1; overflow-y: auto; }
  /* r33 matte: the panel was translucent glass over felt — the grain ran through every
     line and the sticky footer read as a black band on a brown sheet. Opaque matte
     cardstock (same stock as Splash / AgeGate / Closer / Browse), warm dark footer. */
  .panel {
    --seed-pad: clamp(24px, 4.4vmin, 48px);
    width: min(94vw, 620px); border-radius: var(--r-lg);
    border: 1px solid color-mix(in srgb, var(--gold) 24%, var(--edge));
    background: color-mix(in srgb, var(--gold) 6%, var(--bg-2));
    padding: var(--seed-pad);
    display: flex; flex-direction: column; align-items: center;
    gap: clamp(12px, 2.2vmin, 20px); text-align: center;
    box-shadow: var(--shadow-card), inset 0 1px 0 color-mix(in srgb, var(--gold) 22%, transparent), inset 0 -1px 0 color-mix(in srgb, var(--bg) 85%, transparent);
  }
  .crown { color: var(--ember-soft); }
  h1 { font-size: clamp(26px, 5vmin, 46px); }
  /* r30 matte voice: sans uppercase meta and sans labels → display serif (italic meta, serif chips). */
  .who { font-family: var(--font-display); font-style: italic; font-size: 14px; color: var(--ink-dim); }
  .small { font-size: clamp(14px, 1.9vmin, 17px); line-height: 1.5; max-width: 46ch; }
  .field { width: 100%; display: flex; flex-direction: column; gap: 6px; text-align: left; }
  .field span { font-family: var(--font-display); font-style: italic; font-size: 14px; color: var(--ink-dim); }
  .field em { font-style: normal; opacity: 0.75; }
  /* r33: debossed press boxes (same language as the setup name fields) so the fields
     read as writing onto the card, not into a glass input. */
  textarea, input {
    width: 100%; padding: 12px 14px; border-radius: var(--r-sm);
    background:
      url('../textures/paper-fiber.webp'),
      color-mix(in srgb, var(--bg) 88%, #000 12%);
    background-size: 120px 120px, auto; background-blend-mode: multiply, normal;
    border: 1px solid color-mix(in srgb, var(--gold) 26%, #1b0f0a);
    color: var(--ink); font: inherit; font-size: clamp(16px, 2.4vmin, 19px); line-height: 1.45;
    box-shadow: inset 0 2px 3px rgba(0, 0, 0, 0.55), inset 0 -1px 0 rgba(255, 226, 178, 0.16);
    resize: vertical;
  }
  textarea::placeholder, input::placeholder { color: var(--ink-dim); opacity: 0.72; }
  textarea:focus-visible, input:focus-visible { outline: 2px solid var(--ember-soft); outline-offset: 2px; }
  .btn { min-height: 52px; padding: 13px 30px; width: min(100%,340px); } .back { width:auto; }
  .back { opacity: 0.7; }
  .tag-row { display: flex; flex-wrap: wrap; gap: 6px; }
  .tag-chip { min-height: 44px; padding: 9px 14px; border-radius: 12px; border: 1px solid color-mix(in srgb, var(--gold) 22%, var(--edge)); background: color-mix(in srgb, var(--shell-stock) 80%, var(--gold) 4%); color: var(--ink-dim); font: inherit; font-family: var(--font-display); font-size: 13.5px; cursor: pointer; }
  .tag-chip.on { color: var(--ink); border-color: var(--ember-soft); background: color-mix(in srgb, var(--ember) 18%, var(--bg-2)); }
  .seed-reason { margin: 4px 0 0; font-size: 12px; color: var(--ink-dim); }
  /* Sticky action footer: full-bleed across the panel padding, opaque stock
     so chips/fields scrolling beneath never ghost through, hairline on top.
     In-flow at the panel's end, so scrolled-to-bottom nothing is hidden
     behind it; sticky only pulls it up to the fold. */
  .seed-actions {
    position: sticky; bottom: calc(-1 * var(--seed-pad)); z-index: 2;
    align-self: stretch;
    margin-inline: calc(-1 * var(--seed-pad));
    margin-bottom: calc(-1 * var(--seed-pad));
    padding: 14px var(--seed-pad) calc(var(--seed-pad) * 0.7);
    display: flex; flex-direction: column; align-items: center; gap: 8px;
    background: color-mix(in srgb, var(--gold) 6%, var(--bg-2));
    border-top: 1px solid color-mix(in srgb, var(--gold) 22%, var(--edge));
    border-radius: 0 0 var(--r-lg) var(--r-lg);
    box-shadow: 0 -14px 28px color-mix(in srgb, var(--bg) 38%, transparent);
  }
</style>
