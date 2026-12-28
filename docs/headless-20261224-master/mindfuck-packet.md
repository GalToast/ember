# Mindfuck reroll packet (redo, master-based)

Generated 2026-12-24T19:16:53-06:00 by supervisor fix-forward (lane ACKed, then provider hung; see receipt).
Base origin/master f9cec4c. Denominator 1820, staged 1347 (art branch/disk), missing 453.

## Recount evidence
- Source: C:/tmp/reviews/art-fanout-20261224/mindfuck-grades-combined-400.jsonl
- Rows: 400 = KEEP 199 / REGRADE 191 / KILL 10
- "191" is the REGRADE count, not a card (prior lane's 1/10 error).
- Reason keywords in 201 todo rows: {'faceless': 45, 'silhouette': 12, 'text': 29, 'crop': 33, 'hands': 20, 'no couple': 15, 'lettering': 10, 'style': 8, 'abstract': 2}
- KILL-10: mindfuck-174, mindfuck-181, mindfuck-184, mindfuck-190, mindfuck-191, mindfuck-195, mindfuck-196, mindfuck-208, mindfuck-216, mindfuck-262 (concept-level prompt rewrite flagged per row, not reseed-only)

## Deliverable
- mindfuck-reroll-201.jsonl: 201 rows, unique ids 201,
  seeds 21000-21401 (new range, not batch-7 11000-series), 2 frames/card.
- Revised prompts append reason-specific corrections (faces/heads in frame, no text/lettering,
  exactly two people, hands simple) to the batch-7 original prompt.

## Queue math / blockers
- 201 cards x 2 seeds = 402 frames; batch-7 rate ~40s/frame => ~4.4h serial, ~228MB PNGs.
- BLOCKED on GPU hold (Basalt :8080 serving local Qwen). No renders performed.
- Disk: check at launch; floor 8GiB.

## Slowburn borderline (from slowburn-native-regrade, prior audit verified)
- 7 resolved by KEEP seed and staged: 028, 071, 072, 073, 078, 083, 092.
- 6 no KEEP seed, Fred eye or reroll: 019, 053, 077, 081, 093, 094. Plus 038 VETO/VETO = reroll.

## Fred gates
Approve 402-frame queue for when GPU hold lifts; keeper-eye on slowburn 019/053/077/081/093/094.
Nothing rendered/staged/merged/pushed.
