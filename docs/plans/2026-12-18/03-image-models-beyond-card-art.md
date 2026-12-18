# 03 — Image models beyond card art

_2026-12-18 · branch `work/next-20261218` · scope: image generation for Ember assets other than per-card card-art frames. Planning only; no code or assets changed._

**Labels:** **Verified** = checked in the working tree at HEAD `e731ff5`. **PROPOSAL** = recommendation. **UNKNOWN** = not verified. **Decision (2026-12-18):** D2 = local-GPU pilot, $0 new external spend, one claimed window (existing local assets only, after disk reclaim); 8 PWA-safe covers + 2 backdrops + 1 A Life scene + explicit APK cover/backdrop set; style approver `muse-vm` + plan lane — see [07-decisions.md](07-decisions.md).

## 0. Constraints and what exists today (verified)

| Area | Fact | Evidence |
|---|---|---|
| Product | 18+ couples card + minigame PWA; 1,820 cards across 8 decks | `docs/counts-registry.json` |
| Art lane ruling | PWA/Pages ships zero keeper card art; `@art-manifest` aliases to `art.pwa.ts` (exports `ART = {}`) for web builds and `art.apk.ts` (globs `../../art-local/*.webp`) for `--mode apk`; `assert-no-art.mjs` guards `dist` | `vite.config.ts:8-37`; `src/lib/art.pwa.ts:1-11`; `src/lib/art.apk.ts:1-7`; `scripts/assert-no-art.mjs`; plan 02 |
| Card-art rendering | Art is decorative: "the art carries no meaning the card text does not"; images render `alt="" aria-hidden="true" loading="lazy" decoding="async"` | `src/components/CardArt.svelte:20`, `:144-163` |
| Prompt conventions | Guarded `NEGATIVE` string suppresses text, captions, watermarks, logos, speech bubbles, onomatopoeia, hearts, sigils, marks, x-ray views; missing `art_spec` rows are marked `fallback:true, confidence:'low'`; best-of-2 seeds; `batch<W>_<CARD>_s<seed>_00001_.png` filenames | `scripts/gen-art-prompts.mjs:28`, `:70-89`, `:132` |
| Motion/asset rules | Transform/opacity only; reduced-motion `animation: none`; `aria-hidden` or `role="presentation"`; no external references; no CSS filter; ≤120 KB and ≤400 elements per SVG scene | `docs/art-pipeline.md:28-39` |
| Loading | Grid/stage loading documented; residual CLS risk because the manifest has no intrinsic dimensions yet | `docs/audits/2026-12-18/PERF0-ART-LOADING.md` |
| A Life | 14 ages, 5 stages, 100 events, hidden-ledger tone ("a story you happen to be spending") | `docs/a-life-tone.md`; `src/lib/minigames/life.ts`; plan 05 |
| Roster | 7 registered minigames (cascade, life, blind-draw, signal, hot-cold, trade, stack) + 4 prompt-only entries (hold-thought, compliment-rally, one-thing, anchor); `prompts` arrays at `content/games.json:84,106` | `src/lib/minigames/registry.ts:30-41`; `content/games.json:84,106` |
| Distribution | Manifest icons: `icon.svg` (any), 192/512/1024 PNG (any), 512 PNG (maskable); no screenshots or shortcuts. History export is a plain-text `.txt` download; icons are one inline SVG set on a 24 grid | `public/manifest.webmanifest:15-45`; `src/components/Celebration.svelte:117-132`; `src/components/Icon.svelte:10-19` |
| Image-model integration | None in repo: no provider, model, or generation script in `src/`, `scripts/`, or `docs/` outside plans | `rg -n -i 'openai|stability|replicate|midjourney|dall-e|dalle|flux|image.?gen|image.?model' src scripts docs --glob '!docs/plans/**'` returned no implementation hit |

Two consequences follow. First, any new imagery inherits the lane split: PWA-safe assets ship on the web under D1 (plan 02 option C); APK-only assets stay out of web builds. Second, card-art prompts teach the reusable guardrails (no text, no logos, no real people) but not the style: there is no approved non-card style yet.

## 1. Where image models can help beyond card art (PROPOSAL)

