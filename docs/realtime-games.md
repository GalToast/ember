# Realtime games: what Cascade and Pulse need

Four games play across two phones today — Signal, Hot & Cold, Trade (all built) and their shared room protocol. Two
cannot follow them: **Cascade** and **Pulse**. This note records why, and the smallest thing that would change it,
so the decision is made once rather than rediscovered.

## Why they cannot be async

The other three are turn-based in disguise. Each round is a decision one person makes alone — set the target, hide
the spot, publish the pick — and the other reads it later. A day between turns changes nothing about the game.

Cascade and Pulse are the opposite: **their tension IS simultaneity.**

- **Cascade** is a matched tap. Both players tap in the same beat, and the beat is short. If one taps on Tuesday and
  the other on Wednesday, the mechanic is not delayed, it is *absent*.
- **Pulse** is a shared rhythm. There is no move; there is a beat you both land in. Async Pulse is a metronome with
  nobody in the room.

The external critics scored these two highest on tension (Cascade 7.8, Pulse 7.0 on that axis) and that is not a
coincidence: it is the same property that makes them undelayable.

## What they actually need

Not a new protocol — the room already supports it. They need **a bounded round-trip** and **an agreed clock**:

| requirement | why | what already exists |
|---|---|---|
| sub-second event propagation | a beat that arrives late is a missed beat | the SSE stream (`GET /room/:code/stream`) pushes on every append |
| a shared clock | both phones must agree when the beat starts | nothing yet — and this is the real gap |
| presence, honestly | if the partner drops, the round must end, not stall | `staleness()` reports silence, but nothing watches a live round |

**The clock is the crux — and its mechanism is now built** (`src/lib/net/beat.ts`, 19 assertions): the round's origin
is the earliest store stamp among its events, so both phones schedule the same instants from data rather than from
their own clocks. `silenceMs` and `beatsOfSilence` report silence and deliberately do not judge it; the abandon-vs-pause
rule below is still the owner's.

**Latency is part of the score, and that is the problem to solve before Pulse.** A tap is stamped by the STORE when it
arrives, not by the hand that made it, so a player on a slower leg of wifi is scored against the network. Two players
on the same router can differ by 40-80 ms, and a rhythm tolerance of 120 ms is then decided partly by the router.
`src/lib/net/beat.ts` now carries the tools: `clockOffset` (one-way estimate, error = the network leg), `toStoreClock`
so a locally-timed tap can be reported in store time, `judgeTap` (signed distance, not just hit/miss), and
`toleranceIsFair` — which refuses a tolerance narrower than twice the measured error, because that game is a network
test wearing a rhythm costume. What is still missing is a round-trip probe: the store does not echo a client timestamp,
so the offset cannot be tightened beyond one leg. **That is a protocol change, and it is the gate on Pulse.**

**The clock is the crux.** Two phones' wall clocks differ by seconds; a beat scheduled on each phone's own
`Date.now()` would drift apart exactly where the game is decided. The fix is to let the STORE own the beat: the
server stamps each event with its own clock, and the round's start time is the first event in that round. Both phones
then schedule against the same origin, with a tolerance.

That is a small change — the store already stamps `at` — and it is why realtime belongs in the same server rather
than a peer-to-peer add-on: **a shared clock is a shared authority.**

## What it does NOT need

- No WebRTC. Audio-grade latency is not required; a 200 ms beat tolerance is generous.
- No new transport. SSE with a reconnect is enough; async is the same stream read later.
- No authority over scoring. Both phones can score locally from a shared event order.

## The decision the owner has to make

Realtime means a round is **abandoned when someone disappears** — there is no polite pause. For a couple that is
the right shape (a missed beat is a joke, not a loss), but it must be a stated rule, not an emergent one:

1. **Abandon on silence** (recommended): if a beat is missed twice, the round ends and says so. Nobody loses
   anything they can see.
2. **Pause on silence**: the round waits for the partner. This makes a dropped connection feel like a stuck app,
   which is the failure mode every async game in this set was built to avoid.

Until that is chosen, Cascade and Pulse stay single-device — which they already are, and which works. The cost of
waiting is zero; the cost of shipping the wrong rule is a game that feels broken the first time a phone sleeps.
