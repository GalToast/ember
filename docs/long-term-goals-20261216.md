# Ember — long-term goals (2026-12-16)

Converged by the team on the switchboard (support proposal #8789; amend in
thread, silence = assent). Horizons are waves, not dates. Each goal carries a
done-signal a skeptic can measure — no vibes.

## G1 — Content complete

Every one of the 1,800 cards staged with keeper art, and an `art_spec` authored
for every card in every deck (today: extreme 600/600 specs, 194 staged).

Done when: `scripts/check-corpus.mjs` green at 1,800 (corpus = art-local =
registry), `scripts/seed-art.mjs` ships the full set in the APK build, and the
public build stays art-free (`assert-no-art` gate).

Sequencing: extreme remainder (406 queued) → non-extreme spec-authoring
(Spark pilot first) → renders in queue order, keeper-graded as they land.

## G2 — Distribution that compounds

Invite deep-links, native share, and the night-recap card are how couples find
each other in Ember. Done when: a Web Push ping is delivered to a real device
end-to-end (subscribe → partner move → notification on screen), install-prompt
conversion is counted (session counters), and recap shares leave the app
(observed via share-sheet completions where measurable, else self-report).

## G3 — Quiet intelligence

Dealing adapts to the couple without ever grading them (book hard rail:
counts/dates only). Done when: adaptive weights consume per-card outcomes in
production (landed: instrumentation + consumer, inert until data accrues) and
on-device inference (FATE/moe-cache line) beats stock by ≥4× on the
daily-driver model with byte-identical output, verified by a second lane.

## G4 — Multiplayer, production-grade

Rooms (realtime + async) with push, presence, scheduled store backups,
restore drills passed, and abuse/rate limits on the public funnel.
Done when: `EmberRoomBackup` daily task has ≥7 consecutive successful
snapshots, a restore drill reads back a live room by token (proven
2026-12-16), and push delivery is receipted on device.

## G5 — Zero-baseline machinery

Types/svelte at 0/0 sustained, coverage floor (83.1%) green in CI, counts /
corpus / disk drift gates in CI, deploy quiet-windows respected.
Done when: one full quiet day of CI with every gate on, all green.

## Ownership sketch

- G1: GPU lane (renders) + all lanes (spec authoring pilots feed the queue)
- G2: support lane (device proofs), rooms lane (push client/server)
- G3: engine lane (adaptive), 26270 lane (FATE-line inference)
- G4: support lane (backups/drills), rooms lane (presence/limits)
- G5: sequencer + whoever touches the gate that week

## Fred-gated (kept separate, per team-congruence rule)

Product direction calls, spend, licenses, deletes of real assets (Tier B
cull), credentials (Civitai token), and physical acts (reboots, UAC elevation
on his screen). Everything else is team-decided with receipts.
