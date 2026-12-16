// Tower Pull two-phone sync room – host picks seed, both phones replay the same move log
// Design: host picks seed -> init event; puller rolls Math.random LOCALLY, broadcasts pull(blockId, roll)
// guest NEVER rolls own; turn by seat; steady/pause/resume/redeal as events
// shared tower markup extracted from TowerPull.svelte

<script lang="ts">
import { onMount } from 'svelte';
import {
  applyEvent,
  type TowerRoomEvent,
  type InitEvent,
  type PullEvent,
  type RedealEvent,
  mulberry32,
  replay,
} from '../lib/minigames/tower-room';
import { initialTower, legalPulls, type TowerState, type TowerBlock } from '../lib/minigames/tower-pull';
import { event as roomEvent, type Seat } from '../lib/net/room';
import type { RoomClient } from '../lib/net/transport';

// ---------------------------------------------------------------------------
// Props: code, seat ('a'|'b'), client (transport), names
// ---------------------------------------------------------------------------

let { code, seat, client, onclose }: {
  code: string;
  seat: Seat;
  client: RoomClient;
  onclose: () => void;
} = $props();

// ---------------------------------------------------------------------------
// Two-phone sync state
// ---------------------------------------------------------------------------

// The shared tower state, kept in sync by the event log
let tower = $state<TowerState>(initialTower([]));
/** block currently being pulled (template held/struggling state) */
let struggling = $state<string | null>(null);

// Event log – each phone maintains its own, but they must converge
// via the transport. We adopt incoming events from the peer.
let localLog: TowerRoomEvent[] = [];
let peerLog: TowerRoomEvent[] = [];
/** transport seqs already adopted (dedupe lives on the envelope, pre-map) */
const seenSeqs = new Set<number>();

// Seed: host picks it; guest receives it via init event
let seed: number | null = null;
let myTurn = $derived(tower.turn === seat);
let other: Seat = seat === 'a' ? 'b' : 'a';

// ---------------------------------------------------------------------------
// onMount: subscribe to transport events, adopt peer events
// ---------------------------------------------------------------------------

onMount(() => {
  // Transport pattern: listen() only signals news; catchUp() pulls the events.
  const unsub = client.listen(() => { void catchUpAndAdopt(); });
  async function catchUpAndAdopt() {
    const peerEvents = await client.catchUp();
    // Adopt events from the peer; idempotent – already-known seq are dropped.
    // Dedupe happens on the transport envelope (seq) BEFORE mapping: mapped
    // TowerRoomEvents carry no seq (repaired 2026-12-16; the old code compared
    // seq on mapped events and read a nonexistent room.log).
    for (const ev of peerEvents) {
      if (seenSeqs.has(ev.seq)) continue;
      seenSeqs.add(ev.seq);
      const mapped = mapEvent(ev);
      localLog = [...localLog, mapped];
      tower = applyEvent(tower, mapped);
    }
    // Re-render derived state
    myTurn = tower.turn === seat;
  }

  return () => {
    unsub();
  };
});

// ---------------------------------------------------------------------------
// Adopt helper – maps a RoomEvent from the transport into our TowerRoomEvent
// ---------------------------------------------------------------------------

function adoptRoomRoom(
  room: TowerState,
  incoming: TowerRoomEvent[],
  senderId: string
): { ok: true; room: TowerState; log: TowerRoomEvent[] } | { ok: false; reason: string } {
  // Simple adoption: apply each event via applyEvent
  let current = room;
  const logged: TowerRoomEvent[] = [];
  for (const ev of incoming) {
    current = applyEvent(current, ev);
    logged.push(ev);
  }
  return { ok: true, room: current, log: logged };
}

// Map a RoomEvent (from transport) to our TowerRoomEvent type
function mapEvent(ev: { seq: number; seat: Seat; type: string; payload: unknown; at: number }): TowerRoomEvent {
  const type = ev.type as TowerRoomEvent['type'];
  switch (type) {
    case 'init':
      return { type: 'init', seed: (ev.payload as { seed: number }).seed };
    case 'pull':
      return {
        type: 'pull',
        blockId: (ev.payload as { blockId: string }).blockId,
        roll: (ev.payload as { roll: number }).roll,
        tremble: (ev.payload as { tremble?: number }).tremble,
      };
    case 'steady':
      return { type: 'steady', by: ev.seat };
    case 'pause':
      return { type: 'pause' };
    case 'resume':
      return { type: 'resume' };
    case 'redeal':
      return { type: 'redeal', seed: (ev.payload as { seed: number }).seed };
    default:
      return { type: 'init', seed: 0 };
  }
}

// ---------------------------------------------------------------------------
// Host: pick seed and emit init event
// ---------------------------------------------------------------------------

function hostPickSeed() {
  seed = Date.now() ^ Math.random(); // deterministic-ish seed
  const initEv: InitEvent = {
    type: 'init',
    seed,
  };

  // Send init event to peer via transport
  client.send('state', {
    type: 'state',
    payload: { events: [...localLog, initEv] },
    at: Date.now(),
  });

  // Apply init locally
  tower = applyEvent(tower, initEv);
  localLog = [...localLog, initEv];
}

// ---------------------------------------------------------------------------
// Pull: local roll, broadcast pull event
// ---------------------------------------------------------------------------

function doPull(blockId: string) {
  struggling = blockId;
  // Puller rolls Math.random LOCALLY – same seed sequence ensures both phones get same rng
  // But we use the roll from the event payload, generated by the puller's phone
  const roll = Math.random();

  const pullEv: PullEvent = {
    type: 'pull',
    blockId,
    roll,
  };

  // Broadcast pull to peer
  client.send('move', {
    type: 'move',
    payload: { blockId, roll },
    at: Date.now(),
  });

  // Apply pull locally
  tower = applyEvent(tower, pullEv);
  localLog = [...localLog, pullEv];
  struggling = null;
}

