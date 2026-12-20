# Motion thresholds

The measured numbers behind Ember's motion, where each lives, and the fallback that covers all of them.
Last verified against the tree: 2026-12-20.

## The universal fallback (covers everything)

`src/app.css:225`:

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
  :root { --motion-fast: 0ms; --motion-med: 0ms; --motion-glow: 0ms; --motion-flash: 0ms; --motion-summit: 0ms; }
}
```

Every animation and transition in the app stops under reduced motion because of this rule, not because each
component remembered to guard itself. Component-level guards are belt-and-braces; `tests/motion-thresholds.test.mjs`
fails if this global rule disappears.

## Tokens (one place)

`src/app.css:61`:

| token | value | used by |
|---|---|---|
| `--motion-fast` | 120ms | Stack fill, tap feedback |
| `--motion-med` | 200ms | general UI motion |
| `--motion-glow` | 60ms | Blind Draw warmth glow |
| `--motion-flash` | 400ms | Blind Draw glimpse flash (JS constant, see below) |
| `--motion-summit` | 650ms | Tower Pull summit pulse |

## Named numbers

| motion | value | source |
|---|---|---|
| Blind Draw glimpse flash | **400 ms** (`GLIMPSE_MS`) | `src/lib/minigames/blind-draw.ts:56` |
| Blind Draw warmth glow | **60 ms** linear | `src/components/minigames/BlindDraw.svelte` `.warmth` (local reduce guard follows it) |
| Tower Pull summit pulse | **650 ms** ease-out | `src/components/minigames/TowerPull.svelte` `.tower-wrap.summit .tower` |
| Cascade beat window | **650 ms** window, 40 ms tick | `src/components/minigames/Cascade.svelte:61` (comment) |

Why these: the glimpse flash is a memory aid - long enough to read a stroke, short enough that it is a
glimpse; the warmth glow is a continuous indicator (60 ms keeps it smooth without lag); the summit pulse is
a one-shot celebration, not a loop.
