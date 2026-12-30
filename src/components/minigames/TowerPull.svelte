<script lang="ts">
  // Tower Pull — Jenga-core prototype (fidelity step 1: ugly-but-true).
  // Hot-seat on ONE device for now; the engine (src/lib/minigames/tower-pull.ts)
  // is transport-agnostic, so rooms sync = replaying the move log on both phones.
  // Design: docs/jenga-redesign-20261216.md §2-8. Roster promotion (games.json +
  // registry + journey) follows once the loop earns it — this mount is the test.
  import {
    initialTower,
    pull,
    steady,
    safewordPause,
    resumeBuild,
    legalPulls,
    pullRisk,
    mulberry32,
    type TowerState,
    type TowerBlock,
  } from '../../lib/minigames/tower-pull';

  let {
    onclose,
    oncomplete,
    names,
    solo = false,
  }: {
    onclose: () => void;
    oncomplete?: () => void;
    names?: { a: string; b: string };
    /** Solo/hot-seat launch hint from GamesHub; this prototype is hot-seat only. */
    solo?: boolean;
  } = $props();

  const nameOf = (who: 'a' | 'b') => (who === 'a' ? (names?.a ?? 'Player A') : (names?.b ?? 'Player B'));

  function freshDeck(seed = 20261216): TowerBlock[] {
    const rng = mulberry32(seed);
    return Array.from({ length: 54 }, (_, i) => ({
      id: `b${i}`,
      heat: 1 + Math.floor(rng() * 10),
      weight: 1 + Math.floor(rng() * 3),
    }));
  }

  let tower = $state<TowerState>(initialTower(freshDeck()));
  let struggling = $state<string | null>(null); // blockId mid-extraction
  let lastFall = $state<TowerBlock[]>([]);
  let timer: ReturnType<typeof setTimeout> | null = null;

  const legal = $derived(new Set(legalPulls(tower).map((l) => l.blockId)));
  const lean = $derived((tower.wobble * 6).toFixed(2));
  const shakePx = $derived((2 + tower.wobble * 8).toFixed(1));
  const progress = $derived(Math.min(100, Math.round((tower.placements / tower.summitAt) * 100)));
  const wobblePips = $derived(Math.round(tower.wobble * 5));

  function heatClass(heat: number): string {
    if (heat <= 3) return 'h-low';
    if (heat <= 7) return 'h-mid';
    return 'h-high';
  }

  function tapBlock(block: TowerBlock) {
    if (tower.phase !== 'build' || struggling) return;
    if (!legal.has(block.id)) return;
    struggling = block.id;
    const layer = tower.layers.findIndex((l) => l.some((b) => b.id === block.id));
    const risk = pullRisk(tower, block, Math.max(0, layer));
    // struggle duration scales with risk: safe pulls resolve fast, scary ones hang
    const holdMs = 450 + risk * 1600;
    timer = setTimeout(() => {
      const r = pull(tower, block.id, () => Math.random());
      struggling = null;
      if (r.ok === 'collapsed') {
        lastFall = r.state.fallen;
      } else if (r.ok === true) {
        lastFall = [];
        if (r.state.phase === 'summit') oncomplete?.();
      }
      tower = r.state;
    }, holdMs);
  }

  function askSteady() {
    if (struggling) return;
    tower = steady(tower, tower.turn);
  }

  function pauseForRepair() {
    if (timer) clearTimeout(timer);
    struggling = null;
    tower = safewordPause(tower);
  }

  function backToTower() {
    tower = resumeBuild(tower);
    lastFall = [];
  }

  function redeal() {
    if (timer) clearTimeout(timer);
    struggling = null;
    lastFall = [];
    tower = initialTower(freshDeck());
  }
</script>

