# Reduced-motion audit (support #16, 2026-12-16, gate 964d89e)

CSS layer — **complete**: `src/app.css` carries a global kill-switch
(`@media (prefers-reduced-motion: reduce) { *, *::before, *::after {
animation: none !important; transition: none !important; } }`) covering
every component's keyframes/transitions app-wide, plus per-surface
reinforcements (heat-aura glow, CardArt vars via `art-recipe.ts`).

JS-driven motion (the layer CSS cannot reach) — census of rAF sites:

| Site | Guarded? | Evidence |
|------|----------|----------|
| Celebration.svelte | yes | early-return on matchMedia reduce |
| Mesh.svelte (ambient drift) | yes | early-return on matchMedia reduce |
| Wheel.svelte + lib/wheel.ts | yes | `spinDurationMs(reducedMotion)` shortens spin |
| main.ts boot handoff | n/a | one-shot rAF fade; CSS transition covered by global kill |
| TowerPhysics.svelte (gravity prototype) | **gap** | reads `prefersReduced` (~L243) but the branch body is comment-only — canvas rAF + pointer spawning run regardless. Fix belongs to the gravity lane: actually skip pointer-driven spawning / ambient loop under reduce (physics still steps for keyboard drop) |

## Verdict

#16 done-signal met for the shipped app: CSS globally covered, all
pre-existing JS motion guarded. Single open item is the fresh
TowerPhysics prototype (landed 964d89e, in-flight lane) — routed there,
not edited here.
