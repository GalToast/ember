# Bundle slice B design — lazy deck data (2026-12-11)

Successor analysis to slice A (5920adc, lazy screens: main chunk
1,293,091 → 1,098,355 B). Slice A measured that deck DATA dominates:
`content/decks/*.json` raw = 1,083,184 B across 8 decks, all statically
imported in `src/lib/game.svelte.ts` (imports at line 40+) and baked into
the main chunk. Screens were ~15%; decks are the rest.

## Inventory (measured)

- dist main JS: 1,098,355 B after slice A (was 1,293,091 B).
- Deck JSON raw total: 1,083,184 B (8 decks; extreme 600 cards is the
  largest single file).
- Eager consumers of ALL decks at first paint:
  1. `DECKS_MAP` / `ALL_DECKS` in game.svelte.ts (draw pool construction).
  2. HeatMatrix per-level counts on Setup (`model.perLevel`) — needs every
     deck's level distribution before a night starts.
  3. Browse — needs every deck's cards + counts on open.
  4. `probeKeepPlaying` / draw-adjacent probes in App/reducer (sync calls).

## Constraint that shapes the design

`draw()` and the reducer are **synchronous**. Making draw async ripples
through machine.ts/reducer.ts/App dispatch — rejected. The async boundary
must sit at user-intent moments (night start, Browse open, Setup mount),
never inside the reducer.

## Design

1. **Deck registry with cached lazy loaders** in game.svelte.ts:
   `loadDeck(id): Promise<Deck>` via dynamic `import()` per JSON file
   (Vite emits one chunk per deck), cached in a module-level Map.
   `DECKS_MAP` becomes "loaded decks" — draw() reads only loaded decks
   (it already filters by mode/ceiling/retired; unloaded decks simply
   aren't in the pool yet — but see invariant below).
2. **Night-start preload**: Setup "Start" (and resume) awaits
   `loadDecksForMode(mode)` before `begin()` — a ~200-400ms local-chunk
   fetch on first night-click, invisible thereafter. Wheel/Shoot/C1C2
   entry points that can open a night (`nightLive()` guards in App) must
   await the same preload before dispatching.
3. **HeatMatrix counts**: per-level counts load async after first paint
   (Setup mounts → loadAllDeckCounts() → matrix fills in). Until loaded,
   matrix shows skeleton counts (0) — ceiling default 6 still applies to
   draw via loaded-at-start decks. Invariant: a night NEVER starts with
   an unloaded deck inside its mode's deck set (preload guarantees).
4. **Browse**: already a lazy screen; on mount awaits all decks, then
   renders (existing lazy-loading line covers the wait).
5. **Custom decks** stay synchronous (small, localStorage).
6. **Offline/PWA**: chunks cache with the SW after first fetch like the
   lazy screens; `verify:apk`/sw-cache tests updated for new chunk set.

## Invariants / gates

- No sync draw ever reads an unloaded deck silently: `loadDecksForMode`
  awaited at every night-opening entry (Start, resume, Shoot-open,
  Wheel-open, PTP-open). Debug assertion in draw during dev.
- Grade parity: deck-contract + card-fit + tokens + wheel journeys must
  pass unchanged in outcomes (they'll exercise preload paths).
- Measurement target: main chunk < 600 KB; first-paint JS (no lazy
  chunks) < 500 KB. Re-measure cold load on S23 (owner's cellular case).

## Risks

- HeatMatrix async counts pop-in could shift layout on Setup (reserve
  the rail height; counts are numbers inside fixed cells).
- Browse-on-cold-cache waits for 8 chunk fetches (local preview: trivial;
  cellular first visit: visible Loading line already exists).
- `probeKeepPlaying` at landing creation reads draw pool — safe once
  night-start preload invariant holds.

## Sequencing

Design-only this pass. Implementation = its own slice with pre-fire
card: registry + preload hooks, then Browse/HeatMatrix async counts,
battery + deck-contract parity, S23 cold-load measurement.
