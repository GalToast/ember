#!/usr/bin/env node
/**
 * gen-art-prompts.mjs — draft render prompts for staging waves (tenfold P1).
 *
 * Throughput problem (2026-12-16): art staging is prompt-writing-bound, not
 * GPU-bound. Queues exist for every deck (C:/tmp/staging-queues/*.jsonl,
 * support-generated); this turns queue rows / deck cards into render-ready
 * DRAFT records following the heat9-pack conventions exactly:
 *   - NEGATIVE guarded set verbatim from heat9-pack (incl. text/speech-bubble
 *     suppressions learned from the pseudo-text incident)
 *   - seeds: best-of-2 per Fred 5955 (s<seed>, sibling s<seed+1>)
 *   - filenames: batch<W>_<CARD>_s<seed>_00001_.png (seed-art.mjs input shape)
 *
 * HONESTY CONTRACT: outputs are DRAFTS for GPU-lane polish, not handmade
 * heat9-grade prompts. art_spec rows extract the scene clause (SVG mechanics
 * stripped); null art_spec rows use a type-template fallback and are marked
 * fallback:true + confidence:'low' so nothing masquerades as curated.
 *
 * Usage:
 *   node scripts/gen-art-prompts.mjs --deck extreme --limit 100 --out /c/tmp/art-prompts-wave1.jsonl
 *   node scripts/gen-art-prompts.mjs --queue /c/tmp/staging-queues/staging-queue-spark.jsonl --limit 20 --out -
 * Options: --wave N (filename batch number, default 1) --seed-start N (default 9100)
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const NEGATIVE = 'worst quality, low quality, score_1, score_2, score_3, blurry, jpeg artifacts, sepia, speech bubble, speech bubbles, text, caption, watermark, logo, glowing eyes, onomatopoeia, sound effect, sound effects, sfx, sfx text, comic lettering, manga lettering, floating text, moan text, hearts, heart symbols, glowing body sigil, glowing marks on skin, luminous body markings, glowing tattoo symbols, sparkles, squiggle marks, motion lines, x-ray view, cross-section inset, internal view diagram';

/** Strip SVG/animation mechanics from an art_spec, keeping the scene clause. */
export function sceneFromArtSpec(spec) {
  if (!spec || typeof spec !== 'string') return null;
  let s = spec;
  const colon = s.indexOf(':');
  if (/^\s*SVG\b/i.test(s) && colon > 0) s = s.slice(colon + 1);
  // Scene clause ends at the first ';' — what follows is animation mechanics
  // (@keyframes/durations/easings), which read as debris in a raster prompt.
  const semi = s.indexOf(';');
  if (semi > 0) s = s.slice(0, semi);
  s = s
    .replace(/@keyframes[^;]*/gi, '')
    .replace(/\bviewBox\b[^;,]*/gi, '')
    .replace(/\([^)]*\d[^)]*\)/g, '')
    .replace(/\btransform-origin\b[^;,]*/gi, '')
    .replace(/,\s*\d+\)/g, '')
    .replace(/\(\s*,/g, '(')
    // SVG/animation mechanics INSIDE the scene clause (wave-2 measured:
    // 'SVG path depleting via stroke-dashoffset', 'band rect across the
    // eyes') — raster prompts must not carry vector-render vocabulary.
    .replace(/\bSVG\s+path\b[^;,)]*/gi, '')
    .replace(/\(\s*SVG\b[^)]*\)/gi, '')
    .replace(/\bstroke-dashoffset\b[^;,)]*/gi, '')
    .replace(/\b\w+\s+rect\s+across\b[^;,)]*/gi, '')
    .replace(/\bvia\s+(translate|rotate|scale)[^;,)]*/gi, '')
    .replace(/\btranslate[XY]?\s*±?[\d.]+\s*units\b[^;,)]*/gi, '')
    .replace(/\bat\s+pivot\b/gi, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\s+,/g, ',')
    .replace(/,\s*,/g, ',')
    .replace(/\s+/g, ' ')
    .replace(/[;,]\s*$/, '')
    .trim();
  return s || null;
}

const FALLBACK_SCENE = {
  ice: 'a playful lounge moment between a couple',
  dare: 'a candid mid-action moment between a couple',
  truth: 'a close, intimate conversation moment between a couple',
  challenge: 'a playful contest moment between a couple',
  topic: 'a cozy conversation scene between a couple',
};
const STOP = new Set('the a an and or to of in on with her his she he they them their you your yours it its is are was were be been at by for from as but not no do does did have has had will would can could should this that these those i me my we our us him when while until then than too very just only if so such'.split(' '));

export function keywords(text, n = 8) {
  if (!text) return [];
  return text.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)).slice(0, n);
}

