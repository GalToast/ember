/**
 * Gravity Tower — imports the REAL engine (the old suite re-implemented a
 * copy and passed either way while the shipped tower could never topple,
 * stack, or end). Canvas coords: y down, groundY = floor line.
 * Run: node --experimental-strip-types --no-warnings tests/gravity-tower.test.mjs
 */
import { createState, spawnBlock, stepPhysics, hasToppled, towerHeight } from '../src/lib/minigames/gravity-tower.ts';

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => { if (cond) { pass++; console.log('ok   ' + name); } else { fail++; console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); } };
const run = (s, steps) => { for (let i = 0; i < steps; i++) stepPhysics(s, 1 / 60); };

// spawn is above the ground/stack, never below the floor line
{
  const s = createState({ groundY: 340 });
  const b = spawnBlock(s, 'mid');
  ok('spawn above ground', b.y + b.h / 2 < 340, `y=${b.y}`);
  s.blocks.push(b); run(s, 300);
  ok('drop settles resting on ground', b.resting && Math.abs(b.y + b.h / 2 - 340) < 0.6, `y=${b.y} resting=${b.resting}`);
  ok('resting vy is zero (no accumulation)', b.vy === 0, `vy=${b.vy}`);
  ok('single settled block has not toppled', !hasToppled(s));
  const b2 = spawnBlock(s, 'mid');
  ok('second spawn is above the stack', b2.y + b2.h / 2 < b.y - b.h / 2, `y2=${b2.y}`);
  ok('keyboard spawns do not share one x', b2.x !== b.x, `${b.x} vs ${b2.x}`);
}

// aimed stack: 5 drops placed over the centre stack, rest, stay up, height
// grows (fix300 #26: unaimed spawn offsets now topple blind stacks)
{
  const s = createState({ groundY: 340 });
  const kinds = ['light', 'mid', 'heavy', 'mid', 'light'];
  for (const k of kinds) { const b = spawnBlock(s, k); b.x = 300; s.blocks.push(b); run(s, 240); }
  ok('5-high stack all resting', s.blocks.every((b) => b.resting), JSON.stringify(s.blocks.map((b) => [b.id, Math.round(b.y), b.resting])));
  ok('5-high stack has not toppled', !hasToppled(s));
  ok('tower height is the stack height', towerHeight(s) > 100, `h=${towerHeight(s)}`);
  run(s, 1800); // 30s more: resting stack must not ratchet or sink
  ok('stack stable over 30s, vy stays zero', s.blocks.every((b) => b.resting && b.vy === 0) && !hasToppled(s));
}

// COM beyond the support edge topples and ends the game
{
  const s = createState({ groundY: 340 });
  const base = spawnBlock(s, 'mid'); base.x = 300; base.y = 340 - base.h / 2; base.resting = true;
  const top = spawnBlock(s, 'mid'); top.x = 345; top.y = 340 - base.h - top.h / 2; // COM past base edge (325)
  s.blocks.push(base, top);
  let steps = 0;
  while (!hasToppled(s) && steps < 600) { stepPhysics(s, 1 / 60); steps++; }
  ok('offset block topples (game can end)', hasToppled(s), `steps=${steps} top=${JSON.stringify([Math.round(top.x), Math.round(top.y), +top.angleVa.toFixed(2)])}`);
}

// determinism
{
  const build = () => {
    const s = createState({ groundY: 340 });
    for (const k of ['light', 'mid', 'heavy']) { s.blocks.push(spawnBlock(s, k)); run(s, 120); }
    return s.blocks.map((b) => [b.x, b.y, b.angleVa]);
  };
  ok('deterministic', JSON.stringify(build()) === JSON.stringify(build()));
}

// ---- regression: the gust actually moves a resting block (#43) ----
{
  const s = createState({ groundY: 340 });
  const b = spawnBlock(s, 'mid');
  b.x = 300; b.y = 340 - b.h / 2; b.resting = true;
  s.blocks.push(b);
  const x0 = b.x;
  for (let f = 0; f < 39; f++) { b.vx += 140 / 60; stepPhysics(s, 1 / 60); } // 650 ms gust, as the surface feeds it
  for (let f = 0; f < 180; f++) stepPhysics(s, 1 / 60);
  ok('gust slides a resting block a real distance', b.x - x0 > 15, `dx=${(b.x - x0).toFixed(1)}`);
  ok('and it settles resting again, not launched', b.resting && b.vx === 0);
}

console.log(`\ngravity-tower: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
