# Inferno soften audit (master)

Generated 2026-12-24T19:16:53-06:00 by supervisor fix-forward (local-Qwen lane died v1 silent / v2 first turn never
returned; see receipt). Packet only - deck JSON NOT edited.

## Recount / correction
- content/decks/inferno.json on origin/master f9cec4c: 200 cards,
  missing soften: 0.
- Prior audit claim "inferno 53/200 missing soften" was from the stale ci/journey-gate tree
  (1800 cards) and does NOT hold on master. Same recount: mindfuck/curious/afterdark also 0 missing.

## Quality audit (heuristic triage, draft rewrites)
- Soften length min 36 / max 186 / avg 77.9 chars; no duplicates.
- Flagged 78 softens for review: by reason {'d': 40, 'b': 19, 'c': 5, 'a': 29} (a=same-intensity act,
  b=very short/vague, c=choice-removing wording, d=long soften on truth/topic/ice),
  by type {'truth': 36, 'challenge': 13, 'dare': 24, 'topic': 5}.
- inferno-soften-rewrites.jsonl: 78 rows with draft proposed_soften.
  WARNING: proposals are template drafts from a script, NOT model/Fred voice pass.
  They mark the queue; each needs a human/model rewrite in house voice before landing.
- Examples flagged:
- inferno-003 (truth, flag d): "Say one filthy thing you've wanted to do to me, in your own words. Plain is perfect; no need for the very filthiest."
- inferno-005 (challenge, flag b): "One blindfolded minute each, hands only."
- inferno-008 (truth, flag d): "Trade one gentle boundary each — something you'd love us to keep off the table — said out loud and honored. Knowing the boundary makes the rest easier to enjoy."
- inferno-009 (truth, flag d): "Say how you'd like to be taken tonight, in a sentence or two — held close, led, taken slow. Keep it to what sounds inviting right now."
- inferno-010 (truth, flag d): "Tell me one warm, filthy compliment you want to hear while we tease — the exact words. I'll keep them ready; you can retire any word anytime."

## Fred gate
Decide whether soften quality pass is worth a voice lane; landing any rewrite is Fred/owner call.
Nothing edited in deck JSON, merged, or pushed.
