# D0 — devex scripts + rooms .ts import fix (2026-12-18)
Branch t/d0-devex-20261218 (merge commit c5ef58b). Worker report was not written to a file; facts
below are from the branch diff:
- `scripts/disk-guard.mjs` (prebuild free-disk gate), `scripts/check-worker-hygiene.mjs`
  (root-md/EOL churn gate), `scripts/journey-one.mjs` (`npm run journey -- <name|path>`),
  `scripts/release-notes.mjs`, `scripts/roster-refresh.mjs`, `scripts/worktree-prune.mjs`.
- `package.json` script wiring for the above (dedup fix c5ef58b; C0/P0 additions merged in landing).
- `server/rooms.mjs` + `tests/room-store-backup.test.mjs` import path fix so plain `node` runs
  `.ts` route/session files (tested: ROOM-STORE-BACKUP ALL PASS).
- Landing verification: all new scripts present; `roster:check` ok; `check:hygiene` ok.