<section class="tower-pull" aria-label="Tower Pull">
  <header>
    <h2>Tower Pull</h2>
    <button type="button" class="ghost" onclick={onclose}>Close</button>
  </header>

  <p class="turn-line" aria-live="polite">
    {#if tower.phase === 'summit'}
      The tower stands. You built it together.
    {:else if tower.phase === 'fallen'}
      It fell — that's information, not failure. Rebuild together?
    {:else if tower.phase === 'repair'}
      Paused. Breathe. The tower waits.
    {:else}
      {nameOf(tower.turn)} — choose a block to pull.
    {/if}
  </p>

  <div class="meters">
    <div class="meter" aria-label={`Tower steadiness ${5 - wobblePips} of 5`}>
      <span>Tower</span>
      {#each [0, 1, 2, 3, 4] as i (i)}
        <span class="pip" class:off={i >= 5 - wobblePips}></span>
      {/each}
    </div>
    <div class="meter grow" aria-label={`Placements ${tower.placements} of ${tower.summitAt}`}>
      <span>Built</span>
      <div class="bar"><div class="bar-fill" style="width:{progress}%"></div></div>
      <span>{tower.placements}/{tower.summitAt}</span>
    </div>
  </div>

  <div
    class="tower-wrap"
    class:struggling={struggling !== null}
    class:summit={tower.phase === 'summit'}
    style="--lean:{lean}deg; --shake:{shakePx}px"
  >
    <div class="tower" role="group" aria-label="Shared tower">
      {#each tower.layers as layer, li (li)}
        <div class="layer">
          {#each layer as block (block.id)}
            <button
              type="button"
              class="block {heatClass(block.heat)}"
              class:legal={legal.has(block.id) && tower.phase === 'build' && !struggling}
              class:held={struggling === block.id}
              disabled={tower.phase !== 'build' || struggling !== null}
              aria-label={`Block heat ${block.heat}${legal.has(block.id) ? ', pullable' : ''}`}
              onclick={() => tapBlock(block)}
            >
              <span class="pips" aria-hidden="true">{'●'.repeat(Math.ceil(block.heat / 3))}</span>
            </button>
          {/each}
        </div>
      {/each}
    </div>
    <div class="tower-shadow" aria-hidden="true"></div>
  </div>

  {#if tower.phase === 'fallen' && lastFall.length}
    <div class="fall-pile" aria-label="Fallen blocks">
      <span>Fall pile:</span>
      {#each lastFall as b (b.id)}
        <span class="chip {heatClass(b.heat)}">heat {b.heat}</span>
      {/each}
    </div>
  {/if}

  <div class="actions">
    {#if tower.phase === 'build'}
      <button type="button" onclick={askSteady} disabled={tower.tokens[tower.turn] <= 0 || struggling !== null}>
        Ask for a steady hand ({tower.tokens[tower.turn]} left)
      </button>
      <button type="button" class="ghost" onclick={pauseForRepair} disabled={struggling !== null}>
        Pause &amp; check in
      </button>
    {:else if tower.phase === 'repair'}
      <button type="button" onclick={backToTower}>Back to the tower</button>
    {:else if tower.phase === 'fallen'}
      <button type="button" onclick={backToTower}>Rebuild together</button>
    {:else if tower.phase === 'summit'}
      <button type="button" onclick={redeal}>Build again</button>
    {/if}
    <button type="button" class="ghost" onclick={redeal}>Redeal</button>
  </div>

  <p class="hint">
    Red blocks carry the most heat — and the most risk. Pulling from low layers hollows the tower.
    When it wobbles, ask your partner to steady it.
  </p>
</section>

<style>
  .tower-pull {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    padding: 1rem;
    max-width: 26rem;
    margin: 0 auto;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  h2 {
    font-size: 1.35em;
    margin: 0;
  }
  .turn-line {
    min-height: 1.4em;
    margin: 0;
  }
  .meters {
    display: flex;
    gap: 1rem;
    align-items: center;
    font-size: 0.85em;
  }
  .meter {
    display: flex;
    gap: 0.3rem;
    align-items: center;
  }
  .meter.grow {
    flex: 1;
  }
  .bar {
    flex: 1;
    height: 0.45em;
    border-radius: 999px;
    background: rgb(255 255 255 / 0.14);
    overflow: hidden;
  }
  .bar-fill {
    height: 100%;
    background: #e8873a;
    transition: width 300ms ease-out;
  }
  .pip {
    width: 0.55em;
    height: 0.55em;
    border-radius: 50%;
    background: #e8873a;
    display: inline-block;
  }
  .pip.off {
    background: rgb(255 255 255 / 0.18);
  }

  .tower-wrap {
    transform: rotate(calc(var(--lean, 0deg) * var(--lean-scale, 1)));
    transform-origin: 50% 100%;
    transition: transform 300ms ease-out;
    padding: 0.5rem 0;
  }
  .tower-wrap.struggling .tower {
    animation: struggle 90ms linear infinite alternate;
  }
  /* 2026-12-30 (pi-main, gates): restore the tokenized summit pulse the docs and the
     motion-thresholds test both pin (.tower-wrap.summit .tower, --motion-summit ease-out);
     the redesign had dropped it. Token duration => reduced-motion guard zeroes it. */
  .tower-wrap.summit .tower {
    animation: summit-pulse var(--motion-summit) ease-out;
  }
  @keyframes summit-pulse {
    0% {
      transform: scale(1);
    }
    35% {
      transform: scale(1.04);
    }
    100% {
      transform: scale(1);
    }
  }
  @keyframes struggle {
    from {
      transform: translateX(calc(var(--shake, 3px) * -1));
    }
    to {
      transform: translateX(var(--shake, 3px));
    }
  }
  .tower {
    display: flex;
    flex-direction: column-reverse;
    gap: 0.3rem;
    align-items: center;
  }
  .layer {
    display: flex;
    gap: 0.3rem;
  }
  .block {
    width: 3.4em;
    height: 1.5em;
    border-radius: 0.35em;
    border: 1px solid rgb(255 255 255 / 0.25);
    background: #3a2c22;
    color: inherit;
    cursor: pointer;
    font-size: 1em;
    display: grid;
    place-items: center;
    transition: transform 200ms ease-out, box-shadow 200ms ease-out;
  }
  .block.h-low {
    background: #7a5a2e;
  }
  .block.h-mid {
    background: #9a4d22;
  }
  .block.h-high {
    background: #7c2d1e;
    box-shadow: inset 0 0 0 2px rgb(232 135 58 / 0.65);
  }
  .block.legal:hover,
  .block.legal:focus-visible {
    transform: translateY(2px);
    box-shadow: 0 0 0 2px rgb(255 255 255 / 0.5);
  }
  .block.held {
    transform: translateY(6px) scale(1.04);
    box-shadow: 0 0 0 2px #e8873a;
  }
  .block:disabled {
    cursor: default;
    opacity: 0.92;
  }
  .block .pips {
    font-size: 0.55em;
    letter-spacing: 0.1em;
    pointer-events: none;
  }
  .tower-shadow {
    height: 0.5em;
    margin: 0.4rem auto 0;
    width: 70%;
    border-radius: 50%;
    background: rgb(0 0 0 / 0.45);
    filter: blur(2px);
  }

  .fall-pile {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    align-items: center;
    font-size: 0.85em;
  }
  .chip {
    padding: 0.1em 0.5em;
    border-radius: 999px;
    background: #7c2d1e;
  }
  .chip.h-low {
    background: #7a5a2e;
  }
  .chip.h-mid {
    background: #9a4d22;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .actions button,
  .ghost {
    padding: 0.55em 1em;
    border-radius: 999px;
    border: 1px solid rgb(255 255 255 / 0.3);
    background: rgb(255 255 255 / 0.08);
    color: inherit;
    cursor: pointer;
    font-size: 1em;
  }
  .actions button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .ghost {
    background: transparent;
  }
  .hint {
    font-size: 0.85em;
    opacity: 0.8;
    margin: 0;
  }

  @media (prefers-reduced-motion: reduce) {
    .tower-wrap {
      --lean-scale: 0.25;
      transition: none;
    }
    .tower-wrap.struggling .tower {
      animation: none;
      opacity: 0.75;
    }
    .tower-wrap.summit .tower {
      animation: none;
    }
    .block {
      transition: none;
    }
    .bar-fill {
      transition: none;
    }
  }
</style>
