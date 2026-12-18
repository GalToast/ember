# Timer cleanup audit (support #5, 2026-12-16, gate 6a2c6df)

Every `setTimeout` site in `src/` (25 sites), verified against gate source.
Verdict key: **clean** = clears on re-arm/unmount/effect-cleanup;
**harmless** = fires post-unmount on dead state (Svelte 5 tolerates);
**nit** = cosmetic early-fire on rapid re-arm.

| Site | Verdict | Evidence |
|------|---------|----------|
| `App.svelte` hintTimer (stage hint 6s) | clean | `clearTimeout` before re-arm |
| `App.svelte` endArmTimer (end-night arm 5s) | clean | `requestEnd` guard: armed→cancel (clears); timer fire disarms itself — double-arm unreachable |
| `App.svelte` retiredUndo (6s) | clean | `clearRetiredUndo()` before reassign |
| `Browse.svelte` undoTimer (6s) | harmless | clears on undo/retire + before re-arm; **no `onDestroy` clear** — mute write to `undoRetireId` if unmounted mid-window (nit-level) |
| `Card.svelte` overflow ×2 (0ms) | clean | `$effect` cleanup `clearTimeout` both |
| `Celebration.svelte` revokeObjectURL (2s) | clean | intentional delayed revoke |
| `Privacy.svelte` revokeObjectURL (2s) | clean | intentional delayed revoke |
| `Rooms.svelte` ready/subscribe races (3s) | clean | race timers; reject-only, settle once |
| `Rooms.svelte` shared='' (2.5s) | nit | re-share within 2.5s: first timer clears the NEW `shared` early (cosmetic; link text falls back) — owner: Rooms #3 catches slice |
| `Setup.svelte` prefetch idle (1.5s) | clean | `$effect` cleanup |
| `Shoot.svelte` hitFlash (420ms) | harmless | fire-and-forget visual |
| `TowerPull.svelte` tickSound ×2 (70/150ms) | harmless | fire-and-forget audio blips |
| `haptics.ts` vibrate (18ms) | harmless | fire-and-forget |
| `prefetch.svelte.ts` idle+retry (1200/300ms) | clean | scheduler-owned |
| `recap.ts` revokeObjectURL (4s) | clean | intentional delayed revoke |
| `main.ts` boot.remove (280ms) | clean | one-shot boot splash cleanup |

## Follow-ups (not fixed here — owner lanes)

1. `Browse.svelte`: add `onDestroy(() => clearUndo())` — 1 line, cold file.
2. `Rooms.svelte` shared timer: store handle, clear before re-arm (fold into
   pi-0003's #3 catches slice).

No leaked-timer phantom advances found; #5 done-signal met by this table
(remaining items are cosmetic nits, not correctness leaks).