| # | Use | Surface | Lane | Why it helps | Est. count | Effort |
|---|---|---|---|---|---|---|
| 1 | Deck covers | Deck picker tiles / Setup | PWA-safe (mood-only, non-explicit) | Gives each deck identity; replaces plain typographic tiles | 8 | S |
| 2 | Game backdrops | Hub game cards + in-game setup/veil | PWA-safe, low-contrast | Atmosphere behind text; keep opacity low so copy stays readable | 9–10 | S |
| 3 | A Life stage scenes | Stage headers / age transitions | PWA-safe abstract first; APK-only for mature scenes | Marks the 5 stages without illustrating explicit acts | 5–8 | M |
| 4 | Setup / empty states | Welcome, empty room, empty history | PWA-safe | Makes first-run and empty states feel intentional instead of blank | 1–4 | S |
| 5 | Recap / Kept share backdrops | Night recap + Kept share composer | PWA-safe; composed locally with counts/dates only | Turns the plain recap into a shareable card without exposing card text | 3–5 | M |
| 6 | Rooms waiting / lobby | Waiting veil, lobby panels | PWA-safe | Something warm on screen while the second phone joins | 2 | XS |
| 7 | Distribution / social | OG image, manifest screenshots/shortcuts, repo hero | Public, non-explicit | Only where a surface exists; no fake store assets | 3–6 | S |
| 8 | Card backs / deck motifs | Face-down cards, deck section headers | PWA-safe | One motif per deck; cheap reuse of cover art crops | 8 | XS |

Order of value: deck covers and game backdrops first (visible on first launch), then empty states and room waiting, then A Life and recap backdrops, then distribution assets only after plan 06 copy lands. **Non-goal:** replacing per-card art (plan 02) or generating explicit imagery for PWA surfaces.

## 2. Pipeline (PROPOSAL)

1. **`content/image-manifest.json`** — one source of truth per asset: `id`, `class` (cover/backdrop/scene/ui/share), `lane` (`pwa` or `apk`), `surface`, `prompt`, `negativePrompt`, `seed`, `style`, `width`, `height`, `reviewedBy`, `sha256`. Mirrors the discipline of `docs/art-registry.json`.
2. **Generate outside the repo** on the local GPU lane already on the box (Anima/H3/ComfyUI per switchboard receipts; D2 — no downloads, no new external spend) into a staging directory; best-of-2 seeds like the card-art queue; never commit raw generations.
3. **`scripts/image-build.mjs`** — converts staged files to compressed WebP at target sizes, enforces per-class byte caps, rejects missing `reviewedBy`, content-hashes filenames, writes outputs to `public/images/` (PWA-safe) or an APK-only directory under `art-local/` (same lane as `src/lib/art.apk.ts`), and emits two thin modules (`src/lib/images.pwa.ts`, `src/lib/images.apk.ts`) wired through a Vite alias beside `@art-manifest` so the web build cannot import APK-only assets.
4. **Render rule** — `<img width height decoding="async" loading="lazy" alt="...">` with explicit dimensions (fixes the CLS gap noted in PERF0); decorative images use `alt="" aria-hidden="true"`; behind-text backdrops sit under a CSS gradient scrim; a gradient/typographic fallback renders when an asset is missing.
5. **Gates** — `node scripts/assert-no-art.mjs dist` must still pass (card-art lane untouched); add an image-lane check that fails if `dist` contains any APK-only asset or any file above its class cap; run `npm run check` and report added bytes per surface.
6. **Human review** — every asset approved for tone and lane before merge; record the reviewer in the manifest.

## 3. Guardrails

- **No real user data:** never send photos, faces, names, room codes, kept cards, share PNGs, or history to an image model. Share/recap images are composed locally from counts and dates only (plan 06 copy rails; `docs/ux-copy-rules.md`, plan 01).
- **No text in images:** reuse the guarded `NEGATIVE` set from `scripts/gen-art-prompts.mjs:28` (text, caption, watermark, logo, speech bubble, lettering, hearts, sigils, marks…); overlay all copy locally in HTML/CSS so it stays translatable and crisp.
- **No real people / likenesses:** generic, non-identifiable figures or atmosphere only; no celebrity or third-party character likeness.
- **Lane separation:** PWA images must be non-explicit and pass style-approver review (`muse-vm` + plan lane, D2); APK-only images follow board 5864 (explicit heat-10 keeper art is APK-only); `assert-no-art.mjs` still protects the PWA card-art lane.
- **Accessibility:** decorative → `alt="" aria-hidden="true"`; informative → concise alt text; static assets only (no animated WebP/GIF); maintain text contrast over backdrops via scrim.
- **Weight budgets (PROPOSAL):** deck covers ≤ 60 KB each; backdrops ≤ 120 KB each; A Life scenes ≤ 150 KB; no first-paint surface adds more than ~150 KB; measure hub and Setup before and after. Exact PWA cache budget is UNKNOWN.
- **Reproducible and reversible:** prompt/seed/model recorded in the manifest; assets content-hashed and deletable; the app always degrades to the existing typographic/gradient design when an asset is absent.
- **Tone:** 18+ without sanitizing consensual adult content; bold, high-contrast, erotic charge — never pastel or generic-AI; a style bible approved from the pilot (D2) governs palette, texture, and level of figuration.