/**
 * Art filename id for a card. ONLY extreme deck ids carry a deck prefix the
 * art corpus drops (extreme-EXA-001 -> EXA-001); every other deck's card id
 * IS its art id (spark-001, inferno-001). Slicing at the first dash turned
 * spark-001/closer-001/slowburn-001 into the same bare "001" filename code,
 * and slicing the deck prefix off for the staged filter compared "001"
 * against a registry of full ids — so staged cards were never filtered.
 */
export function artIdForCard(card) {
  const id = typeof card === 'string' ? card : card?.id;
  if (typeof id !== 'string') return null;
  const extreme = id.match(/^extreme-([A-Z]{3}-\d{3})$/);
  return extreme ? extreme[1] : id;
}

/** Cards with no staged keeper in the registry set (full art ids). */
export function unstagedCards(cards, stagedIds) {
  const staged = stagedIds instanceof Set ? stagedIds : new Set(stagedIds ?? []);
  return cards.filter((c) => !staged.has(artIdForCard(c)) && !staged.has(c.id));
}

export function buildPrompt(card, { wave = 1, seed = 9100 } = {}) {
  const adult = card.adult === true;
  const scene = sceneFromArtSpec(card.art_spec);
  const fallback = !scene;
  const kw = keywords(card.text);
  const subject = scene ?? `${FALLBACK_SCENE[card.type] ?? 'a moment between a couple'}${kw.length ? ` — ${kw.join(', ')}` : ''}`;
  const style = adult
    ? 'masterpiece, best quality, explicit, uncensored, hetero, exactly two people in frame, candle-gold light, warm rim light against a dark plum background'
    : 'tasteful, warm, non-explicit, a couple in frame, soft evening light';
  const code = artIdForCard(card);
  return {
    cardId: card.id,
    deck: card.deck,
    type: card.type,
    level: card.level,
    prompt: `${subject} — ${style}`,
    negativePrompt: NEGATIVE,
    seeds: [seed, seed + 1],
    filename: `batch${wave}_${code}_s${seed}_00001_.png`,
    source: fallback ? 'fallback' : 'art_spec',
    fallback,
    confidence: fallback ? 'low' : 'draft',
  };
}

const isMain = (() => {
  try { return import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href; } catch { return false; }
})();

if (isMain) {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const argOf = (flag, dflt) => {
    const i = process.argv.indexOf(flag);
    return i === -1 ? dflt : process.argv[i + 1];
  };
  const limit = Number(argOf('--limit', '100')) || 100;
  const wave = Number(argOf('--wave', '1')) || 1;
  let seed = Number(argOf('--seed-start', '9100')) || 9100;
  const out = argOf('--out', '-');
  let rows = [];
  const queuePath = argOf('--queue', null);
  const deckName = argOf('--deck', null);
  const regPath = path.join(ROOT, 'docs/art-registry.json');
  const stagedCodes = existsSync(regPath) ? new Set(JSON.parse(readFileSync(regPath, 'utf8')).staged ?? []) : new Set();
  if (queuePath) {
    rows = unstagedCards(
      readFileSync(queuePath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)),
      stagedCodes,
    );
  } else if (deckName) {
    const deck = JSON.parse(readFileSync(path.join(ROOT, 'content/decks', `${deckName}.json`), 'utf8'));
    const adult = deckName === 'slowburn' || deckName === 'afterdark' || deckName === 'curious' || deckName === 'inferno' || deckName === 'extreme' || deckName === 'mindfuck';
    rows = unstagedCards(deck.cards, stagedCodes)
      .map((c) => ({ ...c, deck: deckName, adult }));
  } else {
    console.error('usage: --deck <name> | --queue <jsonl> [--limit N] [--wave W] [--seed-start N] --out <file|->');
    process.exit(2);
  }
  const adultByDeck = { slowburn: true, afterdark: true, curious: true, inferno: true, extreme: true, mindfuck: true };
  const records = rows.slice(0, limit).map((c) => {
    const rec = buildPrompt({ ...c, adult: c.adult ?? adultByDeck[c.deck] ?? false }, { wave, seed });
    seed += 2;
    return rec;
  });
  const seenFilenames = new Set();
  for (const r of records) {
    if (seenFilenames.has(r.filename)) {
      console.error(`gen-art-prompts: duplicate filename ${r.filename} — refusing to emit a colliding pack`);
      process.exit(1);
    }
    seenFilenames.add(r.filename);
  }
  const text = records.map((r) => JSON.stringify(r)).join('\n') + '\n';
  if (out === '-') process.stdout.write(text);
  else writeFileSync(out, text);
  console.error(`gen-art-prompts: ${records.length} drafts (${records.filter((r) => r.fallback).length} fallback) -> ${out}`);
}
