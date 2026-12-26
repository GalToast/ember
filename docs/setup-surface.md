# The setup surface: one screen, no scroll

This is the contract for `src/components/Setup.svelte` and `src/components/HeatMatrix.svelte`.
It exists because the screen was rebuilt three times in one night and two of those rebuilds were wrong in
ways a screenshot could not show. Read this before touching the layout.

## The rule

**The setup screen fits one screen at every supported viewport.** Not "most of it", not "with a small
scroll" — one screen:

| viewport | wrap content | viewport | over |
|---|---|---|---|
| 360×780 (phone) | 746 px | 746 px | 0 |
| 320×568 (small) | 534 px | 534 px | 0 |
| 780×360 (landscape) | fits, two columns | 360 px | 0 |

It is enforced, not aspired to. `tests/tap-targets.journey.mjs` asserts, per viewport:

```
the setup screen fits without vertical scroll   (wrap.scrollHeight - wrap.clientHeight <= 2)
Start is on the first screen                   (start.bottom <= innerHeight)
```

A budget written in a commit message is a claim about a moment; a budget in a gate is a property of the
build.

## What is on the surface, and why each thing is there

1. **Names** — two fields with the ember thread between them. The only thing that must be typed.
2. **Vibes** — a horizontal snap strip of five tiles (`Chill`, `Mixup`, `Heat`, `Inferno`, `Extreme`).
   Swiping is a thumb gesture; the 2×2 grid it replaced cost 215 px of a 746 px screen.
3. **The edge** — `HeatMatrix` in `compact` mode: one line of numbers, a 44 px rail with a ten-bar
   histogram behind it, and one strip of deck chips. The rail is the ONLY control that sets the heat
   ceiling.
4. **The CTA** — reason line ABOVE the button (UX-1), then `18+` chip and `Start the night` on one row.
5. **Safety line** — reference text, shown only at ≥661 px height.
6. **Secondary nav** — `Play a game`, `Browse decks`, `Pass the phone`, `Write a card`, `Privacy`, `Plant a
   wish`. Navigation, not selection: quiet text + icon, no capsule.

## Why the budget holds: every pixel removed was a duplicate

The screen was 1137 px tall. Nothing was made smaller to fix it — duplicated controls were removed:

| removed | why it was duplicate |
|---|---|
| `Advanced` toggle + panel | the panel's only job was revealing the matrix, which can just be there |
| `heat-ceiling` `<select>` | a second control for the value the rail sets |
| 2×2 vibe grid (215 px) | the same five choices, three times the height |
| matrix 7×10 grid as default (431 px) | the same information as the rail histogram + chips, at 2.4× the height. `HeatMatrix compact={false}` still renders it |
| stacked resume + "start fresh" (110 px) | same two controls, one line |
| onboarding line when a night is resumable | it is read once, and the night already exists |

## Rejected designs, with the reason — do not re-litigate these without new evidence

