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
    hasWon,
    applyGust,
    clampDrop,
    GOAL_HEIGHT,
    BLOCK_BUDGET,
    GUSTS_PER_RUN,
    type Block,
    type BlockKind,
    type GravityState,
  } from '../../lib/minigames/gravity-tower';

  let { onclose }: { onclose: () => void } = $props();

  const ARENA_W = 600;
  const ARENA_H = 400;
  const GROUND_Y = 340;

  // Flicker fix: NOT $state — deep reactivity subscribed the canvas-setup
  // effect to every block field render() reads, so physics mutations reran
  // it, resetting canvas.width (bitmap clear) potentially every frame.
  let phys: GravityState = createState({ groundY: GROUND_Y });
  let trayKinds: BlockKind[] = ['light', 'mid', 'heavy'];
  let trayIndex = $state(0);
  let turn = $state<'a' | 'b'>('a');
  let gameOver = $state(false);
  let won = $state(false);
  let gustsLeft = $state(GUSTS_PER_RUN);
  let gustDir: 1 | -1 = 1;
  let aiming = $state(false);
  let heightPx = $state(0);
  // Reactive mirror of phys.blocks.length for the DOM (step 1): `phys` is
  // deliberately NOT $state (flicker fix above), so a template expression like
  // `disabled={!phys.blocks.length}` was evaluated ONCE at mount and never
  // re-ran when a block landed — the Wind gust button stayed disabled forever
  // (tower-physics.journey FAIL, 2027-01-01). Update only on change.
  let blockCount = $state(0);
  let canvas: HTMLCanvasElement | undefined = $state();
  let rafId: number | null = null;
  let lastT = 0;
  let gustUntil = 0;

  let dragKind: BlockKind | null = null;
  // fix200 #77: one pointer owns the drag. A second finger used to hijack
  // dragKind/position, and its cancel killed the first finger's drag.
  let dragPointerId: number | null = null;
  let dragX = $state(0);
  let dragY = $state(0);
  let dragVx = 0;
  let lastPX = 0;
  let lastPT = 0;

  const KIND_COLORS: Record<BlockKind, string> = {
    light: '#a97a3e',
    mid: '#b85c28',
    heavy: '#93331f',
  };
  const KIND_TOP: Record<BlockKind, string> = { light: '#d9ab63', mid: '#e08a44', heavy: '#c05236' };
  const KIND_SHADE: Record<BlockKind, string> = { light: '#6e4c20', mid: '#7a3a16', heavy: '#5c1f12' };

  function topmostY(): number {
    let top = GROUND_Y;
    for (const b of phys.blocks) {
      const effH = Math.abs(Math.cos(b.angleVa)) * b.h + Math.abs(Math.sin(b.angleVa)) * b.w;
      top = Math.min(top, b.y - effH / 2);
    }
    return top;
  }

  function blockFace(ctx: CanvasRenderingContext2D, kind: BlockKind, w: number, h: number) {
    const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    grad.addColorStop(0, KIND_TOP[kind]);
    grad.addColorStop(0.5, KIND_COLORS[kind]);
    grad.addColorStop(1, KIND_SHADE[kind]);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,160,0.45)';
    ctx.stroke();
    // grain: two quiet lines so a block reads as wood, not a flat chip
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 5, -h / 6); ctx.lineTo(w / 2 - 5, -h / 6);
    ctx.moveTo(-w / 2 + 5, h / 6); ctx.lineTo(w / 2 - 5, h / 6);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,233,196,0.5)';
    ctx.fillRect(-w / 2 + 3, -h / 2 + 2, w - 6, 1.5);
  }

  function render() {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, ARENA_W, ARENA_H);
    // ember hearth glow behind the stack
    const glow = ctx.createRadialGradient(ARENA_W / 2, GROUND_Y, 20, ARENA_W / 2, GROUND_Y, 320);
    glow.addColorStop(0, 'rgba(255,107,53,0.16)');
    glow.addColorStop(1, 'rgba(255,107,53,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);
    // height ticks every 50px, labelled by the meter chip in DOM
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.setLineDash([2, 6]);
    ctx.beginPath();
    for (let y = GROUND_Y - 50; y > 0; y -= 50) { ctx.moveTo(0, y); ctx.lineTo(ARENA_W, y); }
    ctx.stroke();
    ctx.setLineDash([]);
    // ground plank
    const plank = ctx.createLinearGradient(0, GROUND_Y, 0, GROUND_Y + 14);
    plank.addColorStop(0, '#8a5a30');
    plank.addColorStop(1, '#4a2c14');
    ctx.fillStyle = plank;
    ctx.beginPath();
    ctx.roundRect(8, GROUND_Y, ARENA_W - 16, 12, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,217,160,0.55)';
    ctx.fillRect(12, GROUND_Y + 1, ARENA_W - 24, 1.5);
    for (const b of phys.blocks) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angleVa);
      ctx.shadowColor = 'rgba(0,0,0,0.5)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 3;
      blockFace(ctx, b.kind, b.w, b.h);
      ctx.restore();
    }
    if (dragKind) {
      const w = dragKind === 'light' ? 60 : dragKind === 'mid' ? 50 : 40;
      const h = dragKind === 'light' ? 20 : 25;
      // drop guide from ghost to plank
      ctx.strokeStyle = 'rgba(255,196,107,0.4)';
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.moveTo(dragX, dragY + h / 2); ctx.lineTo(dragX, GROUND_Y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.save();
      ctx.translate(dragX, dragY);
      ctx.globalAlpha = 0.85;
      blockFace(ctx, dragKind, w, h);
      ctx.restore();
    }
    const h = Math.max(0, Math.round(GROUND_Y - topmostY()));
    if (h !== heightPx) heightPx = h;
    if (blockCount !== phys.blocks.length) blockCount = phys.blocks.length;
  }

  function loop(t: number) {
    rafId = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (t - lastT) / 1000 || 1 / 60);
    lastT = t;
    if (performance.now() < gustUntil) {
      // Wind prices mass and height (applyGust): the base barely moves,
      // light blocks up high take it. No more conveyor belt.
      applyGust(phys, gustDir, dt);
    }
    stepPhysics(phys, Math.min(dt, 1 / 60));
    if (!gameOver && hasWon(phys)) { won = true; gameOver = true; }
    else if (!gameOver && hasToppled(phys)) gameOver = true;
    else if (!gameOver && phys.blocks.length >= BLOCK_BUDGET && phys.blocks.every((b) => b.resting)) gameOver = true;
    render();
  }

  function resetGame() {
    dragKind = null;
    dragPointerId = null;
    phys = createState({ groundY: GROUND_Y });
    trayIndex = 0;
    turn = 'a';
    gameOver = false;
    won = false;
    gustsLeft = GUSTS_PER_RUN;
    aiming = false;
    dragKind = null;
    heightPx = 0;
    blockCount = 0;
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
    // The tray cycles light -> mid -> heavy and only the next block is
    // playable: choosing light forever was the dominant line, and heavy
    // (now mass-priced) has to be placed somewhere.
    if (gameOver || dragPointerId !== null || kind !== trayKinds[trayIndex] || phys.blocks.length >= BLOCK_BUDGET) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragPointerId = e.pointerId;
    dragKind = kind;
    dragVx = 0;
    lastPX = e.clientX;
    lastPT = performance.now();
    const p = toArena(e.clientX, e.clientY);
    dragX = p.x;
    dragY = p.y;
  }

  function onTrayMove(e: PointerEvent) {
    if (!dragKind || e.pointerId !== dragPointerId) return;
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
    if (!dragKind || e.pointerId !== dragPointerId) return;
    const kind = dragKind;
    dragKind = null;
    dragPointerId = null;
    const p = toArena(e.clientX, e.clientY);
    if (p.x < 0 || p.x > ARENA_W || p.y < 0 || p.y > ARENA_H) return; // released outside arena: cancel
    const block = spawnBlock(phys, kind);
    const clamped = clampDrop(phys, kind, p.x, p.y);
    block.x = clamped.x;
    block.y = clamped.y;
    block.vx = dragVx * 0.25;
    phys.blocks.push(block);
    trayIndex = (trayIndex + 1) % trayKinds.length;
    turn = turn === 'a' ? 'b' : 'a';
    render();
  }

  function gust() {
    if (gustsLeft <= 0 || performance.now() < gustUntil) return;
    gustsLeft -= 1;
    gustDir = gustDir === 1 ? -1 : 1;
    gustUntil = performance.now() + 650;
  }

  // Keyboard aim: Enter picks the next block up as a ghost over the stack,
  // arrows move it, Enter drops it there, Escape puts it back. Blind
  // Enter-Enter drops at the unaimed spawn offset and topple — aiming is
  // the keyboard skill, same as dragging is the pointer skill.
  function onTrayKey(e: KeyboardEvent, kind: BlockKind) {
    if (gameOver || kind !== trayKinds[trayIndex] || phys.blocks.length >= BLOCK_BUDGET) return;
    if (!aiming) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        aiming = true;
        dragKind = kind;
        dragX = ARENA_W / 2;
        dragY = Math.max(20, topmostY() - 30);
      }
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      dragX = Math.max(20, Math.min(ARENA_W - 20, dragX + (e.key === 'ArrowLeft' ? -6 : 6)));
      render();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const block = spawnBlock(phys, kind);
      const clamped = clampDrop(phys, kind, dragX, dragY);
      block.x = clamped.x;
      block.y = clamped.y;
      phys.blocks.push(block);
      aiming = false;
      dragKind = null;
      trayIndex = (trayIndex + 1) % trayKinds.length;
      turn = turn === 'a' ? 'b' : 'a';
      render();
    } else if (e.key === 'Escape') {
      aiming = false;
      dragKind = null;
      render();
    }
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

