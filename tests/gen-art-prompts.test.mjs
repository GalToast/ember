/**
 * gen-art-prompts tests (tenfold P1). Run: node tests/gen-art-prompts.test.mjs
 */
import { sceneFromArtSpec, keywords, buildPrompt, NEGATIVE } from '../scripts/gen-art-prompts.mjs';

let pass = 0;
const fails = [];
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

// scene extraction strips SVG mechanics, keeps the scene clause
const spec = 'SVG viewBox 0 0 200 120: reclining male silhouette static, female hand group wrapped around his cock with transform-origin at the wrist pivot (70,80); @keyframes edge-stroke: 0%/100% translateY(0), 38% translateY(-13 units)';
const scene = sceneFromArtSpec(spec);
ok('scene keeps subject clause', !!scene && scene.includes('reclining male silhouette'));
ok('scene strips @keyframes', !/keyframes/.test(scene ?? ''));
ok('scene strips viewBox header', !/viewBox/.test(scene ?? ''));
ok('scene strips transform-origin', !/transform-origin/.test(scene ?? ''));
ok('null art_spec -> null scene', sceneFromArtSpec(null) === null);
ok('empty art_spec -> null scene', sceneFromArtSpec('') === null);

// keywords: stopwords out, order kept
const kw = keywords('What is the most-played song in your head this week? Sing the chorus, badly, right now.');
ok('keywords filter stopwords', !kw.includes('the') && !kw.includes('your'));
ok('keywords keep content words', kw.includes('song') && kw.includes('head'));

// adult record from art_spec
const adult = buildPrompt({ id: 'extreme-EXA-999', deck: 'extreme', type: 'dare', level: 9, text: 'Hold still.', art_spec: spec, adult: true }, { wave: 3, seed: 9100 });
ok('adult prompt carries scene', adult.prompt.includes('reclining male silhouette'));
ok('adult prompt marked explicit style', /explicit, uncensored/.test(adult.prompt));
ok('adult record not fallback', adult.fallback === false && adult.source === 'art_spec');
ok('seeds best-of-2 pair', adult.seeds.length === 2 && adult.seeds[1] === adult.seeds[0] + 1);
ok('filename follows seed-art input shape', adult.filename === 'batch3_EXA-999_s9100_00001_.png', adult.filename);

// fallback record from null art_spec (spark-style)
const fb = buildPrompt({ id: 'spark-001', deck: 'spark', type: 'ice', level: 1, text: "What's the most-played song in your head this week? Sing the chorus, badly, right now.", art_spec: null, adult: false }, { wave: 1, seed: 9200 });
ok('fallback prompt uses type template', fb.fallback === true && fb.source === 'fallback' && fb.confidence === 'low');
ok('fallback prompt not explicit', !/explicit, uncensored/.test(fb.prompt) && /non-explicit/.test(fb.prompt));
ok('fallback seeds advance', fb.seeds[0] === 9200);

// negative prompt: heat9 guarded set incl. pseudo-text suppressions, verbatim bits
ok('NEGATIVE carries text suppressions', /speech bubble/.test(NEGATIVE) && /comic lettering/.test(NEGATIVE) && /watermark/.test(NEGATIVE));
ok('NEGATIVE carries quality guards', /worst quality/.test(NEGATIVE) && /blurry/.test(NEGATIVE));

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
