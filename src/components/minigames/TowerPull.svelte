<script lang="ts">
  // Tower Pull — Jenga-core prototype (fidelity step 1: ugly-but-true).
  // Hot-seat on ONE device for now; the engine (src/lib/minigames/tower-pull.ts)
  // is transport-agnostic, so rooms sync = replaying the move log on both phones.
  // Design: docs/jenga-redesign-20261216.md §2-8. Roster promotion (games.json +
  // registry + journey) follows once the loop earns it — this mount is the test.
  import { onDestroy } from 'svelte';
  import sparkDeck from '../../../content/decks/spark.json';
  import { haptics } from '../../lib/haptics';
  import { bumpTowerEvent } from '../../lib/instrument/session-counters';
  import {
    loadPromptsFromStorage,
    savePromptsToStorage,
    drawablePrompts,
    type PracticePrompt,
  } from '../../lib/practice-prompts';
  import { loadShelfFromStorage, saveShelfToStorage, type Shelf } from '../../lib/shelf';
  import { applyShelfEvent, todayKey, type ShelfEvent } from '../../lib/shelf-events';
  import { chime, tick as tickSound } from '../../lib/audio.svelte';
  import {
    initialTower,
    pull,
    scrapeAbort,
    admit,
    steady,
    coolBlock,
    effectiveRisk,
    safewordPause,
    resumeBuild,
    legalPulls,
    mulberry32,
    heatSpread,
    blockValue,
    chargeFor,
    journalSteadies,
    MIN_HOLD_MS,
    DRAG_FREE_MS,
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
    /** Solo Practice Tower (Stage 1): one seat, solo copy, journal/admit drills. */
    solo?: boolean;
  } = $props();

  const nameOf = (who: 'a' | 'b') => (who === 'a' ? (names?.a ?? 'Player A') : (names?.b ?? 'Player B'));

  // Faces-on-blocks slice (hierarchy-invert §5 falsifiable prototype): blocks
  // ARE cards — spark deck faces, heat spread seeded across the sample,
  // type drives weight. Synthetic deck remains the fallback shape.
  interface SparkCard { id: string; text: string; type?: string; level?: number }
  const SPARK_CARDS = (sparkDeck as unknown as { cards: SparkCard[] }).cards;
  const FACE_OF = new Map(SPARK_CARDS.map((c) => [c.id, c.text]));
  const TYPE_WEIGHT: Record<string, number> = { dare: 3, challenge: 3, truth: 2, topic: 2, ice: 1 };

  function freshDeck(seed = Math.floor(Math.random() * 1e6)): TowerBlock[] {
    const rng = mulberry32(seed);
    const shuffled = [...SPARK_CARDS];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    // Heat is shuffled by seed, never sorted by layer: position used to mean
    // cool-at-the-bottom, so always pulling the bottom was the safe summit.
    const heats = heatSpread(seed ^ 0x9e3779b9, 54);
    return shuffled.slice(0, 54).map((c, i) => ({
      id: c.id,
      heat: heats[i],
      weight: TYPE_WEIGHT[c.type ?? ''] ?? 2,
    }));
  }

  let tower = $state<TowerState>(initialTower(freshDeck()));
  let shelf = $state<Shelf>(loadShelfFromStorage());
  // Partner-left prompt (solo Stage-3 delivery): oldest drawable wins this
  // session; name-the-tension prompts seed the journal (in-memory only).
  let prompts = $state<PracticePrompt[]>([]);
  let journal = $state('');
  $effect(() => {
    const initial = solo ? drawablePrompts(loadPromptsFromStorage()) : [];
    prompts = initial;
    // The prompt is shown in its banner; it must NOT prefill the journal —
    // a prefilled box steadied every pull with no naming done (overflow).
    journal = '';
  });
  const activePrompt = $derived(prompts[0] ?? null);

  function dismissPrompt() {
    if (!activePrompt) return;
    prompts = prompts.filter((p) => p.id !== activePrompt.id);
    savePromptsToStorage(prompts);
  }
  let steadierNext = $state(false); // solo admit toggle: next pull's tremble eases
  let admitPrompt = $state(false); // show 'That was shaky' after a resolved pull (solo toggle / duo admit event)
  let lastPuller = $state<'a' | 'b'>('a');
  const shelfDate = todayKey();
  function recordShelf(ev: ShelfEvent) {
    shelf = applyShelfEvent(shelf, shelfDate, ev);
    saveShelfToStorage(shelf);
  }
  let selectedId = $state<string | null>(null);
  // fix200 #78: roving tabindex — one tab stop into the tower, arrows move
  // between blocks, instead of 54 indistinguishable tab stops.
  let focusedBlockId = $state<string | null>(null);
  function onTowerKey(e: KeyboardEvent) {
    if (!['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
    const wrap = e.currentTarget as HTMLElement;
    const blocks = [...wrap.querySelectorAll<HTMLButtonElement>('.block:not(:disabled)')];
    const at = blocks.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0 || blocks.length === 0) return;
    e.preventDefault();
    // DOM order is layers bottom-to-top (visual column-reverse): Up/Right
    // move up the tower, Down/Left move down it.
    const step = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : -1;
    const next = e.key === 'Home' ? 0
      : e.key === 'End' ? blocks.length - 1
      : Math.max(0, Math.min(blocks.length - 1, at + step));
    blocks[next]?.focus();
  }
  // --- drag extraction (physics verb): drag the block OUT of its slot -----
  // Spring-lag follow (lerp toward pointer), axis-free; commit at >=70% of
  // block width dragged out. Jerk (direction reversals + peak speed) feeds
  // tremble — smooth steady drags are safe, yanks are not. Release short =
  // snap-back abort (priced scrape when dragged >10px; tap = select).
  let isDragging = $state(false);
  let dragId = $state<string | null>(null);
  let dragDx = $state(0);
  let dragDy = $state(0);
  let dragW = 100;
  let dragPtrX = 0;
  let dragPtrY = 0;
  let dragOriginX = 0;
  let dragOriginY = 0;
  let dragLastX = 0;
  let dragLastT = 0;
  let dragLastDir = 0;
  let dragReversals = 0;
  let dragPeakSpeed = 0;
  let dragScale = 1;
  let justDragged = false;
  let dragRaf: number | null = null;
  let holding = $state(false); // press-and-hold extraction in progress
  let tremble = $state(0); // live deviation 0..1 while holding
  let damped = $state(false); // partner steadied this hold
  let lastFall = $state<TowerBlock[]>([]);
  let holdInt: ReturnType<typeof setInterval> | null = null;
  let holdStart = 0;
  let peakTremble = 0;
  // points banked by the last resolved pull (null = none yet)
  let lastGain = $state<number | null>(null);
  // live charge readout while holding (chargeFor of the current hold)
  let holdCharge = $state(1);
  // drag timing: elapsed since drag start + overrun penalty past DRAG_FREE_MS
  let dragStartT = 0;
  let dragOverrunPenalty = 0;

  const legal = $derived(new Set(legalPulls(tower).map((l) => l.blockId)));
  const lean = $derived((tower.wobble * 6).toFixed(2));
  const shakePx = $derived(
    holding
      ? (2 + tremble * 10).toFixed(1)
      : isDragging
        ? (2 + Math.min(10, Math.abs(dragDx) * 0.08)).toFixed(1)
        : (2 + tower.wobble * 8).toFixed(1),
  );
  const selected = $derived(tower.layers.flat().find((b) => b.id === selectedId) ?? null);
  const selectedLayer = $derived(selected ? tower.layers.findIndex((l) => l.some((b) => b.id === selected.id)) : -1);
  const selectedRisk = $derived(
    selected && selectedLayer >= 0 ? Math.round(effectiveRisk(tower, selected, selectedLayer, 0.5) * 100) : 0,
  );
  const zonePct = $derived(selected ? Math.min(92, Math.max(8, 100 - selected.heat * 5)) : 50);
  const selectedFace = $derived(selected ? (FACE_OF.get(selected.id) ?? null) : null);
  const progress = $derived(Math.min(100, Math.round((tower.placements / tower.summitAt) * 100)));
  const wobblePips = $derived(Math.round(tower.wobble * 5));

  function heatClass(heat: number): string {
    if (heat <= 3) return 'h-low';
    if (heat <= 7) return 'h-mid';
    return 'h-high';
  }

  function selectBlock(block: TowerBlock) {
    if (tower.phase !== 'build' || holding) return;
    if (!legal.has(block.id)) return;
    // No toggle-off: pointerdown (drag start) already selected this block;
    // the click after a tap would otherwise deselect it instantly.
    selectedId = block.id;
  }

  function startHold() {
    if (!selected || holding || tower.phase !== 'build') return;
    holding = true;
    damped = false;
    tremble = 0;
    peakTremble = 0;
    holdStart = performance.now();
    holdCharge = chargeFor(0);
    const heat = selected.heat;
    const journalScale = solo && journalSteadies(journal) ? 0.7 : 1;
    const steadyScale = solo && steadierNext ? 0.85 : 1;
    if (solo) steadierNext = false;
    holdInt = setInterval(() => {
      const rate = (0.1 + heat * 0.055) * (1 + tower.wobble) * (damped ? 0.5 : 1) * journalScale * steadyScale;
      tremble = Math.min(1, Math.max(0, tremble + rate * 0.05 + (Math.random() - 0.42) * 0.05));
      peakTremble = Math.max(peakTremble, tremble);
      holdCharge = chargeFor(Math.max(0, performance.now() - holdStart));
    }, 50);
  }

  function stopTimer() {
    if (holdInt) {
      clearInterval(holdInt);
      holdInt = null;
    }
  }

  function endHold() {
    if (!holding) return;
    holding = false;
    stopTimer();
    const heldMs = performance.now() - holdStart;
    const peak = peakTremble;
    const id = selectedId;
    tremble = 0;
    damped = false;
    if (heldMs < MIN_HOLD_MS || !id) {
      if (id) tower = scrapeAbort(tower); // priced abort (GD verdict #2)
      return;
    }
    // the hold is a wager: the surface prices the release via chargeFor(heldMs)
    commitPull(id, peak, chargeFor(heldMs));
  }

  function commitPull(id: string, peak: number, charge: number = 1) {
    const puller = tower.turn;
    // The roll is injectable so a journey can pin it (window.__towerRoll) instead of
    // racing an unseeded Math.random - the tower's controls depend on the outcome.
    const r = pull(tower, id, () => { const g = globalThis as unknown as { __towerRoll?: () => number }; return typeof g.__towerRoll === 'function' ? g.__towerRoll() : Math.random(); }, peak, charge);
    selectedId = null;
    bumpTowerEvent('pull');
    // points banked by this pull (null on collapse/abort)
    lastGain = r.ok === true ? r.state.placements - tower.placements : null;
    if (r.ok === 'collapsed') {
      bumpTowerEvent('collapse');
      recordShelf({ t: 'collapse', fallen: r.state.fallen });
      lastFall = r.state.fallen;
      // collapse beat (§8): soft tick cascade + one gentle pulse — funny, never an alarm
      tickSound();
      setTimeout(() => tickSound(), 70);
      setTimeout(() => tickSound(), 150);
      haptics.next();
    } else if (r.ok === true) {
      lastFall = [];
      haptics.deal();
      recordShelf({ t: 'placement', height: r.state.layers.length });
      if (r.state.phase === 'summit') {
        recordShelf({ t: 'summit' });
        chime();
        haptics.landed();
        oncomplete?.();
      } else if (r.state.phase === 'exhausted') {
        oncomplete?.();
      }
    }
    tower = r.state;
    lastPuller = puller;
    if (!solo) admitPrompt = true;
    if (solo) {
      tower = { ...tower, turn: 'a' }; // single seat: engine turn-flip is a duo concept
      admitPrompt = true;
      journal = '';
    }
  }

  function cancelHold() {
    if (!holding) return;
    holding = false;
    stopTimer();
    tremble = 0;
    damped = false;
  }


  function startDrag(e: PointerEvent, block: TowerBlock) {
    if (tower.phase !== 'build' || holding || isDragging) return;
    if (!legal.has(block.id)) return;
    const el = e.currentTarget as HTMLElement;
    const rect = el.getBoundingClientRect();
    dragId = block.id;
    selectedId = block.id;
    dragW = rect.width || 100;
    dragPtrX = dragLastX = e.clientX;
    dragPtrY = e.clientY;
    dragOriginX = e.clientX;
    dragOriginY = e.clientY;
    dragLastT = performance.now();
    dragStartT = performance.now();
    dragOverrunPenalty = 0;
    dragLastDir = 0;
    dragReversals = 0;
    dragPeakSpeed = 0;
    dragDx = 0;
    dragDy = 0;
    const jScale = solo && journalSteadies(journal) ? 0.7 : 1;
    const sScale = solo && steadierNext ? 0.85 : 1;
    if (solo) steadierNext = false;
    dragScale = jScale * sScale;
    isDragging = true;
    damped = false;
    try { el.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    const loop = () => {
      if (!isDragging) return;
      dragDx += (dragPtrX - dragOriginX - dragDx) * 0.35;
      dragDy += (dragPtrY - dragOriginY - 8 - dragDy) * 0.35; // 8px above finger (occlusion, GD feel)
      // drag time cost: elapsed past DRAG_FREE_MS adds to the peak tremble
      const elapsedDrag = performance.now() - dragStartT;
      dragOverrunPenalty = Math.min(1, Math.max(0, elapsedDrag - DRAG_FREE_MS) / DRAG_FREE_MS);
      dragRaf = requestAnimationFrame(loop);
    };
    dragRaf = requestAnimationFrame(loop);
  }

  function onDragMove(e: PointerEvent) {
    if (!isDragging) return;
    const now = performance.now();
    const dt = Math.max(1, now - dragLastT);
    const vx = (e.clientX - dragLastX) / dt;
    if (Math.abs(vx) > 0.05) {
      const dir = vx > 0 ? 1 : -1;
      if (dragLastDir !== 0 && dir !== dragLastDir) dragReversals++;
      dragLastDir = dir;
      dragPeakSpeed = Math.max(dragPeakSpeed, Math.abs(vx));
    }
    dragLastX = e.clientX;
    dragLastT = now;
    dragPtrX = e.clientX;
    dragPtrY = e.clientY;
  }

  function stopDragRaf() {
    if (dragRaf !== null) {
      cancelAnimationFrame(dragRaf);
      dragRaf = null;
    }
  }

  function endDrag() {
    if (!isDragging) return;
    isDragging = false;
    stopDragRaf();
    const id = dragId;
    const progress = Math.abs(dragDx) / dragW;
    const moved = Math.abs(dragDx) > 10 || Math.abs(dragDy) > 10;
    dragDx = 0;
    dragDy = 0;
    dragId = null;
    if (!id) return;
    if (progress >= 0.7) {
      justDragged = true;
      const dragPeak = Math.min(1, dragReversals * 0.15 + dragPeakSpeed * 0.4) * dragScale * (damped ? 0.5 : 1);
      const elapsedDrag = Math.max(0, performance.now() - dragStartT);
      const overrunPenalty = Math.min(1, Math.max(0, elapsedDrag - DRAG_FREE_MS) / DRAG_FREE_MS);
      const peak = Math.min(1, dragPeak + overrunPenalty);
      commitPull(id, peak);
    } else if (moved) {
      justDragged = true;
      tower = scrapeAbort(tower); // priced abort (drag fell short)
    }
  }

  function cancelDrag() {
    if (!isDragging) return;
    isDragging = false;
    stopDragRaf();
    dragDx = 0;
    dragDy = 0;
    dragId = null;
  }

  onDestroy(stopTimer);

  function coolSelected() {
    if (holding || !selectedId) return;
    const before = tower.tokens[tower.turn];
    tower = coolBlock(tower, selectedId, tower.turn);
    if (tower.tokens[tower.turn] < before) recordShelf({ t: 'cool', by: tower.turn });
  }

  function askSteady() {
    const spender = solo ? 'a' : holding || isDragging ? (tower.turn === 'a' ? 'b' : 'a') : tower.turn;
    if (tower.tokens[spender] <= 0) return;
    tower = steady(tower, spender);
    if (holding || isDragging) damped = true;
    recordShelf({ t: 'steady', by: spender });
  }

  function pauseForRepair() {
    cancelDrag();
    cancelHold();
    tower = safewordPause(tower);
  }

  function backToTower() {
    const wasFallen = tower.phase === 'fallen';
    tower = resumeBuild(tower);
    lastFall = [];
    if (wasFallen) {
      haptics.deal(); // rebuild click (§8)
      bumpTowerEvent('rebuild'); // rebuild-after-collapse metric credit
      recordShelf({ t: 'rebuild' });
    }
  }

  function redeal() {
    cancelDrag();
    cancelHold();
    selectedId = null;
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
      {solo ? 'It stands. You built it.' : 'The tower stands. You built it together.'}
    {:else if tower.phase === 'exhausted'}
      Out of pulls — {tower.placements} of {tower.summitAt} points. {solo ? 'Pull again?' : 'Again together?'}
    {:else if tower.phase === 'fallen'}
      It fell — {lastFall.length} blocks down. That's information, not failure. {solo ? 'Rebuild.' : 'Rebuild together?'}
    {:else if tower.phase === 'repair'}
      Paused. Breathe. The tower waits.
    {:else if holding}
      Steady… let go when you're committed.
    {:else}
      {solo ? 'Choose a block, then hold to pull.' : `${nameOf(tower.turn)} — choose a block, then hold to pull.`}
    {/if}
  </p>

  {#if tower.phase === 'build' && selectedFace}
    <div class="face-panel" aria-live="polite">
      <p class="face-text">{selectedFace}</p>
      <p class="face-meta">heat {selected?.heat} · read it aloud, then hold to pull</p>
    </div>
  {/if}

  <div class="meters">
    <div class="meter" role="meter" aria-label="Tower steadiness" aria-valuemin="0" aria-valuemax="5" aria-valuenow={5 - wobblePips} aria-valuetext={`${5 - wobblePips} of 5`}>
      <span>Tower</span>
      {#each [0, 1, 2, 3, 4] as i (i)}
        <span class="pip" class:off={i >= 5 - wobblePips}></span>
      {/each}
    </div>
    <div class="meter grow" role="meter" aria-label="Points" aria-valuemin="0" aria-valuemax={tower.summitAt} aria-valuenow={tower.placements} aria-valuetext={`${tower.placements} of ${tower.summitAt}`}>
      <span>Points</span>
      <div class="bar"><div class="bar-fill" style="transform: scaleX({progress / 100})"></div></div>
      <span>{tower.placements}/{tower.summitAt}</span>
    </div>
  </div>

  <!-- reserved-height rows: inserting/removing these mid-hold would move the pull button under the
       pointer and fire pointerleave -> endHold (measured 2026-12-23: the hold never engaged). -->
  <div class="charge-readout" class:active={holding} data-testid="tower-charge">
    {#if holding}×{holdCharge.toFixed(1)} — release to bank it{/if}
  </div>
  <p class="gain-line" data-testid="tower-gain">{lastGain !== null ? `+${lastGain} points banked` : ''}</p>

  <div
    class="tower-wrap"
    class:struggling={holding || isDragging}
    class:summit={tower.phase === 'summit'}
    style="--lean:{lean}deg; --shake:{shakePx}px"
  >
    <div class="tower" role="group" aria-label="Shared tower" onkeydown={onTowerKey}>
      {#each tower.layers as layer, li (li)}
        <div class="layer">
          {#each layer as block, bi (block.id)}
            <button
              type="button"
              class="block {heatClass(block.heat)}"
              class:legal={legal.has(block.id) && tower.phase === 'build' && !holding}
              class:selected={selectedId === block.id}
              class:held={holding && selectedId === block.id}
              class:dragging={isDragging && dragId === block.id}
              style={isDragging && dragId === block.id ? `--dx:${dragDx.toFixed(1)}px;--dy:${dragDy.toFixed(1)}px` : undefined}
              disabled={tower.phase !== 'build' || holding}
              tabindex={(focusedBlockId ?? selectedId ?? legal.values().next().value) === block.id ? 0 : -1}
              onfocus={() => (focusedBlockId = block.id)}
              aria-pressed={selectedId === block.id}
              aria-label={`Layer ${li + 1} of ${tower.layers.length} from the bottom, block ${bi + 1} of ${layer.length}, heat ${block.heat}, worth ${blockValue(block, li, tower.layers.length)}${legal.has(block.id) ? ', pullable' : ', not pullable'}${selectedId === block.id ? ', selected' : ''}`}
              onpointerdown={(e) => startDrag(e, block)}
              onpointermove={onDragMove}
              onpointerup={endDrag}
              onpointercancel={cancelDrag}
              onclick={() => {
                if (justDragged) { justDragged = false; return; }
                selectBlock(block);
              }}
            >
              <span class="pips" aria-hidden="true">{'●'.repeat(Math.ceil(block.heat / 3))}</span>
              {#if legal.has(block.id) && tower.phase === 'build'}
                <span class="worth">worth {blockValue(block, li, tower.layers.length)}</span>
              {/if}
            </button>
          {/each}
        </div>
      {/each}
    </div>
    <div class="tower-shadow" aria-hidden="true"></div>
  </div>

  {#if tower.phase === 'fallen' && lastFall.length}
    <div class="fall-pile" role="img" aria-label="Fallen blocks">
      <span>Fall pile:</span>
      {#each lastFall as b, i (b.id)}
        <span
          class="chip {heatClass(b.heat)}"
          style="animation-delay:{i * 60}ms"
          title={FACE_OF.get(b.id) ?? ''}
        >
          {(FACE_OF.get(b.id) ?? `heat ${b.heat}`).split(' ').slice(0, 4).join(' ')}{FACE_OF.get(b.id) ? '…' : ''}
        </span>
      {/each}
    </div>
  {/if}

  {#if solo && activePrompt}
    <div class="prompt-banner" data-testid="solo-prompt">
      <p class="prompt-text">
        <span class="prompt-from">From your partner · {activePrompt.skill}</span>
        {activePrompt.text}
      </p>
      <button type="button" class="ghost" onclick={dismissPrompt}>Done with this</button>
    </div>
  {/if}

  {#if solo && tower.phase === 'build' && selected}
    <div class="journal-row">
      <label for="tower-journal">Name the tension in three words or more (optional — steadies this pull)</label>
      <input
        id="tower-journal"
        data-testid="tower-journal"
        bind:value={journal}
        placeholder="what feels shaky about this one?"
      />
    </div>
  {/if}

  {#if tower.phase === 'build' && selected}
    <div
      class="tremble"
      role="meter"
      aria-label="Tremble"
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow={Math.round(tremble * 100)}
    >
      <span>Tremble</span>
      <div class="tremble-bar">
        <div class="tremble-zone" style="width:{zonePct}%"></div>
        <div class="tremble-marker" style="left:{Math.round(tremble * 100)}%"></div>
      </div>
      <span>{damped ? 'being steadied' : `risk ~${selectedRisk}%`}</span>
    </div>
  {/if}

  <div class="actions">
    {#if tower.phase === 'build'}
      <button
        type="button"
        class="pull-btn"
        disabled={!selected || tower.phase !== 'build'}
        onpointerdown={(e) => {
          // Capture the pointer: the button label changes length while holding (and the sibling
          // buttons relabel too), which can reflow the button out from under the pointer on a slow
          // runner and fire pointerleave -> endHold -> abort. Capture keeps pointerup on the button.
          try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
          startHold();
        }}
        onpointerup={endHold}
        onpointercancel={cancelHold}
        onkeydown={(e) => {
          if ((e.key === ' ' || e.key === 'Spacebar') && !e.repeat) {
            e.preventDefault();
            startHold();
          }
          if (e.key === 'Escape') cancelHold();
        }}
        onkeyup={(e) => {
          if (e.key === ' ' || e.key === 'Spacebar') endHold();
        }}
      >
        {#if holding}
          Let go to pull…
        {:else if selected}
          Hold to pull · ~{selectedRisk}% risk
        {:else}
          Choose a block first
        {/if}
      </button>
      <button type="button" onclick={coolSelected} disabled={!selected || holding || isDragging || tower.tokens[tower.turn] <= 0}>
        Cool it down ({tower.tokens[tower.turn]} left)
      </button>
      <button
        type="button"
        onclick={askSteady}
        disabled={holding || isDragging
          ? tower.tokens[tower.turn === 'a' ? 'b' : 'a'] <= 0
          : tower.tokens[tower.turn] <= 0}
      >
        {#if holding || isDragging}
          {solo ? 'Steady yourself' : 'Partner: steady this pull'}
        {:else if solo}
          Steady yourself ({tower.tokens.a} left)
        {:else}
          Ask for a steady hand ({tower.tokens[tower.turn]} left)
        {/if}
      </button>
      <button type="button" class="ghost" onclick={pauseForRepair} disabled={holding}>
        Pause &amp; check in
      </button>
    {:else if tower.phase === 'repair'}
      <button type="button" onclick={backToTower}>Back to the tower</button>
    {:else if tower.phase === 'fallen'}
      <button type="button" onclick={backToTower}>{solo ? 'Rebuild' : 'Rebuild together'}</button>
    {:else if tower.phase === 'summit'}
      <button type="button" onclick={redeal}>Build again</button>
    {/if}
    {#if admitPrompt}
      <button
        type="button"
        class="ghost"
        disabled={tower.tokens[solo ? 'a' : lastPuller] <= 0}
        onclick={() => {
          if (solo) {
            // priced like the duo admit: a steady token for the easier pull
            tower = { ...tower, tokens: { ...tower.tokens, a: tower.tokens.a - 1 } };
            steadierNext = true;
          } else tower = admit(tower, lastPuller);
          admitPrompt = false;
        }}
      >
        That was shaky (1 token · {tower.tokens[solo ? 'a' : lastPuller]} left)
      </button>
    {/if}
    <button type="button" class="ghost" onclick={redeal}>Redeal</button>
  </div>

  <p class="hint">
    Tap a block, then hold PULL. Hold longer to bank more points (the charge is ×1.0 at the 250ms minimum up to ×2.5), but your hand shakes more. The hotter the block, the faster your hand shakes — stay in the green
    zone, cool it first{solo ? ', name what feels shaky, or steady yourself while you hold' : ', or have your partner steady you while you hold'}. Pulling from low layers hollows
    the tower.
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
    background: color-mix(in srgb, var(--ink) 14%, transparent);
    overflow: hidden;
  }
  .bar-fill {
    height: 100%;
    background: #e8873a;
    width: 100%;
    transform-origin: left;
    transition: transform 300ms var(--spring);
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
  .chip {
    animation: fall-in 350ms ease-out both;
  }
  @keyframes fall-in {
    from {
      transform: translateY(-10px) rotate(7deg);
      opacity: 0;
    }
    to {
      transform: none;
      opacity: 1;
    }
  }
  .tower-wrap.summit .tower {
    animation: summit-pulse var(--motion-summit) ease-out;
  }
  @keyframes summit-pulse {
    0% {
      transform: scale(1);
    }
    35% {
      transform: scale(1.035);
    }
    100% {
      transform: scale(1);
    }
  }
  .prompt-banner {
    display: flex;
    gap: 0.6rem;
    align-items: flex-start;
    border: 1px dashed rgb(255 255 255 / 0.3);
    border-radius: 0.8em;
    padding: 0.7em 0.9em;
  }
  .prompt-text { margin: 0; flex: 1; line-height: 1.35; }
  .prompt-from { display: block; font-size: 0.78em; text-transform: uppercase; letter-spacing: 0.08em; opacity: 0.75; margin-bottom: 0.2em; }
  .face-panel {
    border: 1px solid rgb(255 255 255 / 0.22);
    border-radius: 0.8em;
    padding: 0.7em 0.9em;
    background: rgb(255 255 255 / 0.05);
  }
  .face-text {
    margin: 0;
    font-size: 1.05em;
    line-height: 1.35;
  }
  .journal-row {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 0.85em;
  }
  .journal-row input {
    padding: 8px 10px;
    border-radius: 10px;
    border: 1px solid rgb(255 255 255 / 0.2);
    background: rgb(255 255 255 / 0.06);
    color: inherit;
    font: inherit;
    min-height: 44px;
  }
  .face-meta {
    margin: 0.35em 0 0;
    font-size: 0.8em;
    opacity: 0.75;
  }
  .block.selected {
    box-shadow: 0 0 0 2px rgb(255 255 255 / 0.75);
  }
  .tremble {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    font-size: 0.85em;
  }
  .tremble-bar {
    position: relative;
    flex: 1;
    height: 0.7em;
    border-radius: 999px;
    background: rgb(255 255 255 / 0.14);
    overflow: hidden;
  }
  .tremble-zone {
    position: absolute;
    inset: 0 auto 0 0;
    background: rgb(120 200 120 / 0.45);
  }
  .tremble-marker {
    position: absolute;
    top: -2px;
    bottom: -2px;
    width: 3px;
    background: #fff;
    transform: translateX(-50%);
  }
  .pull-btn {
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
  }
  .block.dragging {
    /* JS lerp already smooths; a 200ms transition on top perpetually
       restarted and rubber-banded the drag (flicker fix). */
    transition: box-shadow 200ms ease-out;
    transform: translate(var(--dx, 0px), var(--dy, 0px)) scale(1.05);
    position: relative;
    z-index: 3;
    touch-action: none;
    box-shadow: 0 0 0 2px #e8873a;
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
  .block .worth {
    font-size: 0.55em;
    opacity: 0.85;
    margin-left: 0.3em;
  }
  .charge-readout {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 1.9em;
    padding: 0 0.6em;
    font-size: 0.85em;
    border: 1px dashed rgb(232 135 58 / 0.6);
    border-radius: 999px;
    text-align: center;
    visibility: hidden;
  }
  .charge-readout.active { visibility: visible; }
  .gain-line {
    margin: 0;
    min-height: 1.25em;
    font-size: 0.85em;
    opacity: 0.85;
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
    .block {
      transition: none;
    }
    .bar-fill {
      transition: none;
    }
    .chip {
      animation: none;
    }
    .tower-wrap.summit .tower {
      animation: none;
    }
  }
</style>
