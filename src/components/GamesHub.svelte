<script lang="ts">
  // The games hub — the door into everything that isn't a card.
  //
  // House style (CONTENT-GUIDE.md): the work is smuggled inside joy, never labeled,
  // never explained. So this screen does not say "closeness exercises" or "teamwork
  // activities" — it says what the thing IS ("Slow Dance", "Whisper It") and how long
  // it takes. The group names are the one concession to legibility, and they are the
  // couple's own words, not a therapy framework.
  //
  // The rows come from GAME_LIST, which src/lib/closer.ts DERIVES from
  // content/games.json. The hub therefore never re-reads the content file: one roster,
  // one list, one set of names. This surface RENDERS the roster; it never filters or
  // re-orders it, so every curated game stays reachable.
  //
  // The one signature element of the games layer lives under the header: the ember
  // thread (see the block in src/app.css). Here it is the rule the roster hangs from,
  // and it wakes when you reach for a game — pointer or keyboard, the same response.

  import GameArt from './GameArt.svelte';
  import { dialogFocus } from '../lib/app-focus';
  import Rooms from './Rooms.svelte';
  import { isLoopback } from '../lib/net/session';
  import SignalRoom from './SignalRoom.svelte';
  import HotColdRoom from './HotColdRoom.svelte';
  import TradeRoom from './TradeRoom.svelte';
  import BlindDrawRoom from './BlindDrawRoom.svelte';
  import CascadeRoom from './CascadeRoom.svelte';
  import PulseRoom from './PulseRoom.svelte';
  import TowerPull from './minigames/TowerPull.svelte';
  import TowerPullAsync from './minigames/TowerPullAsync.svelte';
  import TowerPhysics from './minigames/TowerPhysics.svelte';
  import { clientFor, joinRoomFromLink, getIdentity } from '../lib/net/session';
  import type { RoomClient } from '../lib/net/transport';
  import type { Seat } from '../lib/net/room';
  import { GAME_LIST } from '../lib/closer';
  import type { GameDef } from '../lib/closer';
  import { firstNightSuggestion } from '../lib/first-night';

  let {
    onplay,
    onshoot,
    onwheel,
    onclose,
    initialRoom,
    oninitialroomconsumed,
    registerback,
    firstNight = false,
  }: {
    onplay: (g: GameDef) => void;
    /** a room to open as soon as the hub mounts — the ?room=CODE deep link */
    initialRoom?: string | null;
    /** D6: no completed night yet — mark the first-night suggestion without reordering */
    firstNight?: boolean;
    onshoot: () => void;
    onwheel: () => void;
    onclose: () => void;
    oninitialroomconsumed?: () => void;
    registerback?: (handler: (() => boolean) | null) => void;
  } = $props();

  const rows: GameDef[] = GAME_LIST;
  /** the tier that has a mechanic; roster order, so A Life stays first */
  const realGames = $derived(rows.filter((g) => g.kind === 'minigame'));
  /** D6: the first-night suggestion id, or null — never re-orders the roster */
  const firstNightPick = $derived(firstNightSuggestion(rows, firstNight));
  const firstNightGame = $derived(rows.find((g) => g.id === firstNightPick) ?? null);

  const groups = [
    { id: 'closeness', label: 'Closeness' },
    { id: 'teamwork', label: 'Teamwork' },
    { id: 'togetherness', label: 'Togetherness' },
  ];

  const byGroup = (id: string) => rows.filter((g) => g.group === id);
  const span = (s: number) => (s >= 60 ? `${Math.round(s / 60)} min` : `${s}s`);

  // Shared token tones for the game art bands (no invented colours).
  const GAME_TONE: Record<string, string> = {
    shoot: 'var(--ember)', wheel: 'var(--p2)', tower: 'var(--ember)', pulse: 'var(--p2)',
    life: 'var(--p2)', 'blind-draw': 'var(--p1)', signal: 'var(--p1)', cascade: 'var(--ember)',
    trade: 'var(--p2)', 'hot-cold': 'var(--ember)', stack: 'var(--p1)',
    'compliment-rally': 'var(--p2)', 'hold-thought': 'var(--p1)', 'the-read': 'var(--gold)',
  };
  const toneOf = (id: string): string => GAME_TONE[id] ?? 'var(--ember)';

  // The thread's energy: resting when you arrive, awake while you are reaching for
  // something. The hub is handed no heat/turn/timer (App.svelte passes only the four
  // callbacks), so it reads the only live signal it owns — the hand on the roster.
  let reaching = $state(false);
  const energyLevel = $derived(reaching ? 0.78 : 0.32);
  const energy = $derived(energyLevel.toFixed(2));

  // Is the roster taller than the screen? Then the bottom edge fades, which is the
  // honest "there is more this way" — no invented arrows, no scrollbar styling. It
  // disappears at the end of the list, so the fade never dims the last game.
  let scrollEl = $state<HTMLElement | null>(null);
  let canScroll = $state(false);
  let atBottom = $state(false);

  /**
   * An open room is an OVERLAY on the hub, not a new screen.
   *
   * The hub already owns "which game are we playing"; adding a screen id would mean touching machine.ts, the
   * reducer and every journey that enumerates screens — for a surface that only exists while a room is open.
   * Keeping it here means the room can only ever be reached from the list that owns it.
   */
  let room = $state<{ code: string; seat: Seat; client: RoomClient; game: string } | null>(null);
  let towerOpen = $state(false);
  let towerChooserOpen = $state(false);
  let soloOpen = $state(false);
  let asyncOpen = $state(false);
  let gravOpen = $state(false);
  let roomPickerFocus = $state('');
  let roomPickerNonce = $state(0);
  let roomError = $state('');

  /** Pulse is room-only: bring the room game picker into view with Pulse highlighted. */
  function openPulsePicker() {
    roomPickerFocus = 'pulse';
    roomPickerNonce += 1;
  }

  /** The deep link opens once, and only if this phone is actually in that room. */
  $effect(() => {
    if (!initialRoom) return;
    const code = initialRoom;
    oninitialroomconsumed?.();
    void openRoom(code);
  });

  // Back closes the topmost hub overlay first; only an unhandled back leaves the hub.
  $effect(() => {
    registerback?.(() => {
      if (room) { room = null; return true; }
      if (towerChooserOpen) { towerChooserOpen = false; return true; }
      if (towerOpen) { towerOpen = false; return true; }
      if (soloOpen) { soloOpen = false; return true; }
      if (asyncOpen) { asyncOpen = false; return true; }
      if (gravOpen) { gravOpen = false; return true; }
      return false;
    });
    return () => registerback?.(null);
  });

  /**
   * A game can be played on one device AND across two phones, so `players` (which says how many devices it NEEDS)
   * cannot answer this. Signal, Hot & Cold and Trade are all marked players:1 — because a couple can play them on
   * one phone — and marking them 2 would drop them from single-device rotation entirely.
   */
  const TWO_PHONE_SURFACES = new Set(['signal', 'hot-cold', 'trade', 'blind-draw', 'cascade', 'pulse']);
  const twoPhoneLabel = (id: string) => (TWO_PHONE_SURFACES.has(id) ? ' · two phones' : '');

  const openRoom = async (code: string) => {
    roomError = '';
    try {
      // a link from a partner arrives on a phone that has never seen the room: join it rather than refusing it
      const found = (await clientFor(code)) ?? (await joinRoomFromLink(code));
      if (!found) {
        // Both seats are held by other devices — which is what a lost identity looks like from the inside. Say what is
        // true and name the one step that works today (the partner's link), rather than a dead 'full'.
        roomError = 'this room is already on two other phones. Open the link your partner sent, or start a new room.';
        return;
      }
      // the room's GAME decides the surface. The first version always opened Signal, so a Trade room silently
      // played the wrong game — the worst kind of bug, because it looks like it works.
      const identity = await getIdentity();
      const stored = identity.rooms.find((r: { code: string }) => r.code === code);
      room = { code, seat: found.seat, client: found.client, game: stored?.game ?? 'unknown' };
    } catch (e) {
      roomError = String((e as Error).message ?? e);
    }
  };
  const moreBelow = $derived(canScroll && !atBottom);

  function syncScroll(): void {
    if (!scrollEl) return;
    canScroll = scrollEl.scrollHeight > scrollEl.clientHeight + 4;
    atBottom = scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 8;
  }

  $effect(() => {
    if (!scrollEl) return;
    syncScroll();
    const ro = new ResizeObserver(syncScroll);
    ro.observe(scrollEl);
    if (scrollEl.firstElementChild) ro.observe(scrollEl.firstElementChild);
    return () => ro.disconnect();
  });
