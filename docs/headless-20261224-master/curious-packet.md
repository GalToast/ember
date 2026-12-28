# Curious prompt authoring packet (150)

Generated 2026-12-24T19:16:53-06:00 by supervisor fix-forward (lane died v1 429, v2 provider hang, no ACK; see receipt).
Base origin/master f9cec4c.

## Counts evidence
- Deck: 150 cards (content/decks/curious.json on master), adult=True
- Batch-7 frames on disk: 24 cards rendered (curious-001..024, C:/tmp/art-render/batch-7-curious)
- Missing frames: 126 cards (025..150); staged curious webp: 0
- Denominator context: 1820 total, 1347 staged, 453 missing overall.

## Deliverable
- curious-prompts-150.jsonl: 150 rows, unique ids 150.
  Scene derived from each card's art_spec composition (SVG/animation instructions stripped),
  house tail matched to batch-7 style, faces-in-frame + no-lettering constraints added.
  Rendered cards keep original seeds; missing cards get new seed range 22000+.
- Prompts are drafts for Fred/owner review before any render (explicitness per card level).

## Queue math / blockers
- Missing 126 x 2 seeds = 252 frames, ~40s/frame => ~2.8h serial.
- BLOCKED on GPU hold (Basalt). No renders performed.

## Fred gates
Approve prompt set + render queue when GPU frees; grading of batch-7 001-024 keepers still owed.
Nothing rendered/staged/merged/pushed.
