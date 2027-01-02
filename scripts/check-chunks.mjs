#!/usr/bin/env node
/**
 * Chunk-size budget gate (top-25 #13): first paint and the lazy deck payloads
 * have no asserted ceiling, so a new eager import can regress them silently.
 *
 * Budgets (bytes, measured on dist/assets after a production build; the
 * 2026-12-15 build measured index 151,092 / extreme 590,205):
 *   index-*.js        <= 200,000  (entry + shared chunks: first paint)
 *   assets total .js  <= 1,550,000
 *   any single chunk  <= 700,000  (extreme deck JSON is the known big one)
 *
 * Raise a budget only with a commit that says why (in the commit message);
 * the numbers are a regression tripwire, not a target.
 * Run automatically from postbuild; standalone: node scripts/check-chunks.mjs
 * Pass --apk (from postbuild:apk) for the APK variant, whose entry chunk also
 * carries the staged-art manifest (art.apk.ts globs every staged webp).
 */
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = path.join(ROOT, 'dist/assets');

export const BUDGETS = {
  // Ratcheted 2026-12-25 (fix/night-end-rebase-20261225): measured index
  // 201,027B / total CSS 200,564B at c7f8ddc. The night-end fix set's UI
  // (pause End control, opaque phone-wide More sheet + full-width END row,
  // dismissible request banner, landing "Close together") adds ~1.0KB index
  // JS + ~0.6KB CSS over master's 199,988B / 199,966B â€” master sat 12B/34B
  // under the old caps, so any feature lands red. New caps keep the
  // tripwire (â‰ˆ0.5% index / â‰ˆ0.2% CSS headroom).
  // Ratcheted again 2026-12-25 (W1 #473 counts honesty recipe): measured index
  // 202,040B on 595ae24 + the single canonical count primitive + visible recipe
  // (40B over the 202k cap). New cap keeps the tripwire (~0.48% headroom).
  // Ratcheted 2026-12-25 (UX rescue on 749bff7): measured index 203,134B;
  // welcome-back card + 7 icon nav tabs land ~134B over the 203k cap.
  // Ratcheted 2026-12-25 (Dock B IA: 5 destination doors + accessible sub-panels
  // with focus management, ARIA and outside-click/escape dismissal): measured 207,567B.
  // Ratcheted 2026-12-25 (consent P0 device fix: de-emphasize competing resume CTA
  // while saved adult night awaits 18+ consent): measured 208,075B.
  // Ratcheted 2026-12-30 for real modal traps (inert background + focus
  // restore on every dialog/alertdialog): measured 210,672B.
  // Ratcheted 2026-12-30 for P0 consent fixes (strike-out first deal, Browse
  // adult gate, safeword soft/private): measured 211,323B.
  // Ratcheted 2026-12-30 for P0 start/back fixes (start snapshot+revalidate,
  // zero-card gate, APK Back routing): measured 213,069B.
  // Ratcheted 2026-12-30 for privacy/games P0 fixes (recovery import,
  // delete resurrection, Gravity Tower, Tower Pull farm): measured 213,561B.
  // Ratcheted 2026-12-30 restoring the W1 #473 count recipe, Browse heat-edge
  // filter and the #59 Advanced deck-rows disclosure lost in a stale-base
  // merge: measured 215,181B. Merged with finale-share/release-Close fixes:
  // measured 215,533B.
  // Ratcheted 2026-12-30 for card swipe juice (bend/tilt/spring/overshoot,
  // lib/card-juice): measured 217,256B on a6cd6a7, +1,898B over that base.
  // Ratcheted 2026-12-30 for P1 sweep (lazy-chunk retry + tap-to-retry,
  // timer deadline, swipe fly-timer clear): measured 218,198B.
  // Ratcheted 2026-12-30 for seed-boundary tags + night/custom/import
  // sanitizers (consent-truthfulness): measured 222,460B isolated.
  // Ratcheted 2026-12-30 for living card art (parallax lerp + reactive
  // light tracking, Fred): measured 223,295B.
  // Ratcheted 2026-12-30 for 5 polish passes + sound design combined:
  // measured 224,215B index.
  // Ratcheted 2026-12-30 for the merged 100-bug fix (all 8 lanes: engine,
  // room games, UI/a11y, storage, local games): measured 232,137B index.
  // Ratcheted 2026-12-30 for the second 100-bug fix (fix200 lanes A-H merged:
  // consent/privacy/rooms/room-games/local-games/engine-UI/build/content):
  // measured 241,732B index.
  // Ratcheted 2026-12-30 for the third 100-bug fix (fix300 lanes A-H merged:
  // consent/safeword/seed gates, content gates, rooms net + both-seat reset
  // consent, room/local game rebalance, engine lifecycle, storage/privacy,
  // UI/a11y — the eager App/reducer/game/wheel surface grows ~10.6KB):
  // measured 252,293B index.
  // Ratcheted 2026-12-30 merging master 2263545 (pacing climb + All Cards
  // mode + deck-balanced dealing + slider step readout) into fix300:
  // measured 253,843B index.
  // Ratcheted 2026-12-30 merging card-design/juice/bend/flicker/art-guard/
  // gap211-registry onto fix300: measured 255,839B index.
  // Ratcheted 2026-12-31 setup grade fix: measured 257,045B index.
  // Ratcheted 2026-12-31 overflow integration, all 8 lanes: measured 263,555B.
  // Ratcheted 2027-01-03 r27 (The Read flagship minigame: reducer+bank+component registered in the
  // Closer chunk, hub art/tone + roster entry in GamesHub/GAMES): measured index 265,945B
  // (+328B; GAME_IDS + content entry), total JS 1,559,038B (+25,248B lazy Closer chunk) and
  // total CSS 268,751B (+8,782B component styles). Payload unchanged under cap.
  // 2027-01-02 r33 unified merge (craft/close-matte-wax + lane integration): measured index
  // 268,530B (+2,585B vs r27; wax-press filter defs, merged lane code).
  indexBytesMax: 270_000, // was 268,000 (r27 measured 265,945B); r33 merge measured 268,530B, ~0.55% headroom
  // r27 measured 1,559,038B total JS (was 1,533,790B at fd8c8ba); cap keeps ~1% headroom
  totalJsBytesMax: 1_575_000,
  // Ratcheted 2026-12-16 (next-50 #38): measured total JS 1,336,884B +
  // ~16% headroom (was 2.1M â€” a cap so loose it could never fire).
  singleChunkBytesMax: 700_000,
  // CSS ratchet same date: measured 151,306B total CSS + ~32% headroom.
  // First CSS budget â€” CSS previously had no ceiling at all.
  // Ratcheted 2026-12-25 with the index bump (see above): measured 200,564B.
  // Ratcheted again 2026-12-25 (UI material polish): measured 202,559B after the
  // deterministic deck+heat material wash, velvet grain, art-less heat strip and corner
  // fold on play + Browse cards. Tripwire stays ~0.2% above the measured value.
  // Ratcheted 2026-12-25 (UX rescue on 749bff7): measured 204,086B after the
  // resume welcome-back card, 360x780 icon+label nav tabs and opaque card sheet.
/* ratcheted 205k->206k 2026-12-25 post-rebase: night-2 visual wave CSS measured 205,761B
   (dock nav-tabs restyle + glow smudge + age-ring on top of sibling slices' 204,086B).
   Legitimate design growth; first-paint intent preserved. */
  // Ratcheted 2026-12-27 for the probe-verified v12 10/10 card-face port: three heat-specific
  // engraved plates, Fraunces heat weight axis, stamped-wax pips and turned corner; measured 210,067B.
  // Ratcheted 2026-12-27 for analog craft treatment (print grain, brass pips, letterpress heat label): measured 210,714B.
  // Ratcheted 2026-12-27 for the live 10/10 printed-cardstock pass (de-glassmorphism,
  // foil-stamped timer ticket, printed plate mat, embossed ember beads); measured 211,383B.
  // Ratcheted 2026-12-28 for plate enrichment (16 SVGs, asset-side) + wiring-audit fixes F1-F4
  // (felt default stage, ink-first turn indicator, grain 0.025->0.06, foil depth band + deboss):
  // measured 216,236B.
  // Ratcheted 2026-12-28 for the camera notch housing + topbar cutout clearance (felt stays
  // edge-to-edge): measured 218,510B with the notch at its first refined size.
  // Ratcheted 2026-12-30 for setup/games visual audit fixes (contained filled
  // Start CTA, named vibe cue, games scroll fade + meta contrast): measured 220,622B.
  // Ratcheted 2026-12-30 for labeled chrome + art band/pips + no-art plate
  // redesign (7bb0551): measured 223,276B combined.
  // Ratcheted 2026-12-30 for cohesion/chrome-calm/setup-order + juice
  // (press spring/glow on buttons, setup, games): measured 227,050B combined.
  // Ratcheted 2026-12-30 for seed boundary tag chips: measured 228,312B isolated.
  // Ratcheted 2026-12-30 for setup 11/10 (living vibe-reactive hero, premium
  // flourish on thread/slider/deck selector, Fred): measured 230,079B combined.
  // Ratcheted 2026-12-30 for the 360px release-label visually-hidden rule
  // (S23 audit V1 pin restored after labeled-chrome dropped it): measured 230,587B.
  // Ratcheted 2026-12-30 whole-app polish audit (Custom 2x2 tiles/empty plate,
  // Seed 44px chips/panel, Browse card frame, Wheel disc/legend): measured 231,501B.
  // Ratcheted 2026-12-30 for living card art (layered parallax, breathing
  // glow, reactive light, rising motes; heat-scaled): measured 234,073B.
  // Ratcheted 2026-12-30 for living plate (no-art breathe/parallax/light/
  // motes): measured 236,211B CSS, index 223,610B.
  // Ratcheted 2026-12-30 for 5 polish passes (Celebration/Closer,
  // Kept/Recovery, Wheel/Shoot, Private/Warn, minigames) combined:
  // measured 242,824B CSS after token-only Wheel/Shoot.
  // Ratcheted 2026-12-30 for empty-slab polish (Browse deck plate/full-width
  // card, Splash sample face, Custom empty seal, Shoot title/rings) + in-flow
  // undo bar: measured 244,808B CSS.
  // Ratcheted 2026-12-30 for the fix/ember-10to10 + fix100/integration merge
  // (100-bug UI/a11y CSS on top of the polish tree; index measured 232,463B
  // against the 233,000 cap): measured 246,181B CSS.
  // Ratcheted 2026-12-30 for the second 100-bug fix (fix200 lanes A-H):
  // measured 247,264B CSS.
  // Ratcheted 2026-12-30 for the third 100-bug fix (fix300 lanes A-H:
  // reset-propose room UI, inert stage chrome, privacy/seed/shoot a11y):
  // measured 248,214B CSS.
  // Ratcheted 2026-12-30 merging card-design (gilded plate/medallion/
  // cartouche) + juice + bend v2 crease/shadow + flicker composed
  // animations onto fix300: measured 251,863B CSS.
  // Ratcheted 2026-12-31 merging grade-fix lanes: measured 257,297B CSS.
  // Overflow local-games CSS measured 252,588B on its own base.
  // Ratcheted 2027-01-01 r10 card polish r2 (fibre/rag tabletop + stock mottling, wax bead
  // pips, brass bezel close, debossed stamps/tag): measured 262,673B.
  // r28 measured 271,005B (+2,254B The Read iteration: matte back key + display meta,
  // matte chip coin, heat-read scorecard, prize accent, leave guard, ask-why line).
  // Cap keeps ~1.1% headroom; total JS r28 measured 1,564,915B (bank 32+10, new rules).
  // r29 measured 271,275B (felt rule for the remaining screens + r29 matte pass).
  // r30 measured 274,045B (+2,770B: GamesHub raw colours → tokens/color-mix, matte Closer /
  // Browse / SeedSetup, the colour-lint token swaps in 13 files). Cap keeps ~0.7% headroom.
  // 2027-01-02 r33 unified merge (craft/close-matte-wax wave: wax seal exit, letterpress CTA,
  // one-sheet card face, stamped deck plate / heat rails, AgeGate embers): measured 287,752B
  // (+11,707B vs r30). Cap keeps ~1.5% headroom.
  totalCssBytesMax: 292_000, // r27 268,751B; r28 271,005B; r29 271,275B; r30 274,045B; r33 merge 287,752B
  // #93: public/ ships verbatim into dist, but only dist/assets was
  // budgeted — 9.1MB of unreferenced deck-faces-v3b plates rode along
  // invisibly (moved to content/art-source/, preserved, not shipped).
  // Budget the whole public payload: measured 5,274,919B on disk after the
  // move (art 2.45MB + deck-faces 1.35MB + screenshots/icons/hero).
  // Ratcheted 2026-12-31 (overflow): deleted 463,736B unreferenced/duplicate
  // deck-face files; measured 4,816,487B.
  publicBytesMax: 4_900_000,
};

