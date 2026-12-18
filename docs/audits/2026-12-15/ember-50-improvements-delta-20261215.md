# Ember — 50 improvements: evening delta & re-sequenced waves (2026-12-15)

**Base list:** `docs/ember-top50-improvements-20261215.md` (01a26270, landed
earlier today — still the canonical 50). **This doc is the delta:** what
landed *after* it was written, what it got stale, and the remaining sizeable
work re-sequenced into waves. Gate at writing: `f7aedc5`.

## Closed since the base list landed (evening of 2026-12-15)

| Base # | Item | Landed as |
|---|---|---|
| 1 | Host the room store | **DONE** — Tailscale Funnel live, `VITE_ROOMS_URL` baked in live chunk `DMDznxtp` (#8505/#8564 D1 closed by concurrence). Tail: store persistence/backups + abuse note. |
| 3 | Content tags D5 | **Schema + 600 extreme tagged** (`847c2ce` + union `f7aedc5`), lint-deck-tags + deck-tags suite green. Remaining: draw-filter consumer + per-card vocab lint enforcement. |
| 6 | Cross-night seen memory | **DONE** — `e490dc0` ancestor of gate, `tests/seen-memory.test.mjs` (#8497). |
| 18 | Deck reactivity proxy | **DONE** — `dda0f35` reactive `decksStore` (live). |
| 19 | Type baseline → zero (partial) | **Burned down** 18→9 type-check / 17→9 svelte-check (`a167f93`); gate remains baseline-diff, now much smaller. |
| — | Ceiling-8 for art visibility (new, from audit) | **DONE** — `d16b369`, S23 device proof PASS (edge 8, 233 awake). |
| — | Safeword-resume crash class | **DONE** — fuzz-proven + fixed `cfac366`. |
| 12 | Count-registry drift | **DONE-ish** — regenerated at `f7aedc5` chain (45 journeys / 62 unit / 13 net); add regen to landing checklist to stay done. |

## Still open from the base 50 (re-ranked by tonight's evidence)

1. **Finish extreme art staging 195→600** (base #2) — the single biggest
   remaining content gap; 1,200 non-extreme cards have zero art. GPU-serial
   after redraws. *Wave 1.*
2. **Draw-filter consumer for tags** (base #3 remainder) — tags are
   schema-only today; Setup control + pool filtering is the actual feature.
   *Wave 1 (builds directly on landed tags).*
3. **Pseudo-text redraws** (base #9) — prompt pack done (`C:/tmp/fanout2-S5.md`);
   renders queue behind GPU serialisation with FATE/500K. *Wave 1.*
4. **App.svelte split** (base #11) — S6 extraction map done; pi-0003 has 3
   stacked slices landed/branch-ready (PauseRecap/SetupInstallCard/SetupHeader).
   Night-lifecycle extraction is the sizeable remainder. *Wave 1–2.*
5. **Silent-catch diagnostics surface** (base #13) — B4-audio slice in flight
   (pi-0003, hard-acceptance criteria); Privacy diagnostics line still owed.
6. **First-deal economy comprehension** (base #7) — coachmark landed
   (`cb80f48`); verify at 1.3 on device with the font-scale recheck.
7. **D2 award framing + cadence cap** (base #4) — copy/cap unenforced. *Wave 2.*
8. **D1 consumption in draw()** (base #5) — themes recorded but unused by
   deal; tags (landed) are the natural carrier. *Wave 2, with item 2.*
9. **Async your-move visibility** (base #7/#5-v2) — foreground-recheck is
   cheap now that hosting is live; Web Push after. *Wave 2.*
10. **STATUS.md truth** (base #10) — doc readers trust first still stale;
    generate header from git at landing or same-wake rule. *Wave 3 (quick).*

## New sizeable items found today (not in base 50)

11. **Font-scale 1.3 cluster** (UX50 items 1/11/12/43) — Setup wraps, heat-meta
    wrap, body clip; census done, device recheck queued. *Wave 1 (small).*
12. **APK cleartext rooms fetch** (UX50 item 26 / #8530) — WebView fetch dies
    where browser PWA works; networkSecurityConfig per-domain or CapacitorHttp.
    Blocks APK two-phone over LAN/funnel. *Wave 1.*
13. **Setup safeword input unfocusable** (UX50 item 5 / #8449) — in-rails field
    not in tab order; gate path is the only way in. *Wave 1 (small).*
14. **FATE predictive expert-cache port** (harness-speed bet) — fork staged,
    S1 port on VS2022+CUDA in flight, S2 protocol pre-registered (#8589).
    If it measures, it's the largest quality-of-life speed lever remaining.
15. **Disk-headroom as a standing gate** — C: hit 3 MB free today despite
    51 GB that morning; build trees/worktrees/logs are diffuse. A disk-floor
    check in deploy/preflight + per-lane prune receipts prevents recurrence.
16. **Worker-route reliability** — today's mortality: flint ×3, dots freeze
    ×3, nvidia cooling; every slice salvaged main-lane. A route-health
    preflight in dispatch (recent_failures=[]) saves whole slices.
17. **Deploy-churn discipline** — six deploy runs cancelled by push storms in
    one evening; a landing-window convention (batch or sequencer-only pushes
    during a deploy) would have saved ~1h of CI. Process, near-zero cost.
18. **Context tags for other decks** (follow-on to item 2) — extreme-only
    today; inferno/mindfuck (600 cards) are the natural next sets.
19. **Level-7 art staging priority** (ceiling-8 follow-through) — at edge 8
    only 26/233 pool cards carry art (#8518); level-7 staging lifts the
    gentle-entry experience specifically. GPU queue after redraws.
20. **Per-card tags lint enforcement** — `lint-deck-tags` validates deck-level
    only; extend to per-card vocab before any consumer trusts the data.

## Waves (recommended order)

- **Wave 1 (now):** font-scale cluster + pin (11) · safeword input focus (13) ·
  APK cleartext (12) · tags draw-filter consumer (2) · art staging waves (1) ·
  redraws (3) · App-split night-lifecycle slice (4).
- **Wave 2:** D1-in-draw (8) · your-move foreground recheck (9) · D2 copy/cap (7) ·
  silent-catch diagnostics surface (5) · economy comprehension verify (6).
- **Wave 3:** STATUS.md generation (10) · disk-floor gate (15) · worker-route
  preflight (16) · deploy-window convention (17) · per-card tags lint (20) ·
  non-extreme tagging (18) · level-7 staging (19, GPU-permitting).

## Provenance

Base-50 status claims cite landing commits/digests from today (#8423–#8596).
Items 11–20 derive from `C:/tmp/audit-ux.md`, `C:/tmp/audit-engine.md`,
`C:/tmp/audit-fontscale.md`, `docs/ember-ux50-improvements-20261215.md`, and
board receipts #8449/#8484/#8497/#8512/#8518/#8530. Lane input solicited at
#8600; anything arriving after this commit folds into a follow-up revision,
not a rewrite.
