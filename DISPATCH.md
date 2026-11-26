# Ember explicit-adult slice — dispatch manifest

Worktree: `C:/tmp/ember-adult-20261125` (branch `feat/ember-extreme-adult`, rebased onto shared `e6ff0ce`)
Decisions: `C:/tmp/ember-adult-scope-decision.txt` (superseded in scope), shared board msgs 1794520594080 / 1794520594087 (authoritative: anatomy exempt only for `extreme` + `inferno`).
Shared checkout `C:/Users/HP/repos/ember` stays untouched; no push/sign/device/merge.

## Workers

- `ember-adult-content` — `ocw_b96a11fd-ffb2-40f5-b527-5c1c789703a0`
  - Scope: `CONTENT-GUIDE.md`, `scripts/lint-decks.mjs`, `content/decks/{afterdark,curious,inferno}.json`, report `C:/tmp/ember-adult-content/REPORT.md`.
  - Worker goal was 18+ decks only; corrected by main lane to owner-exempt `inferno` only after shared rebase. afterdark/curious anatomy rewrites reverted; 15 Inferno rewrites retained.
- `ember-adult-motion` — `ocw_155b59a2-bd1f-4b4f-a1b2-9275c9526aff`
  - Scope: `src/components/CardArt.svelte`, new `src/components/AdultMotion.svelte`, new `tests/adult-art.journey.mjs`, report `C:/tmp/ember-adult-motion/REPORT.md`.
  - Goal: stylized adult line-art/animation; no literal pornography; reduced-motion; deterministic; no layout clipping; own preview port 4402; build + focused journey green.

## Main lane

- Reviews both diffs and reruns full gates on merged worktree.
- Adversarial verify before any shared-tree handoff.
- Does not merge into `ci/journey-gate` without owner go.