// APK mode (--apk): `vite build --mode apk` maps @art-manifest to art.apk.ts,
// which pulls the staged art manifest into the entry chunk. Measured 2026-12-20
// on master 0d2b2e6 with 900 staged webp: index 287,042B (PWA: 151,092B) and
// total JS 1,466,510B. Headroom follows the PWA ratchet (~12% index, ~16% total
// JS so the manifest does not break the gate when a small feature lands).
// Single-chunk and CSS caps are the same as PWA.
export const APK_BUDGETS = {
  ...BUDGETS,
  /* ratcheted 320k->340k 2026-12-25 post-rebase: index js measured 332,141B (master sibling
     JS slices + night-2 wave ringStyle string). First-paint class preserved (was 329,880B at
     build 12 pre-rebase; +2.3k from wave-2). APK budget had never been re-run on master-era
     code before build 13 â€” this is the first APK gate on the rebased tree, not a regression
     introduced tonight. */
  // Ratcheted 2026-12-30 fix300 S23 build: APK index measured 407,513B /
  // total JS 1,799,418B at 6695ac3 (staged-art manifest at 1,609 frames +
  // fix300/pacing eager growth; PWA index 253,843B). Caps keep ~2% headroom.
  // Ratcheted 2026-12-30 card/juice/bend/flicker/art merges S23 build:
  // APK index measured 417,510B / total JS 1,816,749B at 425af61
  // (staged-art manifest at 1,689 frames). Caps keep ~1% headroom.
  // Ratcheted 2026-12-31 grade-fix + overflow merges S23 build:
  // APK index measured 428,379B / total JS 1,843,251B at d9ca5f5.
  // Ratcheted 2027-01-03 r27: + The Read lazy chunk (~25k); APK index carries +328B (428.7k).
  indexBytesMax: 433_000,
  totalJsBytesMax: 1_890_000,
};

