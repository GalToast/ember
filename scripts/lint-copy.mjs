#!/usr/bin/env node
/**
 * lint-copy — copy hygiene gate (#35).
 *
 * Scans user-facing prose in content/games.json (intro/warm/prompts[].text) and
 * content/decks/*.json card fields (text, soften, speak). art_spec strings are
 * excluded (they are image-generation prompts, not copy). Rules were each
 * verified to pass the current corpus before enabling; see
 * docs/audits/2026-12-18/C0-COPY-CUSTOM.md.
 *
 * Rules:
 *   1. no-placeholder-markers   TBD / TODO / XXX / lorem ipsum / {brace slots}
 *   2. no-empty-fields          empty or whitespace-only copy
 *   3. no-control-chars         tab / newline / CR / C0 controls
 *   4. whitespace-hygiene       double space or leading/trailing whitespace
 *
 * Exports pure check functions + collectViolations(parsedJson, label) so the
 * unit test and the CLI share one implementation.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const PLACEHOLDER = /\b(TBD|TODO|XXX|lorem ipsum)\b/i;
// Brace template slots ({best line}) shipped verbatim once: copy is rendered
// as-is (closer.ts warmLine), nothing substitutes {..} at runtime.
const BRACE_PLACEHOLDER = /\{[^}]*\}/;
const CONTROL = /[\t\n\r\f\v\u0000-\u001f\u007f-\u009f]/;
const DOUBLE_SPACE = /  /;
const EDGE_WS = /(^\s|\s$)/;

export const RULES = ['no-placeholder-markers', 'no-empty-fields', 'no-control-chars', 'whitespace-hygiene'];

/** Run every rule against one copy string. Returns a violation object or null. */
export function checkCopyString(value) {
  if (typeof value !== 'string') return null;
  if (value.trim() === '') return { rule: 'no-empty-fields', message: 'empty or whitespace-only copy' };
  if (PLACEHOLDER.test(value) || BRACE_PLACEHOLDER.test(value)) return { rule: 'no-placeholder-markers', message: 'placeholder marker in copy' };
  if (CONTROL.test(value)) return { rule: 'no-control-chars', message: 'control character in copy' };
  if (DOUBLE_SPACE.test(value) || EDGE_WS.test(value)) return { rule: 'whitespace-hygiene', message: 'double or edge whitespace in copy' };
  return null;
}

/** Extract copy fields from a parsed games.json / deck json object. */
export function copyFieldsOf(parsed, label) {
  const out = [];
  const push = (field, value) => { if (typeof value === 'string') out.push({ field: `${label}.${field}`, value }); };
  if (Array.isArray(parsed?.games)) {
    parsed.games.forEach((g, i) => {
      push(`games[${i}].intro`, g?.intro);
      push(`games[${i}].warm`, g?.warm);
      (g?.prompts || []).forEach((p, j) => push(`games[${i}].prompts[${j}].text`, p?.text));
    });
  }
  if (Array.isArray(parsed?.cards)) {
    parsed.cards.forEach((c, i) => {
      push(`cards[${i}].text`, c?.text);
      push(`cards[${i}].soften`, c?.soften);
      push(`cards[${i}].speak`, c?.speak);
    });
  }
  return out;
}

export function collectViolations(parsed, label) {
  const violations = [];
  for (const { field, value } of copyFieldsOf(parsed, label)) {
    const v = checkCopyString(value);
    if (v) violations.push({ field, value, ...v });
  }
  return violations;
}

/** Scan the live corpus files. Returns { files, violations }. */
export function lintCorpus(root = ROOT) {
  const files = [path.join(root, 'content/games.json')];
  const decksDir = path.join(root, 'content/decks');
  for (const f of fs.readdirSync(decksDir).filter((n) => n.endsWith('.json')).sort()) files.push(path.join(decksDir, f));
  const violations = [];
  for (const file of files) {
    const rel = path.relative(root, file).replace(/\\/g, '/');
    let parsed;
    try { parsed = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { violations.push({ field: rel, rule: 'parse-error', message: String(e.message || e) }); continue; }
    violations.push(...collectViolations(parsed, rel));
  }
  return { files, violations };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { files, violations } = lintCorpus();
  for (const v of violations.slice(0, 40)) console.error(`${v.field}: ${v.rule} — ${v.message} :: ${JSON.stringify(v.value).slice(0, 120)}`);
  if (violations.length) {
    console.error(`lint-copy: FAIL — ${violations.length} violation(s) across ${files.length} file(s)`);
    process.exit(1);
  }
  console.log(`lint-copy: PASS — ${files.length} files, 0 violations`);
}