</script>

<div class="hub" class:loopback={isLoopback()} data-testid="games-hub">
  <header class="hub-head">
    <div class="hub-title">
      <h1>Play a game.</h1>
      <p class="dim">Same night. Different moves.</p>
    </div>
    <button class="x" onclick={onclose} data-testid="games-close" aria-label="Back">✕</button>
  </header>

  <!-- Premium flourish, same language as setup: a jeweller's hairline
       (p1 -> ember -> p2) with a cut diamond where the two meet and a slow
       light sweep. The old wavy SVG thread read cheap (Fred, 2026-12-30). -->
  <div class="hub-thread" data-testid="ember-thread" style="--thread-energy:{energy}" aria-hidden="true">
    <span class="hub-diamond"></span>
  </div>

  <div class="hub-body">
  <section
    class="hub-scroll"
    aria-label="Games"
    bind:this={scrollEl}
    onscroll={syncScroll}
    onpointerenter={() => (reaching = true)}
    onpointerleave={() => (reaching = false)}
    onfocusin={() => (reaching = true)}
    onfocusout={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) reaching = false; }}
  >
    <div class="hub-list">
      <!-- TWO PHONES FIRST. A room you are already in is the most time-sensitive thing on this screen: the
           async list is where a partner's move is waiting, and burying it under the camera would make a couple
           scroll past the one thing that has a person on the other end of it. -->
      <section data-testid="hub-rooms">
        {#if isLoopback()}
          <!-- UI audit 2026-12-10 #2: the deployed PWA builds without VITE_ROOMS_URL, so its rooms
               fall back to loopback and "read the four letters to them" was a lie on the live site.
               The hub now says what this build can and cannot do instead of selling a room that
               can never meet a second phone. -->
          <p class="room-note" role="status" data-testid="hub-room-note">
            Two phones need a room store this build doesn't have — the games here need nothing.
          </p>
        {/if}
        <Rooms onopen={(code) => void openRoom(code)} gameFocus={roomPickerFocus} gameFocusNonce={roomPickerNonce} />
      </section>

      <!-- One grammar (round-5 #13): Shoot + Wheel are rack tiles like every other
           game — single-tile sections spending a header each are gone. -->

        <!-- TWO TIERS, not one list (D3, answered by muse 2026-11-30). A real game has its own mechanic, its
             own surface and a result it computes; a prompt is a timed instruction. Presenting them identically
             made effort indistinguishable from filler, and the couple had no way to tell which was which. -->
        <section>
          <h3>Games</h3>
          {#if firstNightGame}
            <!-- First-night suggestion: stay above the fold without re-ordering the roster. -->
            <button
              class="start-here first-pick"
              type="button"
              data-testid="games-first-night"
              onclick={() => onplay(firstNightGame)}
              title={firstNightGame.intro}
            >
              <span class="sh-mark" aria-hidden="true"><GameArt id={firstNightGame.id} className="sh-motif" /></span>
              <span class="sh-label">Start here</span>
              <span class="sh-name">{firstNightGame.name}</span>
              <span class="sh-go" aria-hidden="true">→</span>
            </button>
          {/if}
          <div class="rack">
            <button class="game game-box" onclick={onshoot} data-testid="games-shoot" data-game="shoot" style="--accent:{toneOf('shoot')}" title="Tap what you see. The camera is optional.">
              <span class="game-art" aria-hidden="true"><GameArt id="shoot" className="game-motif" /></span>
              <span class="game-copy">
                <span class="chip-name">Shoot</span>
                <span class="chip-meta">camera optional</span>
                <span class="chip-intro">Tap what you see.</span>
              </span>
            </button>
            <button class="game game-box" onclick={onwheel} data-testid="games-wheel" data-game="wheel" style="--accent:{toneOf('wheel')}" title="It picks. It tells you what it picked. You decide.">
              <span class="game-art" aria-hidden="true"><GameArt id="wheel" className="game-motif" /></span>
              <span class="game-copy">
                <span class="chip-name">Spin the wheel</span>
                <span class="chip-meta">you decide</span>
                <span class="chip-intro">It picks. It tells you what it picked.</span>
              </span>
            </button>
            <button class="game game-box tower-game" type="button" onclick={() => (towerChooserOpen = true)} data-testid="games-tower" data-game="tower" style="--accent:{toneOf('tower')}" title="Tower Pull — four ways to play.">
              <span class="game-art" aria-hidden="true"><GameArt id="tower" className="game-motif" /></span>
              <span class="game-copy">
                <span class="chip-name">Tower Pull</span>
                <span class="chip-meta">4 ways to play</span>
                <span class="chip-intro">Pull a block. Build the night.</span>
              </span>
            </button>
            <button class="game game-box two-phone" type="button" onclick={openPulsePicker} data-testid="games-pulse" data-game="pulse" style="--accent:{toneOf('pulse')}" title="Pulse — two phones, one rhythm.">
              <span class="game-art" aria-hidden="true"><GameArt id="pulse" className="game-motif" /></span>
              <span class="game-copy">
                <span class="chip-name">Pulse</span>
                <span class="chip-meta">two phones · room</span>
                <span class="chip-intro">Tap together, beat by beat.</span>
              </span>
            </button>
            {#each realGames as g, i (g.id)}
              <button class="game game-box" class:two-phone={TWO_PHONE_SURFACES.has(g.id)} onclick={() => onplay(g)} data-testid={`games-game-${g.id}`} data-game={g.id} style="--accent:{toneOf(g.id)};--i:{i + 1}" title={g.intro}>
                <span class="game-art" aria-hidden="true"><GameArt id={g.id} className="game-motif" /></span>
                <span class="game-copy">
                  <span class="chip-name">{g.name}</span>
                  <span class="chip-meta">{span(g.seconds)}{twoPhoneLabel(g.id)}</span>
                  <span class="chip-intro">{g.intro}</span>
                </span>
              </button>
            {/each}
          </div>
        </section>

        {#each groups as group (group.id)}
          {@const prompts = byGroup(group.id).filter((g) => g.kind !== 'minigame' && !g.closingRitual)}
          {#if prompts.length}
            <section>
              <h3>{group.label}</h3>
              <div class="rack">
                {#each prompts as g, i (g.id)}
                  <button class="game game-box" class:two-phone={TWO_PHONE_SURFACES.has(g.id)} onclick={() => onplay(g)} data-testid={`games-game-${g.id}`} data-game={g.id} style="--accent:{toneOf(g.id)};--i:{i + 1}" title={g.intro}>
                    <span class="game-art" aria-hidden="true"><GameArt id={g.id} className="game-motif" /></span>
                    <span class="game-copy">
                      <span class="chip-name">{g.name}</span>
                      <span class="chip-meta">{span(g.seconds)}{twoPhoneLabel(g.id)}</span>
                      <span class="chip-intro">{g.intro}</span>
                    </span>
                  </button>
                {/each}
              </div>
            </section>
          {/if}
        {/each}
    </div>
  </section>

  {#if moreBelow}
    <div class="hub-fade" aria-hidden="true"><span class="hub-more">More games ↓</span></div>
  {/if}
  </div>
  {#if towerChooserOpen}
    <div class="room-veil tower-chooser-veil" data-testid="tower-chooser-veil">
      <div class="tower-chooser" role="dialog" aria-modal="true" aria-labelledby="tower-chooser-title" use:dialogFocus={{ close: () => (towerChooserOpen = false), initial: '[data-testid="tower-mode-pull"]' }}>
        <header class="tc-head">
          <div>
            <p class="tc-kicker">Tower Pull</p>
            <h2 id="tower-chooser-title">Choose how to play</h2>
          </div>
          <button class="x" type="button" data-testid="tower-chooser-close" aria-label="Close Tower Pull modes" onclick={() => (towerChooserOpen = false)}>✕</button>
        </header>
        <div class="tower-modes">
          <button type="button" data-testid="tower-mode-pull" onclick={() => { towerChooserOpen = false; towerOpen = true; }}>
            <span class="tm-name">Tower Pull</span>
            <span class="tm-desc">Hot seat — pass one phone back and forth.</span>
          </button>
          <button type="button" data-testid="tower-mode-solo" onclick={() => { towerChooserOpen = false; soloOpen = true; }}>
            <span class="tm-name">Practice Tower</span>
            <span class="tm-desc">Solo — learn the pull at your own pace.</span>
          </button>
          <button type="button" data-testid="tower-mode-async" onclick={() => { towerChooserOpen = false; asyncOpen = true; }}>
            <span class="tm-name">Tower Pull — async</span>
            <span class="tm-desc">One device — take your turn when you can.</span>
          </button>
          <button type="button" data-testid="tower-mode-gravity" onclick={() => { towerChooserOpen = false; gravOpen = true; }}>
            <span class="tm-name">Gravity Tower</span>
            <span class="tm-desc">Physics — drag blocks and let gravity settle them.</span>
          </button>
        </div>
      </div>
    </div>
  {/if}
  <!-- fix200 #76: every veil is a modal dialog (dialogFocus inerts the hub
       behind it, traps Tab, Escape closes, focus restores to the tile).
       Plain veils left the hub tabbable behind them and stranded focus. -->
  {#if towerOpen}
    <div class="room-veil" data-testid="tower-veil" role="dialog" aria-modal="true" aria-label="Tower Pull" use:dialogFocus={{ close: () => (towerOpen = false) }}>
      <TowerPull onclose={() => (towerOpen = false)} />
    </div>
  {/if}
  {#if soloOpen}
    <div class="room-veil" data-testid="tower-solo-veil" role="dialog" aria-modal="true" aria-label="Practice Tower" use:dialogFocus={{ close: () => (soloOpen = false) }}>
      <TowerPull solo onclose={() => (soloOpen = false)} />
    </div>
  {/if}
  {#if asyncOpen}
    <div class="room-veil" data-testid="tower-async-veil" role="dialog" aria-modal="true" aria-label="Tower Pull async" use:dialogFocus={{ close: () => (asyncOpen = false) }}>
      <TowerPullAsync onclose={() => (asyncOpen = false)} />
    </div>
  {/if}
  {#if gravOpen}
    <div class="room-veil" data-testid="tower-grav-veil" role="dialog" aria-modal="true" aria-label="Gravity Tower" use:dialogFocus={{ close: () => (gravOpen = false) }}>
      <TowerPhysics onclose={() => (gravOpen = false)} />
    </div>
  {/if}

  {#if room}
    <!-- the room sits over the hub rather than replacing it: closing it puts you back in the list you came from -->
    <div class="room-veil" data-testid="room-veil" role="dialog" aria-modal="true" aria-label="Two-phone room" use:dialogFocus={{ close: () => (room = null) }}>
      {#if room.game === 'signal'}
        <SignalRoom code={room.code} seat={room.seat} client={room.client} onclose={() => (room = null)} />
      {:else if room.game === 'hot-cold'}
        <HotColdRoom code={room.code} seat={room.seat} client={room.client} onclose={() => (room = null)} />
      {:else if room.game === 'trade'}
        <TradeRoom code={room.code} seat={room.seat} client={room.client} onclose={() => (room = null)} />
      {:else if room.game === 'blind-draw'}
        <BlindDrawRoom code={room.code} seat={room.seat} client={room.client} onclose={() => (room = null)} />
      {:else if room.game === 'cascade'}
        <CascadeRoom code={room.code} seat={room.seat} client={room.client} onclose={() => (room = null)} />
      {:else if room.game === 'pulse'}
        <PulseRoom code={room.code} seat={room.seat} client={room.client} onclose={() => (room = null)} />
      {:else if room.game === 'tower-async'}
        <TowerPullAsync code={room.code} client={room.client} onclose={() => (room = null)} />
      {:else}
        <!-- honest about what exists: an adapter can be built and tested before its screen is, and opening the
             wrong game would be worse than saying so -->
        <div class="room-pending" data-testid="room-pending">
          <p class="rp-code">{room.code}</p>
          <p class="rp-line">{room.game === 'unknown' ? 'this room' : room.game} is set up for two phones, but its screen is not built yet.</p>
          <p class="rp-sub">Signal, Hot &amp; Cold, Trade, Blind Draw, Cascade and Pulse all play across two phones today. There is no screen for this game yet.</p>
          <button class="primary" type="button" data-testid="room-pending-close" onclick={() => (room = null)}>Back</button>
        </div>
      {/if}
    </div>
  {/if}

  {#if roomError}
    <p class="room-err" role="alert" data-testid="hub-room-error">{roomError}</p>
  {/if}
</div>

<style>
  /* loopback builds: games first; the two-phones block (banner + rooms) sinks below them
     instead of eating the first screen (round-4 #1/#20). */
  .hub.loopback section[data-testid='hub-rooms'] { order: 10; }
  .hub {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 0;
    padding: clamp(16px, 3vmin, 32px);
    padding-top: calc(var(--safe-top) + clamp(16px, 3vmin, 32px));
    z-index: 1;
    position: relative;
  }
  .hub-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    max-width: 760px;
    margin-inline: auto;
  }
  .hub-head h1 {
    font-family: var(--font-display); font-weight: 600;
    margin: 0;
    font-size: clamp(24px, 4.4vmin, 40px);
    letter-spacing: -0.01em;
    color: var(--ink);
  }
  .hub-head p {
    margin: 4px 0 0;
    font-size: clamp(13px, 1.8vmin, 15px);
    color: var(--ink-dim);
  }
  .x {
    width: 44px;
    height: 44px;
    flex: none;
    border-radius: 50%;
    background: color-mix(in srgb, var(--gold) 8%, var(--bg-2));
    border: 0;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--bg) 62%, transparent), inset 0 1px 0 color-mix(in srgb, var(--ember-soft) 14%, transparent), 0 1px 2px color-mix(in srgb, var(--bg) 50%, transparent);
    color: var(--ink-dim);
    font-size: 15px;
    cursor: pointer;
  }
  /* The roster's scrolling body: the fade is anchored to the scrollport's bottom edge and
     cues the remaining roster below. It used to be absolute to .hub and sit behind the
     old tower pills at the very bottom of the screen (S23 audit 2026-12-22 V3). */
  .hub-body {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .hub-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    width: 100%;
    padding-top: 12px;
    padding-bottom: calc(env(safe-area-inset-bottom) + 18px);
    /* r6#15: fade the roster's last 30px into the reserved More-games strip so a
       tile crossing the fold dissolves as a scroll cue instead of being sliced
       mid-sentence under the pill (fresh 390x844 audit 2027-01-01). */
    -webkit-mask-image: linear-gradient(to bottom, black 0, black calc(100% - 30px), transparent 100%);
    mask-image: linear-gradient(to bottom, black 0, black calc(100% - 30px), transparent 100%);
  }
  .hub-list {
    width: 100%;
    max-width: 760px;
    margin-inline: auto;
    display: flex;
    flex-direction: column;
    gap: 22px;
  }
  .start-here {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 44px;
    margin: 0 0 8px;
    padding: 8px 12px;
    border-radius: var(--r-surface);
    border: 1px solid color-mix(in srgb, var(--bg) 62%, transparent);
    background: color-mix(in srgb, var(--gold) 6%, var(--bg-2));
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--ember-soft) 8%, transparent), 0 1px 0 color-mix(in srgb, var(--bg) 50%, transparent);
    color: var(--ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .start-here:hover, .start-here:focus-visible { border-color: var(--ember); }
  .start-here:focus-visible { outline: 2px solid var(--ember-soft); outline-offset: 2px; }
  .sh-mark { width: 24px; height: 24px; flex: none; display: grid; place-items: center; color: var(--ember); }
  .sh-mark :global(.sh-motif) { width: 24px; height: 24px; }
  .sh-label { font-size: 11px; font-weight: 800; letter-spacing: 0.16em; text-transform: uppercase; color: var(--ember); }
  .sh-name { flex: 1; font-family: var(--font-display); font-weight: 650; font-size: 17px; }
  .sh-go { color: var(--ember); font-size: 16px; }
  .rack .game { animation: enter var(--motion-enter) var(--ease-enter) backwards; animation-delay: calc(min(var(--i, 0), 6) * 45ms); }
  .game:focus-visible { outline: 2px solid var(--ember-soft); outline-offset: 2px; }
  .game:active { transform: scale(0.95) rotate(-0.4deg); transition-duration: 0.08s; box-shadow: inset 0 2px 4px color-mix(in srgb, var(--bg) 60%, transparent); }
  .game:hover, .game:focus-visible { border-color: color-mix(in srgb, var(--a) 60%, var(--bg-2)); }
  .game-art :global(.game-motif) { transition: transform .38s var(--spring-pop); }
  @media (hover: hover) { .game:hover { transform: translateY(-2px); } .game:hover .game-art :global(.game-motif) { transform: scale(1.12) rotate(-3deg); } }
  .game:active .game-art :global(.game-motif) { transform: scale(0.92); transition-duration: 0.08s; }

  .tower-chooser-veil { display: flex; }
  .tower-chooser {
    width: 100%;
    max-width: 760px;
    margin-inline: auto;
    padding: clamp(16px, 3vmin, 32px);
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .tc-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
  .tc-kicker { margin: 0 0 4px; font-size: 11px; font-weight: 800; letter-spacing: 0.18em; text-transform: uppercase; color: var(--ember); }
  .tc-head h2 { margin: 0; font-size: clamp(22px, 4vmin, 34px); letter-spacing: -0.01em; }
  .tower-modes { display: grid; grid-template-columns: 1fr; gap: 10px; }
  @media (min-width: 720px) { .tower-modes { grid-template-columns: 1fr 1fr; } }
  .tower-modes button {
    min-height: 64px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 3px;
    padding: 12px 14px;
    border-radius: var(--r-md);
    border: 1px solid color-mix(in srgb, var(--ember) 24%, var(--edge));
    background:
      radial-gradient(120% 90% at 100% 0%, color-mix(in srgb, var(--ember) 16%, transparent), transparent 66%),
      var(--glass);
    color: var(--ink);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .tower-modes button:hover, .tower-modes button:focus-visible { border-color: var(--ember); }
  .tower-modes button:focus-visible { outline: 2px solid var(--ember-soft); outline-offset: 2px; }
  .tm-name { font-weight: 700; font-size: 15px; }
  .tm-desc { font-size: 12px; line-height: 1.35; color: var(--ink-dim); }
  .room-veil {
    position: absolute;
    inset: 0;
    z-index: 40;
    /* r33: the veil was a flat near-black fill, so the Tower chooser and the two-phone
       rooms sat on a black slab cut out of the felt hub. Same tabletop stack as the app. */
    background:
      url('../textures/paper-fiber.webp') center / 192px 192px,
      url('../textures/paper-tooth.webp') center / 512px 512px,
      url('../textures/felt-espresso.webp') center / 256px 256px,
      var(--felt-base);
    background-blend-mode: overlay, soft-light, normal;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .room-err { position: relative; z-index: 41; margin: 0; padding: 8px 16px; font-size: 13px; color: var(--bad); }
  /* r30: was a bordered warning box sitting above the rooms block — it read as an error.
     Now a quiet caption line with a brass rule. */
  .room-note {
    margin: 0 0 12px; padding: 2px 0 2px 12px;
    font-family: var(--font-display); font-style: italic;
    font-size: 13.5px; line-height: 1.5; color: var(--ink-dim);
    background: none;
    border: 0; border-left: 2px solid color-mix(in srgb, var(--gold) 45%, transparent);
    border-radius: 0;
  }
  .room-pending { display: flex; flex-direction: column; gap: 10px; align-items: center; justify-content: center; min-height: 60vh; padding: 24px; text-align: center; }
  .rp-code { margin: 0; font-size: 28px; font-weight: 800; letter-spacing: 0.18em; }
  .rp-line { margin: 0; font-size: 16px; max-width: 34ch; }
  .rp-sub { margin: 0; font-size: 12.5px; color: var(--ink-dim); max-width: 38ch; }

  /* LANDSCAPE (780x360): the roster's scrollport is ~200px tall while a portrait tile
     (name + meta + intro) is taller than that, so the tile centre sat outside the clip
     box and the tap hit the fade/footer instead ("Spin the wheel" dead at its centre,
     S21 landscape capture 2026-12-22). Short viewports drop the intro line and tighten
     the tile so whole rows fit and stay tappable. Keep every control at the 44px floor
     (tap-targets gate runs at 780x360). */
  @media (max-height: 480px) {
    .hub { padding: 8px 14px 6px; }
    .hub-head h1 { font-size: clamp(18px, 4.2vmin, 26px); }
    .hub-head p { margin-top: 0; font-size: 12px; }
    .hub-scroll { padding-top: 6px; padding-bottom: 6px; }
    .hub-list { gap: 8px; }
    .chip-intro { display: none; }
    .hub-fade { height: 22px; }
    .start-here { margin-bottom: 6px; padding: 6px 10px; }
    .sh-mark { width: 18px; height: 18px; }
    .sh-mark :global(.sh-motif) { width: 18px; height: 18px; }
    .sh-label { font-size: 11px; }
    .sh-name { font-size: 12.5px; }
    .tower-chooser { padding: 10px 14px; gap: 10px; }
    .tc-head h2 { font-size: 20px; }
    .tower-modes { gap: 8px; }
    .tower-modes button { min-height: 52px; padding: 8px 12px; }
    .tm-name { font-size: 14px; }
    .tm-desc { font-size: 11px; }
  }
  /* Visual audit 2026-12-30: the bottom fade was too faint to read as a scroll
     cue and tile meta was small grey. Stronger fade + a named pill; meta and
     intro step up in size and contrast. */
  /* 2026-12-30 re-audit: the pill sat ON the cut-off row's descriptions.
     It is no longer an overlay at all — a reserved strip in flow below the
     scrollport, pill bottom-right, so it can never cover copy; the
     scrollport still reserves bottom padding for the last row. */
  .hub-fade { position: relative; flex: none; height: 46px; display: flex;
    align-items: center; justify-content: flex-end;
    padding: 0 14px calc(env(safe-area-inset-bottom) + 4px); box-sizing: border-box;
    background: linear-gradient(to bottom, transparent, var(--bg) 45%); }
  .hub-scroll { padding-bottom: calc(env(safe-area-inset-bottom) + 18px); }
  .hub-more { padding: 6px 14px; border-radius: 4px 6px 4px 5px;
    border: 0;
    background: color-mix(in srgb, var(--gold) 8%, var(--bg-2));
    color: color-mix(in srgb, var(--ember-soft) 20%, var(--ink)); font-size: 12px; font-weight: 700; letter-spacing: 0.04em;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--gold) 28%, transparent), inset 0 1px 1px color-mix(in srgb, var(--bg) 60%, transparent), inset 0 -1px 0 color-mix(in srgb, var(--ember-soft) 14%, transparent); }
  .game.two-phone .chip-meta::before { content: '◉ '; }
  @media (max-height: 660px) { .hub-fade { height: 52px; padding-bottom: 6px; } }

  /* 2026-12-30 hub redesign: editorial rows, equal polish with setup.
     2-col tiles were tall text walls (thin icons in art bands, shouting
     meta, intros crammed at 150px). One calm row per game: jewel
     medallion, name + meta pill, intro at reading width, chevron. */
  .hub-thread { flex: none; width: 100%; max-width: 760px; margin: 10px auto 0; position: relative; height: 18px; opacity: calc(.55 + var(--thread-energy)*.45); }
  .hub-thread::before, .hub-thread::after { content: ''; position: absolute; left: 2px; right: 2px; }
  .hub-thread::before { top: 50%; height: 1px;
    background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--bg) 75%, transparent) 14%, color-mix(in srgb, var(--bg) 75%, transparent) 86%, transparent);
    box-shadow: 0 1px 0 color-mix(in srgb, var(--ember-soft) 9%, transparent); }
  .hub-thread::after { display: none; }
  .hub-diamond { position: absolute; left: 50%; top: 50%; width: 7px; height: 7px; z-index: 1;
    transform: translate(-50%,-50%) rotate(45deg);
    background: var(--gold);
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--ember-soft) 45%, transparent), inset 0 -1px 0 color-mix(in srgb, var(--bg) 55%, transparent), 0 1px 0 color-mix(in srgb, var(--bg) 50%, transparent); }
  h3 { display: flex; align-items: center; gap: 10px; margin: 0 0 10px; font-size: 12px;
    font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: var(--ember-soft); }
  h3::before { content: ''; width: 6px; height: 6px; flex: none; transform: rotate(45deg);
    background: var(--gold); box-shadow: inset 0 1px 0 color-mix(in srgb, var(--ember-soft) 40%, transparent), 0 1px 0 color-mix(in srgb, var(--bg) 50%, transparent); }
  h3::after { content: ''; flex: 1; height: 1px;
    background: linear-gradient(90deg, color-mix(in srgb, var(--ember-soft) 45%, transparent), transparent); }
  .rack { display: grid; grid-template-columns: 1fr; gap: 10px; }
  @media (min-width: 720px) { .rack { grid-template-columns: 1fr 1fr; } }
  .game { --a: var(--accent, var(--ember));
    position: relative; overflow: hidden; display: flex; flex-direction: row; align-items: center;
    gap: 14px; min-height: 80px; padding: 12px 34px 12px 12px; font: inherit; text-align: left;
    border-radius: var(--r-surface); cursor: pointer; color: var(--ink);
    /* r26 matte deboss tile: opaque stock, dark groove rim, lit top lip + contact step. No accent gradient, no glow. */
    border: 1px solid color-mix(in srgb, var(--bg) 62%, transparent);
    background: color-mix(in srgb, var(--gold) 5%, var(--bg-2));
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--ember-soft) 8%, transparent), inset 0 -1px 0 color-mix(in srgb, var(--bg) 55%, transparent), 0 2px 0 color-mix(in srgb, var(--bg) 80%, transparent), 0 6px 12px -8px color-mix(in srgb, var(--bg) 60%, transparent);
    transition: border-color .25s var(--spring), transform .38s var(--spring-pop), box-shadow .3s; }
  .game::after { content: '›'; position: absolute; right: 14px; top: 50%; font-size: 22px; line-height: 1;
    transform: translateY(-50%); color: color-mix(in srgb, var(--a) 75%, var(--ink-dim));
}
  .game-art { position: relative; display: grid; place-items: center; overflow: hidden; flex: none;
    width: 56px; height: 56px; border-radius: 18px;
    border: 1px solid color-mix(in srgb, var(--bg) 66%, transparent);
    background: color-mix(in srgb, var(--gold) 9%, var(--bg-2));
    color: color-mix(in srgb, var(--a) 55%, var(--ink));
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--ember-soft) 14%, transparent), inset 0 -2px 4px color-mix(in srgb, var(--bg) 55%, transparent), 0 1px 0 color-mix(in srgb, var(--bg) 50%, transparent); }
  .game-art :global(.game-motif) { width: 36px; height: 36px; }
  .game-copy { flex: 1; min-width: 0; display: grid; grid-template-columns: 1fr auto;
    align-items: baseline; column-gap: 10px; row-gap: 3px; }
  .chip-name { font-family: var(--font-display); font-weight: 600; font-size: 18px; line-height: 1.15; }
  .chip-meta { grid-column: 2; grid-row: 1; white-space: nowrap; padding: 2px 9px; border-radius: 3px 5px 3px 4px;
    font-size: 11px; font-weight: 700; color: color-mix(in srgb, var(--a) 35%, color-mix(in srgb, var(--ember-soft) 20%, var(--ink)));
    border: 0;
    background: color-mix(in srgb, var(--gold) 12%, var(--bg-2));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--gold) 22%, transparent), inset 0 1px 1px color-mix(in srgb, var(--bg) 60%, transparent), inset 0 -1px 0 color-mix(in srgb, var(--ember-soft) 12%, transparent); }
  .chip-intro { grid-column: 1/-1; font-size: 13px; line-height: 1.45;
    color: color-mix(in srgb, var(--ink) 68%, var(--ink-dim)); }
  @media (max-height: 480px) {
    .hub-thread { height: 10px; margin-top: 4px; }
    .rack { grid-template-columns: 1fr 1fr; gap: 6px; }
    .game { min-height: 56px; padding: 7px 26px 7px 9px; gap: 10px; }
    .game-art { width: 40px; height: 40px; border-radius: 13px; }
    .game-art :global(.game-motif) { width: 27px; height: 27px; }
    .chip-name { font-size: 14.5px; }
    .game::after { right: 9px; font-size: 18px; }
  }
</style>