export function measureChunks(dir = ASSETS) {
  if (!existsSync(dir)) return null;
  const cssBytes = readdirSync(dir)
    .filter((f) => f.endsWith('.css'))
    .reduce((n, f) => n + readFileSync(path.join(dir, f)).length, 0);
  const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
  const sizes = files
    .map((f) => ({ file: f, bytes: readFileSync(path.join(dir, f)).length }))
    .sort((a, b) => b.bytes - a.bytes);
  const index = sizes.find((s) => /^index-/.test(s.file));
  const allFiles = readdirSync(dir).map((f) => ({ file: f, bytes: readFileSync(path.join(dir, f)).length }))
    .sort((a, b) => b.bytes - a.bytes);
  return {
    allFiles,
    largestAsset: allFiles[0] ?? null,
    indexBytes: index?.bytes ?? 0,
    totalJsBytes: sizes.reduce((n, s) => n + s.bytes, 0),
    totalCssBytes: cssBytes,
    largest: sizes[0] ?? null,
    files: sizes,
  };
}

/** Total bytes under public/ (ships verbatim) + per-top-entry breakdown. */
export function measurePublic(dir = path.join(ROOT, 'public')) {
  if (!existsSync(dir)) return null;
  let total = 0;
  const byEntry = {};
  const walk = (d, top) => {
    for (const name of readdirSync(d)) {
      const p = path.join(d, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p, top ?? name);
      else { total += st.size; byEntry[top ?? name] = (byEntry[top ?? name] ?? 0) + st.size; }
    }
  };
  walk(dir, null);
  return { totalBytes: total, byEntry };
}

