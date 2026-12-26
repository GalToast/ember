// Qwen4-LOCAL-VISION-SUBAGENT — scores an Ember card-face screenshot 0-10.
// Fred's rule: never read explicit art myself; the local basalt model grades it.
// Usage: node qwen4-card-grader.mjs <png> [label]
// Outputs a JSON grade + top gaps. Re-runnable on any card-face screenshot.
import { readFileSync } from 'node:fs';

const ENDPOINT = 'http://127.0.0.1:8080/v1/chat/completions';
const MODEL = 'qwen4-35b-a3b-maxq32';

// Basalt expert-cache boundary: images must stay small. Downscale via sharp if present,
// else send the pre-prepared jpg. We expect the caller to feed an already-cropped region.
function b64jpg(path) { return readFileSync(path).toString('base64'); }

const RUBRIC = `You are grading the card FACE of a 3D intimate card game ("Ember"). The card face is the rectangular card shown (ignore the surrounding app chrome above/below if visible). Score it 0-10 for visual CRAFT ONLY, using this rubric:

1. OBJECT: does the card read as a crafted physical object (material, edge, fold, weight) rather than a flat dark panel? (0-2)
2. DECK IDENTITY: is the deck's signature clear and intentional (a mark, motif, eyebrow, or body material that says "this is deck X")? (0-2)
3. HEAT: is the heat level legible AND expressive (the card visibly intensifies with heat)? (0-2)
4. COMPOSITION: is every area of the card occupied by intent — no large dead/empty field that reads as unfinished? (0-2)
5. TYPE: does the prompt typography carry hierarchy + tension (weight, italic, contrast) appropriate to the game? (0-2)

Total = sum (max 10). Then list the 2-3 SHARPEST specific gaps that keep it from 10/10, each <=14 words, concrete (name the region + what's wrong). If a region shows a literal "?" placeholder, name it. Do NOT describe or transcribe any explicit imagery — refer to it only as "the art frame" or "the illustration". Be harsh and specific.

Respond ONLY with JSON: {"score": <int 0-10>, "per_item": {"object":n,"identity":n,"heat":n,"composition":n,"type":n}, "gaps": ["...","..."], "one_line": "..."}`;

const imgPath = process.argv[2];
const label = process.argv[3] ?? imgPath;
if (!imgPath) { console.error('usage: node qwen4-card-grader.mjs <png|jpg> [label]'); process.exit(2); }

const r = await fetch(ENDPOINT, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    model: MODEL, temperature: 0.1,
    messages: [{ role: 'user', content: [
      { type: 'text', text: RUBRIC },
      { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${b64jpg(imgPath)}` } },
      { type: 'text', text: `Card face under grade: ${label}. Return the JSON now.` },
    ] }],
  }),
});
const j = await r.json();
if (j.error) { console.error('QWEN4_ERROR', JSON.stringify(j.error)); process.exit(1); }
const raw = j.choices?.[0]?.message?.content ?? '';
// Parse the JSON the model returned (tolerate a code fence or leading prose).
let m = raw.match(/\{[\s\S]*\}/);
let parsed = null;
if (m) { try { parsed = JSON.parse(m[0]); } catch { parsed = null; } }
console.log(JSON.stringify({ label, score: parsed?.score ?? null, per_item: parsed?.per_item ?? null, gaps: parsed?.gaps ?? null, one_line: parsed?.one_line ?? null, raw: parsed ? undefined : raw.slice(0, 600) }, null, 2));
