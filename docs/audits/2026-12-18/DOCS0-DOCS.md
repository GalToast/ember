# DOCS0-DOCS — docs consolidation report

Ticket Docs0 (#47): consolidate dated docs into docs/audits/ with an index.
Branch: `t/docs0-docs-consolidation-20261218` (from origin/master b54507e). Worktree `C:/tmp/ember-docs0-wt`.
No push; no other worktrees touched.

## Scope honored
- Only `docs/**` changed.
- Never touched: `docs/STATUS.md` content (references updated only), `docs/counts-registry.json`, anything under `docs/audits/2026-12-18/` except this added report.
- No edits outside `docs/` (no root *.md, src, tests, scripts, .github).
- Changes: `git mv` + docs-internal link updates + index + this report. No content deleted.

## Method
1. Listed `docs/*.md` (65 files).
2. Identified dated one-off docs: filename or content includes a date (2026-12-xx / 2026-11-xx) or audit/receipt/report/review marker.
3. Kept in `docs/` root: canonical/current guides (STATUS.md, OPEN-DECISIONS.md, minigames.md, stack-minigame-spec.md, subagent-lane-inventory.md) and any file still referenced by tests/scripts/src/.github/README.md/AGENTS.md (verified with `rg -n "<basename>"`).
4. Moved safe dated docs via `git mv` into `docs/audits/<YYYY-MM-DD>/<original-basename>` (date parsed from filename/content; basename kept).
5. Updated references to moved files inside `docs/` (`rg -n "<basename>" docs`).
6. Created `docs/audits/INDEX.md`.
7. Ran `node scripts/check-status.mjs`.
8. Verified no moved basename is still referenced in tests/scripts/src/.github.

## Moved: 32 dated docs

| Date | File → New path |
|---|---|
| 2026-12-16 | contrast-audit-20261216.md → audits/2026-12-16/ |
| 2026-12-16 | ember-top50-v3-20261216.md → audits/2026-12-16/ |
| 2026-12-16 | gd-multiplayer-psych-20261216.md → audits/2026-12-16/ |
| 2026-12-16 | gd-redesign-verdict-20261216.md → audits/2026-12-16/ |
| 2026-12-16 | live-region-audit-20261216.md → audits/2026-12-16/ |
| 2026-12-16 | long-term-goals-20261216.md → audits/2026-12-16/ |
| 2026-12-16 | reduced-motion-audit-20261216.md → audits/2026-12-16/ |
| 2026-12-16 | roadmap-20261216.md → audits/2026-12-16/ |
| 2026-12-16 | timer-audit-20261216.md → audits/2026-12-16/ |
| 2026-12-15 | deck-text-voice-fix-plan-20261215.md → audits/2026-12-15/ |
| 2026-12-15 | ember-50-improvements-delta-20261215.md → audits/2026-12-15/ |
| 2026-12-15 | ember-50-shittiest-20261215.md → audits/2026-12-15/ |
| 2026-12-15 | ember-top25-leverage-20261215.md → audits/2026-12-15/ |
| 2026-12-15 | ember-top50-improvements-20261215.md → audits/2026-12-15/ |
| 2026-12-15 | ember-top50-leverage-v2-20261215.md → audits/2026-12-15/ |
| 2026-12-15 | ember-ux50-improvements-20261215.md → audits/2026-12-15/ |
| 2026-12-14 | ember-50-shittiest-20261214.md → audits/2026-12-14/ |
| 2026-12-14 | uiux-cardart-receipt-2026-12-14.md → audits/2026-12-14/ |
| 2026-12-13 | ember-top50-leverage-20261213.md → audits/2026-12-13/ |
| 2026-12-13 | uiux-install-card-receipt-2026-12-13.md → audits/2026-12-13/ |
| 2026-12-13 | uiux-install-receipt-2026-12-13.md → audits/2026-12-13/ |
| 2026-12-13 | uiux-roomseat-receipt-2026-12-13.md → audits/2026-12-13/ |
| 2026-12-13 | uiux-safeword-receipt-2026-12-13.md → audits/2026-12-13/ |
| 2026-12-13 | uiux-stayunder-receipt-2026-12-13.md → audits/2026-12-13/ |
| 2026-12-12 | ember-50-shittiest-20261212.md → audits/2026-12-12/ |
| 2026-12-12 | ember-significant-improvements-20-26270.md → audits/2026-12-12/ |
| 2026-12-12 | ui-ux-critique-round5.md → audits/2026-12-12/ |
| 2026-12-12 | uiux-merge-receipt-2026-12-12.md → audits/2026-12-12/ |
| 2026-12-11 | ui-ux-critique-round3.md → audits/2026-12-11/ |
| 2026-12-11 | ui-ux-critique-round4.md → audits/2026-12-11/ |
| 2026-12-10 | ui-ux-critique-round2.md → audits/2026-12-10/ |
| 2026-12-10 | ui-ux-critique-top20.md → audits/2026-12-10/ |

## Kept in docs/ root: 33 md files

Canonical/current guides: STATUS.md, OPEN-DECISIONS.md, minigames.md, stack-minigame-spec.md, subagent-lane-inventory.md.

Still referenced by tests/scripts/src/.github/README.md/AGENTS.md (therefore NOT moved):
- BLUEPRINT.md (src/components/Kept.svelte)
- content-tags.md (src/components/Setup.svelte, README.md, scripts/lint-deck-tags.mjs)
- deck-text-quality-audit-20261215.md (tests/deck-text-quality.test.mjs)
- deploy-store.md (.github/workflows/deploy.yml, README.md)
- ember-next-50-20261212.md (scripts/build-art-registry.mjs)
- games-critique.md (src/lib/minigames/blind-draw.ts)
- games-structure.md (src/lib/minigames/hot-cold.ts, cascade.ts, blind-draw.ts, trade.ts)
- journey-hardening.md (README.md)
- jenga-redesign-20261216.md (src/components/minigames/TowerPull.svelte)
- multiplayer.md (src/lib/net/games/trade-room.ts, tests/net/trade-room.test.mjs)
- realtime-games.md (README.md, src/lib/net/beat.ts)
- rooms-ttl.md (tests/net/rooms-ttl-sweep.test.mjs, scripts/run-unit-tests.mjs)
- seat-recovery.md (src/lib/net/session.ts, tests/net/seat-recovery.test.mjs)
- setup-surface.md (README.md)

Plus non-dated/current docs left in root: STATE-MACHINE-REFACTOR.md, a-life-tone.md, apk-pwa-parity.md,
art-pipeline.md, bundle-slice-b-design.md, content-tags-proposal.md, games-critique-external.md,
games-review-packet.md, rooms-store-ops.md, rooms-store-runbook.md, seat-recovery-answers.md,
seat-recovery-rubric.md, state-ownership.md, worktree-junction-runbook.md.

## Skipped because referenced (kept in root): 3

These are dated but referenced in code/tests/root md, so per the ticket they were NOT moved:
1. `docs/deck-text-quality-audit-20261215.md` — referenced by `tests/deck-text-quality.test.mjs` (lines 3, 92).
2. `docs/ember-next-50-20261212.md` — referenced by `scripts/build-art-registry.mjs` (line 6).
3. `docs/jenga-redesign-20261216.md` — referenced by `src/components/minigames/TowerPull.svelte` (line 5).

## Reference updates inside docs/

Updated links that pointed at moved basenames so they resolve from the new `docs/audits/<date>/` locations:
- `docs/STATUS.md`: uiux-cardart-receipt → `docs/audits/2026-12-14/...`; ui-ux-critique-top20 / round2 → `docs/audits/2026-12-10/...`
- `docs/deck-text-quality-audit-20261215.md` (kept): deck-text-voice-fix-plan → `docs/audits/2026-12-15/...`
- Moved files cross-referencing other moved files repointed to relative `../<date>/` paths (same-date links kept as-is).

## Verification commands and results

```
git mv docs/<file> docs/audits/<YYYY-MM-DD>/<file>   (32 files, all OK)
node scripts/check-status.mjs
  ok  head ancestry: 45b66fa is an ancestor of origin/ci/journey-gate
  ok  counts: counts match on 4 field(s)
  check-status: STATUS.md is truthful
rg -n "<moved basename>" tests scripts src .github README.md AGENTS.md  -> no hits (0 moved basenames referenced in code/tests/root md)
rg "docs/<moved basename>" docs/  -> no stale references remain
```

## Result

- Moved: 32 dated docs into docs/audits/<YYYY-MM-DD>/
- Kept in docs/: 33 md files
- Skipped because referenced: 3 (deck-text-quality-audit-20261215, ember-next-50-20261212, jenga-redesign-20261216)
- INDEX: docs/audits/INDEX.md created (table grouped by date newest-first, with note that dated audits are historical and docs/STATUS.md is current)
- This report: docs/audits/2026-12-18/DOCS0-DOCS.md

GOAL: MET — 32 dated docs consolidated into docs/audits/ with index; STATUS.md still truthful; no moved basename referenced in code/tests/root md; ready to commit on branch t/docs0-docs-consolidation-20261218.
