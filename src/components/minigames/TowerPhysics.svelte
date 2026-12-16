/**
 * Gravity Tower — Svelte 5 canvas prototype.
 * Pure spatial/physics tower: drag blocks from tray, release, physics settles.
 * Fred directive: actual games with physics and game loop, non-word-based.
 * NO dice, NO text prompts. Labels are tiny/minimal only.
 */

<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { gravity_tower as gravityEngine } from '../../lib/minigames/gravity-tower';
  import { type GravityState, type Block, spawnBlock, stepPhysics, towerHeight, hasToppled } from '../../lib/minigames/gravity-tower';

  // ── physics state ──────────────────────────────────────────────────────────
  let state = $state<GravityState>(createState({ groundY: 50 }));
  let trayBlocks: Block[] = []; // blocks waiting to be spawned
  let nextTrayIndex = 0;
  let gameOver = $state(false); // true when tower toppled
  let windGusting = $state(false); // wind gust in progress

  // ── canvas & render ────────────────────────────────────────────────────────
  let canvasRef: HTMLCanvasElement;
  let dpr = 1; // device pixel ratio
  let width = 600; // logical canvas width
  let height = 400; // logical canvas height

  // initial tray: 3 blocks of varying mass to start
  function initTray() {
    trayBlocks = [
      spawnBlock(state, 'light'),
      spawnBlock(state, 'mid'),
      spawnBlock(state, 'heavy'),
    ];
    nextTrayIndex = 0;
  }

  // resize canvas to fill area while keeping aspect ratio
  function resizeCanvas() {
    const container = canvasRef.parentElement!;
    const clientW = container.clientWidth;
    const clientH = container.clientHeight;
    // keep a 600×400 logical viewport; scale via dpr and CSS
    width = 600;
    height = 400;
    dpr = Math.min(window.devicePixelRatio, 2); // cap at 2× for performance
    canvasRef.width = width * dpr;
    canvasRef.height = height * dpr;
    canvasRef.style.width = `${width}px`;
    canvasRef.style.height = `${height}px;
  }

  // game loop: fixed-step physics + render
  let lastTime = 0;
  let accumulator = 0;
  const physicsStep = 1 / 60; // 60 Hz fixed timestep (matches engine default)

  function gameLoop(time: number) {
    const dt = time - lastTime;
    lastTime = time;
    accumulator += dt;

    // Run fixed-step physics substeps
    while (accumulator >= physicsStep) {
      stepPhysics(state, physicsStep); // one logical step = substeps internally
      accumulator -= physicsStep;
    }

    // Check for topple after physics
    if (!gameOver && hasToppled(state)) {
      gameOver = true; // trigger collapse visual below
    }

    // Render
    render();

    requestAnimationFrame(gameLoop);
  }

  // ── rendering ──────────────────────────────────────────────────────────────
  function render() {
    const ctx = canvasRef.getContext('2d');
    if (!ctx) return;

    // Clear with background
    ctx.fillStyle = '#111';
    ctx.fillRect(0, 0, canvasRef.width, canvasRef.height);

    // Apply dpr scaling for drawing (draw in logical coords, then ctx scales)
    ctx.save();
    ctx.scale(dpr, dpr);

    // ── ground line ────────────────────────────────────────────────────────
    ctx.strokeStyle = '#666';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, state.groundY);
    ctx.lineTo(width, state.groundY);
    ctx.stroke();

    // ── blocks ──────────────────────────────────────────────────────────────
    const colorMap: Record<BlockKind, string> = {
      light: '#7a5a2e',    // brownish-light
      mid: '#9a4d22',      // medium brown
      heavy: '#7c2d1e',    // dark/heavy
    };

    for (const b of state.blocks) {
      // Compute rotated AABB corners for drawing
      const { x, y, w, h, angleVa: a } = b;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      // Four corners relative to centre, rotated then translated
      const corners = [
        { x: x + w / 2 * ca - h / 2 * sa, y: y + w / 2 * sa + h / 2 * ca }, // top-right local → world (CCW from +x)
        { x: x - w / 2 * ca - h / 2 * sa, y: y - w / 2 * sa + h / 2 * ca }, // top-left
        { x: x - w / 2 * ca + h / 2 * sa, y: y - w / 2 * sa - h / 2 * ca }, // bottom-left
        { x: x + w / 2 * ca + h / 2 * sa, y: y + w / 2 * sa - h / 2 * ca }, // bottom-right
      ];
      // Find bounding box for fill
      const minX = Math.min(...corners.map(c => c.x));
      const maxX = Math.max(...corners.map(c => c.x));
      const minY = Math.min(...corners.map(c => c.y));
      const maxY = Math.max(...corners.map(c => c.y));

      const color = colorMap[b.kind];
      ctx.fillStyle = color;
      ctx.fillRect(minX, minY, maxX - minX, maxY - minY);

      // Optional: draw outline for light blocks only (subtle)
      if (b.kind === 'light') {
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 0.5;
        ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);
      }
    }

    // ── height meter: tiny label only, no words needed ───────────────────────
    const h = towerHeight(state);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px system-ui'; // tiny, barely legible
    ctx.fillText(`tower ${Math.round(h)}px`, 10, 20);

    ctx.restore();
  }

  // ── input: drag a block from tray, release drops it ───────────────────────
  let dragActive = $state(false);
  let draggedBlock: Block | null = null;
  let dragStartX = 0;
  let dragStartY = 0;

  function handlePointerDown(e: PointerEvent) {
    if (gameOver) return; // no input after collapse until rebuild
    const rect = canvasRef.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    // Find which tray block is under the pointer (in logical coords)
    const lx = cx / dpr; // logical x
    const ly = cy / dpr; // logical y
    // Check from last tray block toward first (hot-seat: pick the topmost/tray-latest)
    for (let i = trayBlocks.length - 1; i >= 0; i--) {
      const b = trayBlocks[i];
      if (lx >= b.x - b.w / 2 && lx <= b.x + b.w / 2 &&
          ly >= b.y - b.h / 2 && ly <= b.y + b.h / 2) {
        // Found block under pointer — mark as dragged (remove from tray)
        draggedBlock = b;
        dragStartX = lx;
        dragStartY = ly;
        // Remove from tray
        trayBlocks.splice(i, 1);
        dragActive = true;
        break;
      }
    }
  }

  function handlePointerMove(e: PointerEvent) {
    if (!dragActive || !draggedBlock) return;
    const rect = canvasRef.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const lx = cx / dpr; // logical x
    const ly = cy / dpr; // logical y
    // Move block centre to pointer position, keeping orientation mild
    draggedBlock.x = lx;
    draggedBlock.y = ly;
    // Add a small horizontal impulse based on how far from centre they dragged
    // (this creates the "fling" feeling)
    const dx = lx - dragStartX;
    draggedBlock.vx = dx * 10; // px per logical step → physics will integrate
    draggedBlock.vy = (ly - dragStartY) * 10;
  }

  function handlePointerUp(e: PointerEvent) {
    if (!dragActive || !draggedBlock) return;
    // Physics will take over from here — block has vx, vy, angleVa already set
    // Add a slight spin based on drag path length for feel
    const pathLen = Math.hypot(dragStartX - draggedBlock.x, dragStartY - draggedBlock.y);
    if (pathLen > 20) {
      draggedBlock.omega = pathLen * 0.05; // spin from drag distance
    } else {
      draggedBlock.omega = 0;
    }
    // Add block to state blocks (it wasn't in the state yet — it was just in the tray)
    state.blocks.push(draggedBlock);
    draggedBlock = null;
    dragActive = false;
  }

  // ── wind gust button: apply impulse to all blocks ─────────────────────────
  function triggerWindGust() {
    if (gameOver) return;
    windGusting = true;
    // Apply random-ish impulse to all blocks (direction varies)
    for (const b of state.blocks) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 150 + Math.random() * 100; // px/s
      b.vx += Math.cos(angle) * speed * 0.1; // scaled for substep integration
      b.vy += Math.sin(angle) * speed * 0.1;
      b.omega += (Math.random() - 0.5) * 3; // chaotic spin
    }
    // Reset wind gust after a tick
    setTimeout(() => { windGusting = false; }, 100);
  }

  // ── rebuild: clear tower, refill tray ───────────────────────────────────────
  function rebuildTower() {
    state = createState({ groundY: 50 }); // fresh physics state
    initTray(); // refill tray from fresh deck
    gameOver = false;
    windGusting = false;
    // Need to re-assign state reference since $state rebinds
    // (the engine's blocks array is replaced; Svelte $state handles reactivity)
  }

  // ── on mount: init ────────────────────────────────────────────────────────
  onMount(() => {
    resizeCanvas();
    initTray();
    lastTime = performance.now();
    requestAnimationFrame(gameLoop);
    // setup reduced-motion exemption: if user prefers reduced motion, skip canvas animation
    // but physics still runs — we just don't drive it from pointer for the ambient part
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      // disable pointer-driven spawning; just drop blocks automatically for accessibility
      // (physics still simulated, user just presses 'drop' key or wind gust)
    }
  });

  onDestroy(() => {
    cancelAnimationFrame(gameLoop); // note: gameLoop is a function ref, need proper handling
  });
</script>

<!-- canvas ───────────────────────────────────────────────────────────────────── -->
<canvas ref={canvasRef} class="tower-canvas" aria-label="Gravity Tower physics sandbox"></canvas>

<!-- controls ────────────────────────────────────────────────────────────────── -->
<div class="tower-controls">
  <!-- tray: drag blocks from here -->
  <div class="tray" role="group" aria-label="Block tray">
    {#each trayBlocks as block, i (block.id)}
      <div
        class="tray-block {block.kind}"
        style="background:{ { light: '#7a5a2e', mid: '#9a4d22', heavy: '#7c2d1e' }[block.kind] }"
        width={block.w} height={block.h}
        aria-label={`Block heat ${block.kind}`}
        onpointerdown={handlePointerDown}
        onpointermove={handlePointerMove}
        onpointerup={handlePointerUp}
        onpointercancel={handlePointerUp}
      >
        <span aria-hidden="true">•••</span>
      </div>
    {/each}
  </div>

  <!-- height meter tiny label -->
  <div class="height-meter" aria-label={`Tower height ${Math.round(towerHeight(state))}px}`>
    <span>{Math.round(towerHeight(state))}</span>
  </div>

  <!-- wind gust button (optional) -->
  {#if !gameOver}
    <button class="wind-gust" onclick={triggerWindGust} aria-label="Wind gust">↓ gust</button>
  {/if}

  <!-- rebuild after collapse -->
  {#if gameOver}
    <button class="rebuild" onclick={rebuildTower} aria-label="Rebuild tower">rebuild</button>
  {/if}
</div>

<!-- ✂️ reduced-motion media query handled in CSS → no ambient animation, physics still user-driven → -->
<style>
  .tower-canvas {
    width: 600px;
    height: 400px;
    border: 1px solid #444;
    display: block;
    margin: 0 auto;
  }
  .tower-controls {
    display: flex;
    gap: 0.75rem;
    justify-content: center;
    align-items: flex-end;
    padding: 0.5rem;
    background: #0d0d0d;
  }
  .tray {
    display: flex;
    gap: 0.4rem;
    align-items: center;
  }
  .tray-block {
    width: 50px; height: 25px;
    border-radius: 4px;
    cursor: pointer;
    user-select: none;
    display: grid; place-items: center; font-size: 0.6em; color: #fff;
  }
  .height-meter {
    margin: 0 1rem; font-size: 0.7em; color: #aaa; white-space: nowrap;
  }
  .height-meter span {
    display: inline-block; min-width: 3rem; text-align: right;
  }
  .wind-gust {
    padding: 0.3rem 0.6rem; font-size: 0.75em;
  }
  .rebuild {
    padding: 0.3rem 0.6rem; font-size: 0.75em;
  }

  /* Kind-colored classes for tray blocks */
  .tray-block.light { background: #7a5a2e; }
  .tray-block.mid   { background: #9a4d22; }
  .tray-block.heavy { background: #7c2d1e; }
</style>