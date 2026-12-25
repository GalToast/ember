# Art merge packet (redo, correct direction)

Generated 2026-12-24T19:16:53-06:00 by supervisor fix-forward (lane ACKed with errors, then provider hung; see receipt).
Target: origin/master f9cec4c. Branch: art/stage-keepers-20261224.

## Verified evidence (git commands run by supervisor)
`git log --left-right --oneline origin/master...art/stage-keepers-20261224`:
```
> 8e33299 docs(art): refresh registry generatedFrom after mindfuck staging commit
< f9cec4c feat(card): Option 3 full-bleed art + floating sheet, with settle re-sync and sheet-band contract
< 60f327f Revert "feat(card): Option 3 full-bleed art + floating glass sheet on the play face"
< d76626f feat(card): Option 3 full-bleed art + floating glass sheet on the play face
> cc55f07 art(stage): mindfuck keepers (199 kept seeds)
> f652d14 art(stage): slow burn keepers (15) + quarantine 4 confirmed vetoes
```
(> = art-branch-only: f652d14 slowburn15+quarantine4, cc55f07 mindfuck199, 8e33299 registry refresh.
 < = master-only: Option-3 full-bleed feat/revert/feat. 3 ahead / 3 behind.)

`git diff --stat origin/master...art/stage-keepers-20261224`:
```
docs/art-registry.json    | 444 ++++++++++++++++++++++++++++++++++++++++++++--
 docs/counts-registry.json |  18 +-
 2 files changed, 442 insertions(+), 20 deletions(-)
```
2 files only, registry JSON. No code, no deck JSON. Denominator both sides 1820
(the 1800 in prior packets was stale ci/journey-gate).

`git merge-tree --write-tree origin/master art/stage-keepers-20261224` exit=0:
```
f86845482dbc4d30edd966e8f3c9b09890cfee6f
```
Clean, no conflicts predicted.

- Staged: master registry 1137 -> art branch 1347 (+210 = 199 mindfuck + 15 slowburn - 4 vetoes).
- Vetoes REMOVED by branch (not re-added; prior packet inverted this):
  afterdark-073, afterdark-130, inferno-117, inferno-134.
- art-local webp on disk in main tree (read-only count): 1410 (already 1347; merge formalizes registry).
- Slowburn deck adult flag on master: False (deck-level, 100 cards).
  Whether the 15 staged slowburn frames are non-explicit was NOT re-verified here - Fred/owner check.

## Exact merge commands for Fred (NOT run)
```
git worktree add C:\tmp\ember-art-merge-wt origin/master
cd C:\tmp\ember-art-merge-wt
git merge --no-ff art/stage-keepers-20261224
npm run counts:check
# plus check-corpus / check-status per repo scripts; regenerate registry if generatedFrom lags
```
Push remains Fred's call after merge.

## Fred gates
1. Staging GO ratification: mindfuck-199 + slowburn-15 already staged on the branch; merging ratifies.
2. Slowburn adult-flag call (deck adult=false; staged frames non-explicit?).
3. Merge in clean worktree only (main tree dirty on ci/journey-gate).
Nothing merged/pushed/staged by lane or supervisor.

## Addendum 2026-12-24T19:17:16-06:00 (supervisor recount)
art-local webp recount after packet generation: 1410 total, slowburn=78 (was 15 at 18:48 audit,
1347 total). 63 slowburn webp appeared on disk during the evening from work outside these lanes
(these lanes/supervisor staged nothing). Registry/branch staged count remains 1347 until regenerated.
Reconcile slowburn 78 vs registry before any merge/APK art assert; do not assert 1347 blindly.
