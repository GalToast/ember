# Ember — 50 UI/UX Improvements (2026-12-15)

**Synthesis:** pi-main (main lane). **Method:** four slice workers were dispatched
(nvidia/dots/flint/flint); all four died in the 21:20Z disk-full window (C: hit
3 MB free) before writing memos. This synthesis is therefore written main-lane
from evidence measured the same day: `C:/tmp/audit-ux.md`, `C:/tmp/audit-engine.md`,
`C:/tmp/audit-fontscale.md`, board receipts #8449/#8451/#8484/#8497/#8512/#8518,
device dumps/screenshots, and targeted greps at gate `b280851`. Items marked
**[measure-first]** need a quick measurement before any fix is scoped — they are
honestly flagged rather than dressed as findings.

Severity: 5 = blocks comprehension or excludes users · 1 = polish.
Effort: S hours · M days · L week+. "Landed" items are included only where a
recheck on current build/device is still owed.

## First-night flow (Setup, splash, consent) — items 1–10

1. **Setup nowrap/clamp cluster breaks at font scale 1.3** (sev 4, M).
   Census (`C:/tmp/audit-fontscale.md`): Setup nowrap×4, clamp×5 — highest-risk
   surface (names, deck line, start reason). Fix order per census; device or
   emulated-1.3 verify.
