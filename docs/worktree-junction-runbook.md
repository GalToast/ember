# Worktree junction runbook (support #42, 2026-12-16)

Fresh git worktrees have **no `node_modules`** — builds fail
(`vite: not found`, missing `web-push` for `server/rooms.mjs`, esbuild
missing for bundled unit tests). The standing fix is a directory junction
to the canonical full install. All commands below measured this week.

## Link (once per worktree)

```cmd
mklink /J C:\tmp\<wt>\node_modules C:\Users\HP\repos\ember-deploy1\node_modules
```

From Git Bash: `cmd //c 'mklink /J C:\tmp\<wt>\node_modules C:\Users\HP\repos\ember-deploy1\node_modules'`

`ember-deploy1` is the canonical full install (171 top-level entries,
vite + esbuild + playwright + web-push present). Verify after linking:

```bash
ls C:/tmp/<wt>/node_modules/vite/package.json
```

## Unlink (before worktree removal)

```cmd
rmdir C:\tmp\<wt>\node_modules
```

`rmdir` on a junction removes the **link only** — target contents are
untouched (verified: deploy1 intact after every removal this week).
Git Bash note: plain `rmdir node_modules` says "Not a directory" on
junctions — use the `cmd` form.

## ⚠️ Never recursive-delete through a junction

`rm -rf` / rimraf that **traverses** a junction deletes the TARGET's
contents. This class caused the 2026-12-15 junction incident (corpus
wipe, #8691): corpus now exists in `C:/tmp/corpus-backup.tar.gz` mirrored
on the OnePlus (`/storage/emulated/0/corpus-backup.tar.gz`, md5-verified).
Rules:

1. Unlink the junction first (above), then delete the worktree.
2. `git worktree remove --force` before unlinking may follow the link —
   unlink first, always.
3. **Commit before `worktree remove --force`** — untracked files die with
   the tree (lost a journey file this way on 2026-12-16; recovered by
   rewrite from context, not by git).

## Port discipline (companion trap)

Preview/store servers on shared ports serve OTHER lanes' builds silently
(measured 2026-12-16: :4173 owned by another lane → loopback transport,
journey failures that looked like app bugs). Rules landed in
`docs/subagent-lane-inventory.md` §26 (claim + hash-verify served chunk +
exact-PID kill). Always verify the served chunk name matches your build
(`curl -s localhost:<port>/ | grep -oE 'index-[A-Za-z0-9_-]+\.js'`).
