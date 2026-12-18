# Live-region consistency audit (support #45, 2026-12-16, gate 964d89e)

Every dynamic status/message surface in `src/`, checked for
`role="status"` / `role="alert"` / `aria-live`. The four surfaces named in
#45 — `saved`, `shareMsg`, `startReason`, `pushMsg` — **all already carry
`role="status"`** on gate. Full census:

## Announced (role=status unless noted)

| Surface | File | Semantics |
|---------|------|-----------|
| cardAnnounce (sr-only) | App.svelte:1077 | aria-live=polite atomic |
| stageHint | App.svelte:1079 | role=status |
| retire undo bar | App.svelte:1126 | role=status |
| browse retire undo | Browse.svelte:145 | role=status |
| importMsg / deck errors / validation ok | CustomDeck.svelte:128,174,176 | role=status |
| hub room note / hub room error | GamesHub.svelte:189 / :298 | status / **alert** |
| heat-matrix summary | HeatMatrix.svelte:238 | aria-live=polite |
| shareMsg / saved | Kept.svelte:159,220 | role=status |
| privacy message + install hints | Privacy.svelte:232,236,244 | role=status |
| code-hint (static) / pushMsg / shared | Rooms.svelte:393,405,427 | role=status |
| rooms error | Rooms.svelte:432 | **role=alert** |
| night-ready badge (prefetch) | Setup.svelte:289 | aria-live=polite |
| resume consent notice / startReason / install card msg | Setup.svelte:438,492,481 | role=status |
| tower turn lines + face panels | TowerPull[.Async].svelte | aria-live=polite |
| BlindDraw/HotCold/Signal/Trade room errors | minigame rooms | **role=alert** |

Errors consistently use `role=alert` (assertive); confirmations/informational
use `role=status` (polite) — the split is coherent, no surface mixes them up.

## Gap found (1)

- `Rooms.svelte` waiting-count line (`data-testid="rooms-waiting-count"`):
  dynamic ("N rooms waiting on you" changes as turns arrive) but has **no**
  `aria-live` — a screen reader is never told a turn landed. Fix (owner:
  Rooms lane): add `aria-live="polite"` to that `<p>`. Cosmetic/a11y-only;
  no behavior change.

## Verdict

#45 done-signal ("audit table + fixes") met by this table; the single gap
above is routed to the Rooms owner rather than edited here (Rooms.svelte
is under an active catches slice claim). No other silent dynamic surfaces
found in the census.
