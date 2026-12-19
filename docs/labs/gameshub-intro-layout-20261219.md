# GamesHub intro column layout — D1 design lab (2026-12-19)

Companion lab: `docs/labs/gameshub-intro-layout-20261219.html` (self-contained, tabs A/B/C at a 1280×720 stage).

## Current measured state (read from `src/components/GamesHub.svelte`, 2026-12-19)

- `.hub-list` / `.hub-head` / `.hub-thread`: `max-width: 760px`, centered.
- `.rack`: `grid-template-columns: repeat(auto-fill, minmax(140px, 1fr))`, `gap: 10px`.
- `.game` tile padding: `10px 14px`; `.chip-intro`: `11.5px / 1.35`.
- Desktop 1280×720: hub padding `clamp(16px, 3vmin, 32px)` = 21.6px, so ~1237px free; the 760px list binds → **5 columns × 144px tiles → intro text ≈ 116px** (the reported ~114px). Intros wrap to 4–6 lines (Cascade's 108-char intro ≈ 6 lines).
- Mobile 360×780: content 328px → 2 columns × 159px tiles. Fine, per owner.

## Options (all three rendered in the lab with real copy)

- **A — Current.** 760px list, `minmax(140px)`. Baseline; tallest skinny intros.
- **B — Wider tiles, same window.** `minmax(140px → 150px)`, list stays 760px. Desktop: 4 × 182.5px tiles, intro ≈ 154px (+33%), 3–4 lines. Mobile arithmetic unchanged: `floor((328+10)/(150+10)) = 2` columns, same 159px tiles.
- **C — Wider container, desktop-only.** At ≥1100px viewports: list `760px → 1040px` + `minmax(240px)` (header/thread max-width raised to match). Desktop: 4 × 252.5px tiles, intro ≈ 224px (+93%), 2–3 lines. Below 1100px nothing changes. Bolder variant of C: true 2-column card grid at ≥1100px (`repeat(2, 1fr)`, ~500px tiles).

## Trade-offs

| | Intro width @1280 | Intro lines | Diff size | Mobile risk | New breakpoint |
|---|---|---|---|---|---|
| A | ~116px | 4–6 | — | — | — |
| B | ~154px | 3–4 | one CSS value | none (arithmetic) | no |
| C | ~224px | 2–3 | media query + 3 max-widths | none (gated ≥1100px) | yes |

- B keeps the rack grammar and every game visible; costs one column (Games rack grows ~1 row at 720px height).
- C reads best — intros become sentences — but tiles approach card size, the header must widen in lockstep, and it adds a desktop breakpoint the contract/audit must know about.

## Recommendation

**Ship B now; hold C as the owner's escalation if 154px still feels narrow.** B is a single number in `.rack`, provably mobile-neutral, and re-audits trivially. C is a legitimate follow-up but is a design statement (desktop-wide layout), not a tweak — decide it with the owner, not in a quiet CSS patch.

## Implementation footprint (if approved)

- `src/components/GamesHub.svelte` **CSS only**: B = one value in `.rack` (`minmax(150px, 1fr)`); C = a `@media (min-width: 1100px)` block adjusting `.hub-list`, `.hub-head`, `.hub-thread` max-width and `.rack` minmax.
- No JS, no content, no `content/games.json`, no test changes.
- Re-run: contract suite + UI audit (hub selectors `data-testid="games-hub"`, `.rack`, `.game` unchanged) + the tap-target CI check if C's tile padding shifts.
- Lab re-verification: none needed beyond opening the HTML; it is self-contained.