// ---------------------------------------------------------------------------
// Steady, pause, resume, redeal
// ---------------------------------------------------------------------------

function doSteady() {
  const ev = { type: 'steady', by: seat } as const;
  tower = applyEvent(tower, ev);
  localLog = [...localLog, ev];
  client.send('move', {
    type: 'move',
    payload: ev,
    at: Date.now(),
  });
}

function doPause() {
  tower = applyEvent(tower, { type: 'pause' });
  localLog = [...localLog, { type: 'pause' }];
  client.send('move', {
    type: 'move',
    payload: { type: 'pause' },
    at: Date.now(),
  });
}

function doResume() {
  tower = applyEvent(tower, { type: 'resume' });
  localLog = [...localLog, { type: 'resume' }];
  client.send('move', {
    type: 'move',
    payload: { type: 'resume' },
    at: Date.now(),
  });
}

function doRedeal() {
  if (seed === null) {
    seed = Date.now() ^ Math.random();
  }
  const redealEv: RedealEvent = {
    type: 'redeal',
    seed,
  };

  tower = applyEvent(tower, redealEv);
  localLog = [...localLog, redealEv];
  client.send('state', {
    type: 'state',
    payload: { events: [...localLog] },
    at: Date.now(),
  });
}

// ---------------------------------------------------------------------------
// Derived: legal pulls, lean, shake, progress, etc.
// ---------------------------------------------------------------------------

const legal = $derived(new Set(legalPulls(tower).map((l) => l.blockId)));
const lean = $derived((tower.wobble * 6).toFixed(2));
const shakePx = $derived((2 + tower.wobble * 8).toFixed(1));
const progress = $derived(Math.min(100, Math.round((tower.placements / tower.summitAt) * 100)));
const wobblePips = $derived(Math.round(tower.wobble * 5));
const isHost = $derived(seat === 'a'); // host is seat 'a'

function heatClass(heat: number): string {
  if (heat <= 3) return 'h-low';
  if (heat <= 7) return 'h-mid';
  return 'h-high';
}

// ---------------------------------------------------------------------------
// Render: shared tower markup from TowerPull.svelte, minimal duplication
// ---------------------------------------------------------------------------

const nameOf = (who: 'a' | 'b') => (who === 'a' ? 'Player A' : 'Player B');

function freshDeck(seed: number): TowerBlock[] {
  const rng = mulberry32(seed);
  return Array.from({ length: 54 }, (_, i) => ({
    id: `b${i}`,
    heat: 1 + Math.floor(rng() * 10),
    weight: 1 + Math.floor(rng() * 3),
  }));
}

// Initialise tower on first mount if we have a seed
if (seed !== null && tower.placements === 0) {
  tower = initialTower(freshDeck(seed));
  localLog = [{ type: 'init', seed }];
}
</script>

<section class="tower-pull-room" aria-label="Tower Pull two-phone">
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
      {nameOf(tower.turn)}&rsquo;s turn — choose a block to pull.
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
    class:struggling={tower.phase === 'build' && struggling !== null}
    style="--lean:{lean}deg; --shake:{shakePx}px"
  >
    <div class="tower" role="group" aria-label="Shared tower">
      {#each tower.layers as layer, li (li)}
        <div class="layer">
          {#each layer as block (block.id)}
            <button
              type="button"
              class="block {heatClass(block.heat)}"
              class:legal={legal.has(block.id) && tower.phase === 'build' && struggling === null}
              class:held={tower.phase === 'build' && struggling !== null}
              disabled={tower.phase !== 'build' || struggling !== null}
              aria-label={`Block heat ${block.heat}${legal.has(block.id) ? ', pullable' : ''}`}
              onclick={() => doPull(block.id)}
            >
              <span class="pips" aria-hidden="true">{'●'.repeat(Math.ceil(block.heat / 3))}</span>
            </button>
          {/each}
        </div>
      {/each}
    </div>
    <div class="tower-shadow" aria-hidden="true"></div>
  </div>

  {#if tower.phase === 'fallen'}
    <div class="fall-pile" aria-label="Fallen blocks">
      <span>Fall pile:</span>
      {#each tower.fallen as b (b.id)}
        <span class="chip {heatClass(b.heat)}">heat {b.heat}</span>
      {/each}
    </div>
  {:else if tower.phase === 'summit'}
    <div class="summit" aria-label="Summit reached">
      <span>Summit reached!</span>
    </div>
  {/if}

  <div class="actions">
    {#if tower.phase === 'build'}
      <button type="button" onclick={doSteady} disabled={tower.tokens[tower.turn] <= 0 || struggling !== null}>
        Ask for a steady hand ({tower.tokens[tower.turn]} left)
      </button>
      <button type="button" class="ghost" onclick={doPause} disabled={tower.phase !== 'build'}>
        Pause &amp; check in
      </button>
    {:else if tower.phase === 'repair'}
      <button type="button" onclick={doResume}>Back to the tower</button>
    {:else if tower.phase === 'fallen'}
      <button type="button" onclick={doRedeal}>Rebuild</button>
    {:else if tower.phase === 'summit'}
      <button type="button" onclick={doRedeal}>Build again</button>
    {/if}
    <button type="button" class="ghost" onclick={doRedeal}>Redeal</button>
  </div>

  <p class="hint">
    Red blocks carry the most heat — and the most risk. Pulling from low layers hollows the tower.
    When it wobbles, ask your partner to steady it.
  </p>
</section>

<style>
  .tower-pull-room {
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
    .block {
      transition: none;
    }
    .bar-fill {
      transition: none;
    }
  }
</style>