<section class="tower-physics mg-shell" aria-label="Gravity Tower physics sandbox">
  <header class="mg-top">
    <button type="button" class="mg-exit" onclick={onclose}>Back</button>
    <span class="mg-meta">{heightPx} / {GOAL_HEIGHT} high · {blockCount} / {BLOCK_BUDGET} blocks</span>
  </header>
  <h2>Gravity Tower</h2>

  <p class="turn-line" aria-live="polite">
    {#if won}
      {GOAL_HEIGHT} high and standing. You built it together.
    {:else if gameOver}
      It came down, or the blocks ran out. That's physics — rebuild when ready.
    {:else if aiming}
      Aim with the arrow keys, Enter to drop.
    {:else}
      {turn === 'a' ? 'Player A' : 'Player B'} — drag the {trayKinds[trayIndex]} block in and let go.
    {/if}
  </p>

  <div class="canvas-wrap">
    <canvas bind:this={canvas} class="tower-canvas" role="img" aria-label="Gravity tower arena"></canvas>
    <div class="height-meter" role="img" aria-label={'Tower height ' + heightPx + 'px'}>
      <span aria-hidden="true">{heightPx}</span><small aria-hidden="true">high</small>
    </div>
  </div>

  <div class="tray" role="group" aria-label="Block tray">
    {#each trayKinds as kind, i (kind)}
      <div
        class="tray-block"
        class:next={i === trayIndex}
        style="--face:{KIND_COLORS[kind]};--face-top:{KIND_TOP[kind]};--face-shade:{KIND_SHADE[kind]}"
        role="button"
        tabindex="0"
        aria-label={`${kind} block`}
        onpointerdown={(e) => onTrayDown(e, kind)}
        onpointermove={onTrayMove}
        onpointerup={onTrayUp}
        onpointercancel={(e) => { if (e.pointerId === dragPointerId) { dragKind = null; dragPointerId = null; } }}
        onkeydown={(e) => onTrayKey(e, kind)}
      >
        <span class="tray-name" aria-hidden="true">{kind}</span>
      </div>
    {/each}
  </div>

  <div class="actions mg-actions">
    {#if !gameOver}
      <button type="button" class="mg-ghost" onclick={gust} disabled={blockCount === 0 || gustsLeft <= 0}>Wind gust ({gustsLeft} left)</button>
    {:else}
      <button type="button" class="mg-primary" onclick={resetGame}>Rebuild the tower</button>
    {/if}
    <button type="button" class="mg-ghost" onclick={resetGame}>Start over</button>
  </div>

  <p class="mg-hint">Reach {GOAL_HEIGHT} high within {BLOCK_BUDGET} blocks. Light, mid, heavy in turn — heavy is a base, not a hat. Keyboard: Enter aims, arrows move, Enter drops.</p>
</section>

<style>
  .tower-physics { gap: 10px; }
  h2 {
    margin: 0; text-align: center; font-family: var(--font-display);
    font-size: clamp(26px, 5.6vmin, 36px); letter-spacing: 0.01em;
  }
  .turn-line {
    min-height: 1.3em; margin: 0; text-align: center;
    font-size: 14px; color: var(--gold);
  }
  .canvas-wrap {
    position: relative; border-radius: var(--r-surface); overflow: hidden;
    background:
      radial-gradient(ellipse 90% 70% at 50% 108%, rgba(255,107,53,0.14), transparent 60%),
      var(--shell-stock);
    border: 1px solid color-mix(in srgb, var(--gold) 24%, var(--edge));
    box-shadow: inset 1px 1px 0 color-mix(in srgb, var(--gold) 30%, transparent),
      inset 0 -18px 30px -18px rgba(0,0,0,0.7), var(--shadow-card);
  }
  .tower-canvas { display: block; width: 100%; height: auto; aspect-ratio: 600 / 400; touch-action: none; }
  .height-meter {
    position: absolute; top: 10px; left: 10px; display: flex; align-items: baseline; gap: 4px;
    padding: 5px 11px; border-radius: var(--r-pill);
    background: var(--scrim); border: 1px solid color-mix(in srgb, var(--gold) 30%, var(--edge));
    font-family: var(--font-display); font-size: 17px; font-weight: 700; color: var(--ember-soft);
  }
  .height-meter small {
    font-family: var(--font-ui); font-size: 10px; font-weight: 400;
    letter-spacing: 0.12em; text-transform: uppercase; color: var(--ink-dim);
  }
  .tray { display: flex; gap: 10px; justify-content: center; }
  .tray-block {
    flex: 1; max-width: 128px; min-height: 52px; border-radius: 12px;
    border: 1px solid color-mix(in srgb, var(--gold) 38%, transparent);
    background:
      repeating-linear-gradient(0deg, transparent 0 9px, rgba(0,0,0,0.16) 9px 10px),
      linear-gradient(180deg, var(--face-top), var(--face) 52%, var(--face-shade));
    box-shadow: inset 0 1px 0 rgba(255,233,196,0.55), 0 6px 14px -6px rgba(0,0,0,0.65);
    display: grid; place-items: center; cursor: grab; touch-action: none;
    user-select: none; -webkit-user-select: none;
    opacity: 0.62; transform: translateY(2px) scale(0.97);
    transition: opacity var(--motion-med), transform .38s var(--spring-pop);
  }
  .tray-block.next {
    opacity: 1; transform: none;
    box-shadow: inset 0 1px 0 rgba(255,233,196,0.65), 0 0 0 2px var(--ember-soft),
      0 8px 22px -6px var(--glow-warm);
  }
  .tray-block:active { cursor: grabbing; transform: scale(0.95, 0.92); transition-duration: 0.08s; }
  .tray-name {
    font-size: 11px; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase;
    color: rgba(255,248,232,0.92); text-shadow: 0 1px 3px rgba(0,0,0,0.6);
  }
  .actions .mg-ghost:disabled { opacity: 0.45; cursor: default; }

  @media (prefers-reduced-motion: reduce) {
    .tray-block { transition: none; transform: none; }
    .tray-block:active { transform: none; }
  }
</style>