2. **Safeword input inside Setup rails details does not focus on tap** (sev 4, S).
   Device-proven (#8449): the in-rails safeword field neither focuses nor is in
   tab order; only the Start-gate prompt field works. A keyboard/AT user must
   discover the gate path by failing Start first.
3. **Start-disabled reason is silent** (sev 3, S). Start reads tappable while
   names/decks/consent are missing (round-4 #8 partially addressed hierarchy;
   the *reason* still isn't stated inline). One-line reason text under Start.
4. **Consent comprehension for adult decks** (sev 3, S). The 2026-12-14 Tier-1 #4
   leak (adult decks preselected under one checkbox) is fixed; verify the
   consent copy still reads clearly now that selection is explicit-only.
5. **Vibe tiles vs Advanced precedence copy** (sev 3, S). Tiles own selection,
   Advanced edits after; copy states precedence, but first-night users must
   parse two control sets. [measure-first: 5-user hallway check via support lane]
6. **Heat-edge learnability** (sev 3, M). Awake/asleep/off three-state model is
   correct but must be learned from the matrix alone; the eligible-count line
   ("233 of 1800 awake at edge 8") is the teaching surface — strengthen it
   (delta wording when the edge moves: "edge 8: +167 awake vs edge 7").
7. **Resume vs fresh decision weight** (sev 2, S). Ghost-Start de-emphasis
   landed (`b3f84d8`); recheck on device that "Start a new night instead" is
   discoverable without competing with Resume (device frames #8484 era).
8. **Deck-summary line truncation** (sev 2, S). `deckSummary` joins deck names;
   at 1.3 with many decks it wraps/clips (census cluster). Ellipsis + count
   form ("Spark · Closer +3 more").
9. **Install card vs coachmark collision** (sev 2, S). Two one-time cards
   (install prompt, economy coach `cb80f48`) can stack on first night; stagger
   or merge their first-run logic.
10. **320×568 Setup overflow** (sev 2, M). ~46px overage measured in rootcause
    doc §7; smallest-viewport couples lose Start visibility. Fix with the
    census pass (item 1).

## In-night play (card, dock, timer, gestures) — items 11–22

11. **Heat meta wraps over art at font 1.3** (sev 4, S). Device frame #8484:
    "Heat 10 of 10" wraps 3 lines over the art. `552e50d` added nowrap — recheck
    on current build; if still wrapping, the meta needs a single-line contract.
12. **Card body text clips at 1.3 in the scroll region** (sev 4, M). #8484 defect
    2; fit-floor fix `552e50d` (0.54 art floor + pan-y scroll) needs current-build
    device recheck — the trade (scrollable prompt) must still *read* well.
13. **Dock label collision ("Never again" under "Request")** (sev 3, S). #8484
    defect 3 was on a pre-UXv2 APK; dock is now 3-primary + overflow sheet —
    recheck labels at 1.3 on current build (tap-targets journey covers gate).
14. **Swipe discoverability after tip removal** (sev 3, M). Swipe-tip policy
    landed (`774369f`): dock buttons are the only affordance. New users may
    never learn the gesture — or may swipe accidentally. Measure: does the
    first-night coach teach swipe anywhere now?
15. **Timer hairline legibility** (sev 2, S). 201×20px at 83% card width
    (#8478); the mm:ss numerals at 20px height in ember mix — check contrast
    and whether urgent state (≤10s) is perceivable beyond color.
16. **Safeword strip vs prompt competition** (sev 2, S). The strip is always
    present at level ≥7; at 1.3 it participates in the squeeze cluster
    (items 11–12). Visual priority audit with the strip in frame.
17. **Soften discoverability** (sev 3, S). Soften buttons exist only on cards
    with `soften` text; first encounter teaches nothing. One-time hint on first
    soften-card (pattern exists: stage hint `cb80f48`, coachmark).
18. **Scroll-vs-swipe gesture conflict** (sev 3, M). `.textscroll` scrolls
    vertically (pan-y `552e50d`); horizontal swipe starts on the same surface.
    Diagonal-intent misfires are the classic failure — probe with a diagonal
    drag matrix in the card-fit journey style.
19. **Overflow affordance on prompt/speak scroll regions** (sev 2, S). `more`
    class exists; verify the cue is visible at a glance (fade/chevron) not
    just state-correct in DOM.
20. **Card a11y — extend the landed pattern** (sev 2, S). `96d9012` labelled
    the card region; dock buttons were already labelled. Remaining: badge
    ("SPICE BOMB"/"THE LANDING") announcement assert in a11y journey.
21. **Stage/fullscreen hint consistency** (sev 1, S). Stage first-entry hint
    landed (`cb80f48`); swipe/soften lack equivalents (items 14/17) — one
    hint system, not three one-offs.
22. **Deal/fly motion vs reduced-motion** (sev 2, M). Ken Burns + embers honour
    reduced-motion (pinned); the deal flip (0.8s rotateY) and fly-out
    transitions need the same explicit check.

## Secondary surfaces (Browse, hub, rooms, privacy, custom, record) — items 23–32

23. **Browse chip row at font 1.3** (sev 3, S). Census risk #4 (nowrap×3);
    measured OK at 1.0 — recheck at 1.3 before calling safe.
24. **Browse capability vs affordance** (sev 2, M). [measure-first: inventory
    Browse controls (deck tabs, retire, search?) against what the surface
    actually does; deep-link `?q=` exists — is search discoverable in UI?]
25. **Rooms honesty when unhosted** (sev 4, M). Deployed PWA previously fell
    back to loopback silently; funnel is now live (#8505) and LAN-verified
    (#8530) — verify the picker states hosting plainly when the store is
    down, and that `lastError` surfacing (`b5ddbc3`) reaches the UI.
26. **APK cleartext fetch to LAN/funnel stores** (sev 4, M). Device-proven
    failure (#8530): WebView fetch dies on cleartext configs that pass
    manifest checks. Candidates: per-domain networkSecurityConfig,
    androidScheme, CapacitorHttp. Browser PWA path proven — parity is the goal.
27. **GamesHub grammar consistency** (sev 2, M). One-grid picker landed
    (`a6d48e9`); audit the six minigame entries + room entries against it
    (ef1b fan-out 2 W2 shoot centering done; remaining entries unverified).
28. **Minigame entry friction** (sev 2, S). [measure-first: taps-to-game from
    play screen and from setup for each minigame; dead cards?]
29. **Privacy comprehension** (sev 2, S). Labels are pinned by journey; copy
    tone for delete/export/backup still reads as settings-speak. Plain-language
    pass with the a11y asserts kept green.
30. **CustomDeck import feedback** (sev 2, S). Parse failure = "that file did
    not parse" with no detail; skipped-duplicate count exists but reasons
    don't. Surface first-error text.
31. **Keep/retire discoverability** (sev 2, M). [measure-first: where does a
    first-time user learn "Never again" exists? Overflow sheet only (#8493
    era) — likely buried.]
32. **Empty states inventory** (sev 2, M). Kept list empty, custom deck empty,
    search no-results, rooms none — [measure-first: screenshot each; several
    likely render blank containers.]

## Design system & visual language — items 33–42

33. **36 distinct hard-coded hex colors in components** (sev 3, M). Measured
    2026-12-15 (grep over `src/components/*.svelte` + `App.svelte`). Tokenize
    the top offenders; deck tints (`--deck-*`) already show the pattern.
34. **20+ distinct font-size values** (sev 3, M). Measured: 10px→22px plus
    em/rem mixing. Collapse to a 6-step type scale; the card prompt sizes
    (`sizeClass`) are the model to generalize.
35. **Dim-text contrast unmeasured** (sev 3, S) **[measure-first]**. Compute
    WCAG ratios for dim/secondary tokens on card/glass backgrounds; fix any
    < 4.5:1 body-text pairs. (Worker slice died before measuring.)
36. **39 distinct box-shadows** (sev 2, M). Measured. Three-tier elevation
    scale (card / popover / sheet) would retire most.
37. **Motion language partially tokenized** (sev 2, S). `--spring` covers many
    transitions (×4 `all 0.2s var(--spring)`), but durations scatter
    0.15–0.4s + kenburns 12s + deal 0.8s. Name durations: tap/enter/exit/ambient.
38. **Focus-ring language** (sev 2, S). 2px solid ring pinned for dock Next
    (`cb80f48`); extend the pin to chips, sliders, cards' focusables (landed
    `96d9012` regions) so the language is uniform.
39. **Three art treatments, one coherence question** (sev 2, M). Staged art
    (gold frame), procedural `.band` motif, and `AdultMotion` read as three
    products. Decide: is the difference intentional signalling (adult vs not)
    or drift? Document the rule either way.
40. **Glass/backdrop legibility over art** (sev 2, S). `backdrop-filter`
    blur+saturate over staged art edges; check text-over-art zones (pips,
    eyebrow) at device brightness — S23 frames are the evidence base.
41. **Loading-state coherence** (sev 2, M). Lazy deck chunks show `…` counts
    in Browse and zero histograms in HeatMatrix; no skeleton anywhere.
    [measure-first: slow-3G pass over setup→matrix→browse.]
42. **Wide-screen/TV layout** (sev 1, L). Card is `min(92vw, 68vmin)` centered;
    a fullscreen TV button exists. On desktop the letterbox is vast — decide
    if desktop is a supported surface or a preview convenience.

## Platform, device & robustness — items 43–50

43. **Font-scale regression pin** (sev 3, M). Census recommendation #5: an
    emulated-1.3 journey on Setup + play card asserting no-overlap geometry
    (card-art-treatment pin style). Prevents recurrence of #8484 class.
44. **320×568 loss of Start** (sev 3, S). See item 10; journey-pin the
    smallest viewport once fixed.
45. **WebView blue focus outline after taps** (sev 1, S). Noted #8451
    (cosmetic); suppress tap-highlight/focus paint on card surface only,
    keeping keyboard rings (item 38) intact.
46. **Landscape/short-height play** (sev 2, M). `max-height:480px` breakpoints
    ×8 exist; [measure-first: landscape phone frame of a dealt card — does
    the prompt survive, or is portrait assumed?]
47. **HeatMatrix slider is now directly pinned** (sev 1, S). Landed `a7bbd6f`
    (as amended `955b74d`); remaining: pointer-drag landing accuracy on small
    screens was assert-light — tighten when next touched.
48. **Keyboard-only completeness** (sev 2, M). Card advances via dock buttons;
    HeatMatrix via slider keys; Browse/Custom keyboard paths unpinned.
    [measure-first: tab-order walk recording.]
49. **Screenshot protection communication** (sev 1, S). FLAG_SECURE works
    (consent journey asserts availability); Privacy copy should say what it
    does in one line for non-technical partners.
50. **First-frame splash purpose** (sev 2, S). Splash-first boot (2026-12-11)
    gates every launch; re-measure its cost/clarity now that install card +
    coachmark also compete for first-run attention (item 9).

## Recommended first slice (if only one gets done)

**Items 1 + 11 + 12 + 43 as one slice:** the font-scale 1.3 cluster — Setup
census fixes, current-build device recheck of the heat-meta wrap and body
clip, and the emulated-1.3 journey pin. It is the only cluster with
device-proven user impact today, the census already exists, and the pin
prevents the whole class from recurring.

## Provenance & limits

Every item above traces to a same-day measurement, device frame, census, or
landed-commit note cited inline; items 5, 24, 28, 32, 35, 41, 46, 48 are
explicitly **[measure-first]** scoping questions, not findings. The four
dispatched slice workers died in the 21:20Z disk-full window before writing;
their scopes (first-night / in-night / secondary / design-system) were
covered main-lane instead, which is why secondary-surface and design-system
items lean more on grep evidence than the others.
