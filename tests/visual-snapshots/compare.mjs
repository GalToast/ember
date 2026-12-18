/**
 * Sharp-based pixel comparison for QA2 visual snapshots.
 *
 * Decodes two PNGs to raw RGBA, counts pixels where any channel differs by
 * more than `perChannelTol` (0-255), and reports the share of differing
 * pixels. A frame passes when that share is <= `maxPctDiff` percent.
 *
 * Defaults: per-channel tolerance 30, max 1.0% of pixels differing.
 *
 *   node tests/visual-snapshots/compare.mjs --selftest   # synthetic-buffer check
 */
import sharp from 'sharp';

export const PER_CHANNEL_TOL = Number(process.env.VISUAL_TOL || 30);
export const MAX_PCT_DIFF = Number(process.env.VISUAL_MAX_PCT || 1.0);

/** Decode a PNG buffer to interleaved RGBA bytes. */
export async function pngToRaw(buffer) {
  const { data, info } = await sharp(buffer)
    .raw()
    .ensureAlpha() // guarantee 4 channels even for palette/greyscale PNGs
    .toBuffer({ resolveWithObject: true });
  return {
    data: Buffer.from(data),
    width: info.width,
    height: info.height,
    channels: info.channels,
  };
}

/**
 * Compare two PNG buffers. Returns { pass, diffCount, total, pctDiff, tol, maxPct, reason }.
 * `reason` is set only on a hard mismatch (size/channel); otherwise null.
 */
export async function comparePng(actualBuffer, baselineBuffer, opts = {}) {
  const tol = opts.perChannelTol ?? PER_CHANNEL_TOL;
  const maxPct = opts.maxPctDiff ?? MAX_PCT_DIFF;
  const [a, b] = await Promise.all([pngToRaw(actualBuffer), pngToRaw(baselineBuffer)]);

  if (a.width !== b.width || a.height !== b.height || a.channels !== b.channels) {
    return {
      pass: false, diffCount: null, total: null, pctDiff: null,
      reason: `size mismatch ${a.width}x${a.height}x${a.channels} vs ${b.width}x${b.height}x${b.channels}`,
      tol, maxPct,
    };
  }

  const total = a.width * a.height;
  const la = a.data, lb = b.data;
  let diffCount = 0;
  for (let i = 0; i < la.length; i += 4) {
    if (
      Math.abs(la[i] - lb[i]) > tol ||
      Math.abs(la[i + 1] - lb[i + 1]) > tol ||
      Math.abs(la[i + 2] - lb[i + 2]) > tol ||
      Math.abs(la[i + 3] - lb[i + 3]) > tol
    ) {
      diffCount++;
    }
  }

  const pctDiff = total ? (diffCount / total) * 100 : 0;
  return { pass: pctDiff <= maxPct, diffCount, total, pctDiff, reason: null, tol, maxPct };
}

export function baselinePath(dir, name) {
  return require('node:path').join(dir, `${name}.png`);
}

/* ---------------- self-test: synthetic buffers ---------------- */

async function solidPng(w, h, r, g, b) {
  return sharp({ create: { width: w, height: h, channels: 4, background: { r, g, b, alpha: 255 } } }).png().toBuffer();
}

async function pokePng(buffer, pixels) {
  const { data, info } = await sharp(buffer).raw().ensureAlpha().toBuffer({ resolveWithObject: true });
  for (const { x, y, r, g, b } of pixels) {
    const i = (y * info.width + x) * 4;
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}

(async () => {
  if (!process.argv.includes('--selftest')) return;
  let t = 0, f = 0;
  const chk = (name, cond, detail = '') => {
    if (cond) { t++; console.log(`  ok   ${name}${detail ? ' — ' + detail : ''}`); }
    else { f++; console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`); }
  };

  const red = await solidPng(100, 100, 200, 30, 40);
  const redCopy = await solidPng(100, 100, 200, 30, 40);
  const mostlyRed = await pokePng(red, [{ x: 5, y: 5, r: 0, g: 0, b: 255 }]); // 1 px = 0.01% -> pass
  const halfRed = await pokePng(red, [...Array(2000).keys()].map((k) => ({ x: k % 100, y: Math.floor(k / 100), r: 0, g: 0, b: 255 }))); // 20% -> fail
  const big = await solidPng(200, 100, 200, 30, 40); // size mismatch -> fail

  const same = await comparePng(red, redCopy);
  chk('identical images pass', same.pass && same.pctDiff === 0, `pct=${same.pctDiff}`);
  const onePx = await comparePng(red, mostlyRed);
  chk('0.01% differing pixels passes (<=1%)', onePx.pass && onePx.diffCount === 1, `pct=${onePx.pctDiff} diff=${onePx.diffCount}`);
  const lots = await comparePng(red, halfRed);
  chk('20% differing pixels fails (>1%)', !lots.pass && lots.pctDiff > 1, `pct=${lots.pctDiff}`);
  const size = await comparePng(red, big);
  chk('size mismatch fails with reason', !size.pass && !!size.reason && /size mismatch/.test(size.reason), `reason=${size.reason}`);

  console.log(`\n${f === 0 ? 'COMPARE SELF-TEST PASS' : `${f} COMPARE SELF-TEST CHECK(S) FAILED`} (${t} ok, ${f} fail)`);
  process.exit(f === 0 ? 0 : 1);
})().catch((e) => { console.error('COMPARE SELF-TEST ERROR', e.message); process.exit(2); });
