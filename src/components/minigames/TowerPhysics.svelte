<script lang="ts">
  /**
   * Gravity Tower — pure spatial/physics prototype (no dice, no prompts).
   * Drag blocks from the tray, release, physics settles. Hot-seat turns
   * alternate spawns. Collapse is physics toppling, never a rolled failure.
   * Engine: src/lib/minigames/gravity-tower.ts (verified suite).
   */
  import { onDestroy } from 'svelte';
  import {
    createState,
    spawnBlock,
    stepPhysics,
    hasToppled,
    type Block,
    type BlockKind,
    type GravityState,
  } from '../../lib/minigames/gravity-tower';

  let { onclose }: { onclose: () => void } = $props();

  const ARENA_W = 600;
  const ARENA_H = 400;
  const GROUND_Y = 340;

  let phys: GravityState = $state(createState({ groundY: GROUND_Y }));
  let trayKinds: BlockKind[] = ['light', 'mid', 'heavy'];
  let trayIndex = $state(0);
  let turn = $state<'a' | 'b'>('a');
  let gameOver = $state(false);
  let heightPx = $state(0);
  let canvas: HTMLCanvasElement | undefined = $state();
  let rafId: number | null = null;
  let lastT = 0;
  let gustUntil = 0;

  let dragKind: BlockKind | null = null;
  let dragX = $state(0);
  let dragY = $state(0);
  let dragVx = 0;
  let lastPX = 0;
  let lastPT = 0;

  const KIND_COLORS: Record<BlockKind, string> = {
    light: '#7a5a2e',
    mid: '#9a4d22',
    heavy: '#7c2d1e',
  };

  function topmostY(): number {
    let top = GROUND_Y;
    for (const b of phys.blocks) {
      const effH = Math.abs(Math.cos(b.angleVa)) * b.h + Math.abs(Math.sin(b.angleVa)) * b.w;
      top = Math.min(top, b.y - effH / 2);
    }
    return top;
  }

  function render() {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, ARENA_W, ARENA_H);
    // ground
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(0, GROUND_Y, ARENA_W, 3);
    // blocks
    for (const b of phys.blocks) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angleVa);
      ctx.fillStyle = KIND_COLORS[b.kind];
      ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
      ctx.restore();
    }
    // drag ghost
    if (dragKind) {
      const w = dragKind === 'light' ? 60 : dragKind === 'mid' ? 50 : 40;
      const h = dragKind === 'light' ? 20 : 25;
      ctx.save();
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = KIND_COLORS[dragKind];
      ctx.fillRect(dragX - w / 2, dragY - h / 2, w, h);
      ctx.restore();
    }
    const h = Math.max(0, Math.round(GROUND_Y - topmostY()));
    if (h !== heightPx) heightPx = h;
  }

  function loop(t: number) {
    rafId = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (t - lastT) / 1000 || 1 / 60);
    lastT = t;
    if (performance.now() < gustUntil) {
      // Resting blocks ignore vx in the engine; a gust must un-rest them.
      for (const b of phys.blocks) { b.vx += 140 * dt; if (b.vx > 25) b.resting = false; }
    }
    stepPhysics(phys, Math.min(dt, 1 / 60));
    if (!gameOver && hasToppled(phys)) gameOver = true;
    render();
  }

  function resetGame() {
    phys = createState({ groundY: GROUND_Y });
    trayIndex = 0;
    turn = 'a';
    gameOver = false;
    heightPx = 0;
    render();
  }

  function toArena(clientX: number, clientY: number): { x: number; y: number } {
    if (!canvas) return { x: 0, y: 0 };
    const r = canvas.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / r.width) * ARENA_W,
      y: ((clientY - r.top) / r.height) * ARENA_H,
    };
  }

  function onTrayDown(e: PointerEvent, kind: BlockKind) {
    if (gameOver) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragKind = kind;
    dragVx = 0;
    lastPX = e.clientX;
    lastPT = performance.now();
    const p = toArena(e.clientX, e.clientY);
    dragX = p.x;
    dragY = p.y;
  }

  function onTrayMove(e: PointerEvent) {
    if (!dragKind) return;
    const now = performance.now();
    const dt = Math.max(1, now - lastPT);
    dragVx = dragVx * 0.6 + (((e.clientX - lastPX) / dt) * 1000 * 0.6 + dragVx * 0.4);
    lastPX = e.clientX;
    lastPT = now;
    const p = toArena(e.clientX, e.clientY);
    dragX = p.x;
    dragY = p.y;
  }

  function onTrayUp(e: PointerEvent) {
    if (!dragKind) return;
    const kind = dragKind;
    dragKind = null;
    const p = toArena(e.clientX, e.clientY);
    if (p.x < 0 || p.x > ARENA_W || p.y < 0 || p.y > ARENA_H) return; // released outside arena: cancel
    const block = spawnBlock(phys, kind);
    block.x = p.x;
    block.y = p.y;
    block.vx = dragVx * 0.25;
    phys.blocks.push(block);
    trayIndex = (trayIndex + 1) % trayKinds.length;
    turn = turn === 'a' ? 'b' : 'a';
    render();
  }

  function gust() {
    gustUntil = performance.now() + 650;
  }

  $effect(() => {
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = ARENA_W * dpr;
    canvas.height = ARENA_H * dpr;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lastT = performance.now();
    rafId = requestAnimationFrame(loop);
    render();
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  });

  onDestroy(() => {
    if (rafId !== null) cancelAnimationFrame(rafId);
  });