export function checkPublicBudget(measured, budgets = BUDGETS) {
  if (!measured) return ['public/ missing'];
  if (budgets.publicBytesMax != null && measured.totalBytes > budgets.publicBytesMax) {
    const top = Object.entries(measured.byEntry).sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([k, v]) => `${k} ${v}B`).join(', ');
    return [`public payload ${measured.totalBytes}B exceeds budget ${budgets.publicBytesMax}B (largest: ${top}) — unreferenced assets belong in content/, not public/`];
  }
  return [];
}

export function checkBudgets(measured, budgets = BUDGETS) {
  const fails = [];
  if (!measured) return ['dist/assets missing â€” run npm run build first'];
  // #77: an empty/entry-less dist used to pass (0 <= every cap), and a huge
  // non-JS/CSS asset (900KB webp) was invisible to every budget.
  if (Array.isArray(measured.files) && measured.files.length === 0 && !measured.indexBytes) fails.push('dist/assets has no JS chunks — empty or entry-less dist');
  else if (!measured.indexBytes) fails.push('dist/assets has no index-*.js entry chunk');
  const bigAsset = measured.largestAsset ?? measured.largest;
  if (bigAsset && bigAsset.bytes > budgets.singleChunkBytesMax) {
    fails.push(`largest asset ${bigAsset.file} ${bigAsset.bytes}B exceeds budget ${budgets.singleChunkBytesMax}B`);
  }
  if (measured.indexBytes > budgets.indexBytesMax) {
    fails.push(`index chunk ${measured.indexBytes}B exceeds budget ${budgets.indexBytesMax}B (first-paint regression)`);
  }
  if (measured.totalJsBytes > budgets.totalJsBytesMax) {
    fails.push(`total JS ${measured.totalJsBytes}B exceeds budget ${budgets.totalJsBytesMax}B`);
  }
  if (measured.largest && measured.largest.bytes > budgets.singleChunkBytesMax) {
    fails.push(`largest chunk ${measured.largest.file} ${measured.largest.bytes}B exceeds budget ${budgets.singleChunkBytesMax}B`);
  }
  if (budgets.totalCssBytesMax != null && (measured.totalCssBytes ?? 0) > budgets.totalCssBytesMax) {
    fails.push(`total CSS ${measured.totalCssBytes}B exceeds budget ${budgets.totalCssBytesMax}B`);
  }
  return fails;
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const apk = process.argv.includes('--apk');
  const budgets = apk ? APK_BUDGETS : BUDGETS;
  const m = measureChunks();
  const pub = measurePublic();
  const fails = [...checkBudgets(m, budgets), ...checkPublicBudget(pub, budgets)];
  if (pub) console.log(`public payload: ${pub.totalBytes}B (budget ${budgets.publicBytesMax})`);
  if (m) {
    console.log(`chunks${apk ? ' (apk)' : ''}: index ${m.indexBytes}B (budget ${budgets.indexBytesMax}) Â· total JS ${m.totalJsBytes}B (budget ${budgets.totalJsBytesMax}) Â· total CSS ${m.totalCssBytes ?? 0}B (budget ${budgets.totalCssBytesMax}) Â· largest ${m.largest?.file} ${m.largest?.bytes}B (budget ${budgets.singleChunkBytesMax})`);
    for (const s of m.files.slice(0, 3)) console.log(`  ${s.file} ${s.bytes}B`);
  }
  if (fails.length) {
    for (const f of fails) console.error(`FAIL chunk budget â€” ${f}`);
    process.exit(1);
  }
  console.log('chunk budgets OK');
}
