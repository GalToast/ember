# Landing preflight

A push to `master` deploys Ember, and the deploy gate re-measures the committed
truth. The preflight hook catches that drift locally in seconds instead of
after a full CI round trip.

## Install (once per clone; shared by all worktrees)

```sh
npm run hooks:install
```

That sets `core.hooksPath=scripts/git-hooks`. The hook is
`scripts/git-hooks/pre-push`.

## What it checks on a clean tree

| check | command | why |
|---|---|---|
| counts registry | `node scripts/count-registry.mjs --check` | test/deck counts must match the committed registry |
| STATUS truth | `node scripts/check-status.mjs` | markers and prose must match the registry |
| unit list | `node scripts/run-unit-tests.mjs --check` | every `tests/*.test.mjs` must be listed (no orphans) |
| whitespace | `git -c core.whitespace=cr-at-eol diff --check origin/master..HEAD` | rejects real trailing whitespace, tolerates CRLF |

A dirty tree is skipped with a notice: in-flight files are not part of the push.
Any check that ERRORS blocks the push (fail closed) - a missing tool must not
read as green.

## Recovery

```sh
npm run counts          # regenerate docs/counts-registry.json
# update docs/STATUS.md markers/prose to the printed counts, then
git add -A && git commit -m "docs(counts): regenerate"
```