</script>

<section class="tower-physics" aria-label="Gravity Tower physics sandbox">
  <header>
    <h2>Gravity Tower</h2>
    <button type="button" class="ghost" onclick={onclose}>Close</button>
  </header>

  <p class="turn-line" aria-live="polite">
    {#if gameOver}
      It came down. That's physics — rebuild when ready.
    {:else}
      {turn === 'a' ? 'Player A' : 'Player B'} — drag a block in and let go.
    {/if}
  </p>

  <div class="canvas-wrap">
    <canvas bind:this={canvas} class="tower-canvas" aria-label="Gravity tower arena"></canvas>
    <div class="height-meter" aria-label={'Tower height ' + heightPx + 'px'}>
      <span>{heightPx}</span>
    </div>
  </div>

  <div class="tray" role="group" aria-label="Block tray">
    {#each trayKinds as kind, i (kind)}
      <div
        class="tray-block"
        class:next={i === trayIndex}
        style="background:{KIND_COLORS[kind]}"
        role="button"
        tabindex="0"
        aria-label={`${kind} block`}
        onpointerdown={(e) => onTrayDown(e, kind)}
        onpointermove={onTrayMove}
        onpointerup={onTrayUp}
        onpointercancel={() => { dragKind = null; }}
        onkeydown={(e) => {
          if (gameOver) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            const b = spawnBlock(phys, kind);
            phys.blocks.push(b);
            trayIndex = (trayIndex + 1) % trayKinds.length;
            turn = turn === 'a' ? 'b' : 'a';
          }
        }}
      >
        <span aria-hidden="true">•••</span>
      </div>
    {/each}
  </div>

  <div class="actions">
    {#if !gameOver}
      <button type="button" class="ghost" onclick={gust} disabled={!phys.blocks.length}>Wind gust ↓</button>
    {:else}
      <button type="button" onclick={resetGame}>Rebuild the tower</button>
    {/if}
    <button type="button" class="ghost" onclick={resetGame}>Start over</button>
  </div>

  <p class="hint">Light, mid, heavy. Stack high, stack square — gravity keeps the score.</p>
</section>

<style>
  .tower-physics { display: flex; flex-direction: column; gap: 0.6rem; padding: 1rem; max-width: 30rem; margin: 0 auto; }
  header { display: flex; justify-content: space-between; align-items: center; }
  h2 { font-size: 1.3em; margin: 0; }
  .turn-line { min-height: 1.3em; margin: 0; font-size: 0.95em; }
  .canvas-wrap { position: relative; }
  .tower-canvas { width: 100%; height: auto; aspect-ratio: 600 / 400; background: rgb(255 255 255 / 0.04); border: 1px solid rgb(255 255 255 / 0.14); border-radius: 0.6em; touch-action: none; }
  .height-meter { position: absolute; top: 6px; left: 8px; font-size: 0.8em; opacity: 0.8; }
  .tray { display: flex; gap: 0.6rem; }
  .tray-block { width: 54px; min-height: 44px; border-radius: 0.35em; border: 1px solid rgb(255 255 255 / 0.25); display: grid; place-items: center; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; color: rgb(255 255 255 / 0.75); }
  .tray-block.next { box-shadow: 0 0 0 2px rgb(255 255 255 / 0.7); }
  .tray-block:active { cursor: grabbing; }
  .tray-block:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
  .actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
  .actions button, .ghost { padding: 0.55em 1em; min-height: 44px; border-radius: 999px; border: 1px solid rgb(255 255 255 / 0.3); background: rgb(255 255 255 / 0.08); color: inherit; cursor: pointer; font-size: 0.95em; }
  .actions button:disabled { opacity: 0.45; cursor: default; }
  .ghost { background: transparent; }
  .hint { font-size: 0.85em; opacity: 0.75; margin: 0; }
</style>