**Proportional deck legend.** Width-proportional segments (each deck's share of the 1,400). Better as
*composition* — Extreme reads as six times Spark with no number — and worse as a *control*: at 34 px of
segment `Slow Burn` wraps to two lines and overflows its block, `After Dark` spills, and unlabeled colour
blocks are guesswork to tap. **Labels need the equal widths the chips already have.** Prototype kept at
`C:/tmp/ember-deck-legend.html` with both states side by side.

**Pills as the only shape.** The capsule was not the problem; the *shared* capsule was. When deck chips and
the nav row are both capsules, nothing on the screen is differentiated and the result reads as low effort.
The fix was semantic, not decorative: decks got a stack glyph (one hairline band per 100 cards, min 3, max
6) and navigation lost its capsule.

**A bottom sheet holding the matrix.** It removed the scroll but added a modal for something that could
simply live on the page, and it hid the edge behind a tap.

## Traps that cost real time — each one produced a plausible-looking wrong result

1. **Source order beats intent.** A `@media` block placed *before* the rules it overrides does nothing at
   equal specificity. The short-screen rules and the nav override both had to be **appended last**.
2. **A `<summary>` is a control.** Slimming it to 18 px to buy space tripped `tap-targets` immediately; the
   44 px floor is not negotiable, so the space has to come out of decoration.
3. **Percentage offsets resolve against the padding box.** Positioning the handle/ticks by percentage
   inside a rail with `padding-left: 82px` shifted them a full column. Fix: an inner box that starts where
   the cells start.
4. **The pointer maths used the outer box.** `levelAt()` divided by the outer rail rect (label column
   included) while the visible track starts after it — a tap at the visible start selected level **3** on a
   360 px phone. Fixed by measuring `.mx-rail-inner`; regression asserted at 360 and 320 in
   `tests/setup-item1.journey.mjs`.
5. **A flex parent shrinks a wide child to min-content.** The chip strip is ~700 px of content; inside
   `.wrap` (a flex row) the whole matrix started at x = −170, off-screen, unclickable. Fix: `min-width: 0`
   on the wrapper.
6. **`hidden` loses to a class rule.** `.rails[hidden]` stayed visible because `.rails { display: flex }`
   outranks the attribute selector. Visibility is driven by the media query instead.
7. **`vite preview` serves from disk**, so served-vs-dist never differs — provenance is the check that
   matters (`scripts/preview.mjs`, `dist/.build-info.json`).

## The deck-selection decision (2026-11-29, team vote)

**Decided: R1 — the vibes are the only selection mechanism on this surface.**

| | |
|---|---|
| voters | `pi-main`, `pi-0037` (unanimous) |
| falsifier | repeated *instrumented* evidence that couples override vibe-selected decks ("Mixup minus Curious") — not a single anecdote; that would reopen fine control behind a link, or flip the vote to R3 |
| negative result | neither lane has seen an independent deck change in any log, playtest note or board evidence reviewed |
| rejected | **R2** (illustrated marks add craft but keep the second selector) · **R3** (read-only composition bar costs ~52 px, and on an exact budget it would be paid for by the safety line) |

**Implementation:** `HeatMatrix` takes `decksCollapsed` — the seven chips move behind one 44 px disclosure
(`decks · 5 of 7 on ▾`). Every chip keeps its testid and handler, so fine control survives *behind a link*
rather than being deleted. The bare screen stops showing a second row of selectable shapes, which is what
made the chips read as low-effort next to the vibe tiles.

**Status:** LANDED on origin/master — `decksCollapsed` is present in `HeatMatrix.svelte:31,52,261` and passed by `Setup.svelte:261` (verified in the `54bd5d1` checkout); R1 patch `C:/tmp/ember-r1.patch` was the prep artifact. The relationship to ITEM-1 is **CONTESTED**: the primary task
text (owner message `1794520593112`) is unavailable on this box, so the dated `Setup.svelte` comment and
this retrospective doc must not be used to claim a settled owner ruling either way. R1 keeps fine control
reachable behind one disclosure; a future primary source decides whether that restores or reverses ITEM-1.
The RAM window has closed. Expected effect when landed: the budget *gains* ~44 px of slack
(746/746 → ~702/746 at 360×780), to be measured, not assumed.

## Anatomy vocabulary

## Where the numbers live

- `src/lib/heat-matrix.ts` — `buildMatrix()`: awake / asleep / off per deck, per level, plus totals and a
  screen-reader sentence. Pure, so it is tested without a DOM (`tests/heat-matrix.test.mjs`, 26
  assertions against the real deck files).
- `HeatMatrix.svelte` `compact` mode — the surface described above; `compact={false}` is the full grid.
- `tests/setup-item1.journey.mjs` — slider role/aria/keyboard, pointer mapping at 360 and 320, the
  one-screen budget, and the deck-override flow.
- `tests/tap-targets.journey.mjs` — 44 px floors and the vertical budget, at three viewports.
