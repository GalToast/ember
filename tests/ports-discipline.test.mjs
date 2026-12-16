/**
 * Port discipline (v3 #30) — canonical preview/store ports live in
 * scripts/ports.mjs; every env-BASE fallback in tests/+scripts/ must be the
 * canonical preview port or a registered isolation port with an owning suite.
 * Run: node tests/ports-discipline.test.mjs
 */
import { readFileSync, readdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PREVIEW_PORT, ISOLATION_PORTS } from '../scripts/ports.mjs';

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

const FALLBACK = /process\.env\.BASE\s*\|\|\s*'http:\/\/127\.0\.0\.1:(\d+)'/g;
const fallbackPorts = (src) => [...src.matchAll(FALLBACK)].map((m) => Number(m[1]));
const registered = new Set([PREVIEW_PORT, ...Object.values(ISOLATION_PORTS)]);

function scanTree(root, excludeSelf = false) {
  const offenders = [];
  const selfName = 'ports-discipline.test.mjs';
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (excludeSelf && e.name === selfName) continue; // own mutation fixture literal
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.mjs')) {
        for (const port of fallbackPorts(readFileSync(p, 'utf8'))) {
          if (!registered.has(port)) offenders.push(`${p} -> :${port}`);
        }
      }
    }
  };
  walk(root);
  return offenders;
}

ok('registry: isolation ports unique and distinct from canonical', (() => {
  const vals = Object.values(ISOLATION_PORTS);
  return new Set(vals).size === vals.length && !vals.includes(PREVIEW_PORT);
})());

const treeOffenders = [...scanTree('tests', true), ...scanTree('scripts', true)];
ok('real tree: every env-BASE fallback port is registered', treeOffenders.length === 0, treeOffenders.slice(0, 5).join('; '));

for (const runner of ['scripts/rooms-qa.mjs', 'scripts/run-journeys.mjs', 'scripts/run-journeys-gated.mjs', 'scripts/phone-pair.mjs', 'scripts/shoot-setup.mjs']) {
  ok(`runner imports ports registry: ${runner}`, readFileSync(runner, 'utf8').includes("from './ports.mjs'"));
}

// mutation proof: an unregistered fallback port in a temp suite is caught.
const tmp = mkdtempSync(join(tmpdir(), 'ports-discipline-'));
writeFileSync(join(tmp, 'rogue.journey.mjs'), "const BASE = process.env.BASE || 'http://127.0.0.1:4999';\n");
ok('fixture: unregistered fallback port flagged', scanTree(tmp).length === 1);
writeFileSync(join(tmp, 'rogue.journey.mjs'), `const BASE = process.env.BASE || 'http://127.0.0.1:${PREVIEW_PORT}';\n`);
ok('fixture: canonical fallback passes', scanTree(tmp).length === 0);

console.log(fails.length === 0 ? `\nPORTS DISCIPLINE PASS (${pass} checks)` : `\nPORTS DISCIPLINE FAIL (${fails.length})`);
process.exit(fails.length === 0 ? 0 : 1);