## 4. Pilot (Phase 1, PROPOSAL)

Smallest proof that the pipeline and lanes work:
1. 8 deck covers (PWA-safe) + 2 game backdrops (hub + Cascade) + 1 A Life stage scene.
2. Run manifest → generate → review → `image-build.mjs` → two manifests → render; visual QA at desktop and mobile, including the missing-asset fallback.
3. Measure added bytes, load/layout shift on hub and Setup, confirm `node scripts/assert-no-art.mjs dist` still passes, and APK build unchanged (no receipt yet).
4. Style approver (`muse-vm` + plan lane) approves the style bible from the pilot before scaling the list.

**Decided (D2, 2026-12-18):** local GPU lane (Anima/H3/ComfyUI), $0 new external spend, one claimed window using existing local assets only, after disk reclaim; PWA art = D1 option C; pilot scope as in §4 plus an explicit high-heat APK cover/backdrop set in the same style family; tone approver `muse-vm` + plan lane; style bold, high-contrast, erotic charge.

## 5. Phasing

- **Phase 0:** apply D1 (PWA split lane) and D2 (pilot scope, style approver); write `docs/ux-copy-rules.md` (plan 01) for alt/copy rails.
- **Phase 1:** manifest + `image-build.mjs` + pilot set (covers, 2 backdrops, 1 A Life scene); size and a11y receipts.
- **Phase 2:** remaining backdrops, empty states, room waiting, A Life scenes, recap/Kept backdrops per approved style.
- **Phase 3:** distribution assets (OG, manifest screenshots/shortcuts, hero) gated on plan 06 copy.

## 6. Risks and non-goals

- **Lane leak:** a PWA image that reads explicit breaks board 5864 → separate manifests, human review, lane gate script.
- **Generic AI look:** tone drift → pilot-approved style bible, limited palette, texture/atmosphere over characters.
- **Weight:** backdrops bloat bundle/cache → per-class caps, lazy loading, measure per surface.
- **Text garbling / localization:** mitigated by no-text rule and local overlays.
- **Non-goals:** replacing per-card art (plan 02), new game modes, video, editing user photos, fake store listings the app does not have (house style per 06), animated GIF/WebP backgrounds.

## 7. UNKNOWNs

- Which image models/tools the team uses today (none found in this worktree; no generation script or provider config).
- Large-screen/TV surface: fullscreen stage mode exists (`App.svelte:303-320,465-480,1071` TV button; `Splash.svelte:15`); an end-to-end living-room cast receipt is still UNKNOWN (D7).
- Exact PWA bundle/cache budget numbers (no receipt read here).
- Locked to D1 option C: yes for bold non-explicit generated covers/backdrops/typographic faces on PWA; explicit keeper frames stay APK-only.

**Links:** `vite.config.ts` · `src/lib/art.ts` · `src/lib/art.apk.ts` · `src/lib/art.pwa.ts` · `src/components/CardArt.svelte` · `src/components/Celebration.svelte` · `src/components/Icon.svelte` · `public/manifest.webmanifest` · `scripts/gen-art-prompts.mjs` · `scripts/seed-art.mjs` · `scripts/assert-no-art.mjs` · `docs/art-registry.json` · `docs/art-pipeline.md` · `docs/a-life-tone.md` · `docs/setup-surface.md` · `docs/audits/2026-12-18/PERF0-ART-LOADING.md` · `docs/audits/2026-12-18/ALIFE-CONTENT-REPORT.md` · `content/image-manifest.json` (to create) · `docs/ux-copy-rules.md` (to create in 01) · plans 01, 02, 05, 06
