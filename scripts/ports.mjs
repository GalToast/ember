// Canonical QA ports — the single registry every runner imports (v3 #30).
//
// Why: preview/store ports were copy-pasted literals across 50+ files with no
// owner; a stale preview on the shared :4173 grades journeys against the wrong
// build (the foreign-preview trap rooms-qa/run-journeys already guard against).
// Isolation ports are legitimate (a suite needing its own preview+build) — they
// are registered here with their owning suite instead of being banned.
//
//   PREVIEW_PORT  4173  shared preview convention (CI, runners, most journeys)
//   STORE_PORT    8891  rooms store (server/rooms.mjs default)
//   GATED_PORT    4179  run-journeys-gated's private preview (EMBER_JOURNEY_PORT)
//   SHOOT_PORT    4180  shoot-setup's private preview (EMBER_JOURNEY_PORT)
//
// tests/ports-discipline.test.mjs fails on any env-BASE fallback port that is
// neither PREVIEW_PORT nor a registered isolation port below.

function port(name, value, dflt) {
  const n = Number(value ?? dflt);
  if (!Number.isInteger(n) || n < 1 || n > 65535) {
    throw new Error(`ports.mjs: ${name}=${JSON.stringify(value)} is not a port in 1..65535`);
  }
  return n;
}
export const PREVIEW_PORT = port('PREVIEW_PORT', process.env.PREVIEW_PORT, 4173);
export const STORE_PORT = port('ROOM_PORT', process.env.ROOM_PORT, 8891);
// Gated and shoot once shared EMBER_JOURNEY_PORT, so setting it made the two
// "private" previews collide on one port and grade each other's build.
export const GATED_PORT = port('EMBER_GATED_PORT', process.env.EMBER_GATED_PORT ?? process.env.EMBER_JOURNEY_PORT, 4179);
export const SHOOT_PORT = port('EMBER_SHOOT_PORT', process.env.EMBER_SHOOT_PORT, 4180);
{
  const canonical = { PREVIEW_PORT, STORE_PORT, GATED_PORT, SHOOT_PORT };
  const seen = new Map();
  for (const [name, p] of Object.entries(canonical)) {
    if (seen.has(p)) throw new Error(`ports.mjs: ${name} and ${seen.get(p)} both resolve to :${p} — canonical ports must be distinct`);
    seen.set(p, name);
  }
}

/** suite file -> its isolation preview port (measured 2026-12-16). */
export const ISOLATION_PORTS = {
  'tests/adult-art.journey.mjs': 4402,
  'tests/fontscale.journey.mjs': 4194,
  'tests/fontscale13.journey.mjs': 4183,
  'tests/heatmatrix.journey.mjs': 4198,
  'tests/vibe-strip.journey.mjs': 4188,
  'tests/recap-share.journey.mjs': 4186,
  'tests/safeword-focus.journey.mjs': 4184,
  'tests/safeword-rails.journey.mjs': 4192,
  'tests/smallview.journey.mjs': 4191,
  'tests/dialog-focus.journey.mjs': 4181,
  'tests/fontscale13-small.journey.mjs': 4181,
  'tests/minigame-audit.mjs': 4237,
  'tests/minigame-keyboard.journey.mjs': 4237,
  'tests/shelf.journey.mjs': 5225,
  'tests/tower-async.journey.mjs': 5221,
  'tests/tower-physics.journey.mjs': 5223,
  'tests/tower-rooms.journey.mjs': 5223,
  'tests/tower-solo.journey.mjs': 5221,
  'tests/visual-snapshots/run.journey.mjs': 4246,
  'scripts/measure-first-card.mjs': 4239,
};

export const previewBase = () => process.env.BASE ?? `http://127.0.0.1:${PREVIEW_PORT}`;
export const storeUrl = () => process.env.ROOMS_URL ?? `http://127.0.0.1:${STORE_PORT}`;
