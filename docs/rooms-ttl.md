# Rooms TTL semantics (support #7, 2026-12-16)

The room store (`server/rooms.mjs`) expires rooms after **30 days**
(`ROOM_TTL_MS`, env-overridable). Pinned by `tests/net/rooms-ttl-sweep.test.mjs`.

## What "stale" means

- **Played rooms** (non-empty log): staleness measured from the **last log
  entry's `at`** timestamp.
- **Empty-log rooms** (created, never played): staleness measured from the
  **file mtime**.
- At boot, `loadAll()` **deletes** expired files (boot sweep), so the store
  directory does not grow without bound. Corrupt files are skipped, never
  fatal to boot.

## Restore interaction (the silent-drop case)

Restoring a backup snapshot (copy `*.json` back, restart):

- Logged rooms expire by **last-move time**, regardless of restore date —
  restoring a 40-day-old backup silently drops every room played >30d ago.
  This is correct TTL behavior, but it reads as data loss if unpinned.
- Empty-log rooms expire by **mtime**: a plain `cp` refreshes mtime, so
  restored never-played rooms gain a fresh 30 days. `cp -p` (preserve
  times) keeps their original expiry.

Recommendation: restore with `cp -p` when the snapshot's ages should be
preserved (`scripts/backup-room-store.mjs` snapshots carry per-file
manifests with sizes/sha256; mtimes are the copy's, not the manifest's).

## User-visible behavior

Expired rooms vanish from the hub list with no tombstone (support #28
tracks an "expired/finished" state as separate UX work). The store-side
contract pinned here is only about files + boot behavior.
