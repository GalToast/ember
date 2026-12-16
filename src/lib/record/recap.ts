/**
 * Night-record recap — a shareable card rendered from the kept record.
 *
 * HARD RAIL (same as the record book itself): counts and dates only. No
 * scores, no percentages, no comparisons — the recap can never be used to
 * grade a couple. Lines are built pure (unit-journey visible); canvas +
 * share/download are the only DOM touches.
 */
import type { Book } from './book';
import type { State as CounterState } from '../instrument/session-counters';

export type RecapLines = {
  title: string;
  stats: string[];
  kept: { text: string; note?: string }[];
  footer: string;
};

const day = (at: number) =>
  new Date(at).toISOString().slice(0, 10);

export function buildRecapLines(stats: CounterState, book: Book, maxKept = 5): RecapLines {
  const statLines: string[] = [];
  if (stats.nightsStarted > 0) statLines.push(`${stats.nightsStarted} nights started`);
  if (stats.returningSessions > 0) statLines.push(`${stats.returningSessions} times you came back`);
  if (stats.lastCardReached > 0) statLines.push(`${stats.lastCardReached} cards deep, furthest`);
  if (book.length > 0) statLines.push(`${book.length} things kept`);

  const kept = book.slice(-maxKept).map((e) => ({
    text: e.title,
    note: e.note ? e.note.replace(/^\d{4}-\d{2}-\d{2}T[0-9:.]+Z:\s*/, '') : undefined,
  }));

  const footer = book.length > 0
    ? `Counted, never graded · ${day(book[0].at)} → ${day(book[book.length - 1].at)}`
    : 'Counted, never graded.';

  return { title: 'the record', stats: statLines, kept, footer };
}

/** Render the recap lines to a PNG blob (1080×1350 story card). */
export function renderRecapPng(lines: RecapLines): Promise<Blob> {
  const W = 1080, H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('canvas unavailable'));

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#241a14');
  grad.addColorStop(1, '#120d0b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#ff6b3d';
  ctx.fillRect(90, 120, 120, 6);

  ctx.fillStyle = '#f5e9dc';
  ctx.textAlign = 'left';
  ctx.font = '600 34px Georgia, serif';
  ctx.fillText('E M B E R', 90, 200);
  ctx.font = '400 30px Georgia, serif';
  ctx.fillStyle = 'rgba(245,233,220,0.65)';
  ctx.fillText(lines.title, 90, 250);

  let y = 350;
  ctx.font = '700 44px Georgia, serif';
  ctx.fillStyle = '#f5e9dc';
  for (const s of lines.stats) {
    ctx.fillText(s, 90, y);
    y += 68;
  }

  y += 40;
  ctx.font = '400 32px Georgia, serif';
  for (const k of lines.kept) {
    ctx.fillStyle = '#f5e9dc';
    for (const row of wrap(ctx, `• ${k.text}`, W - 180)) { ctx.fillText(row, 90, y); y += 46; }
    if (k.note) {
      ctx.fillStyle = 'rgba(245,233,220,0.6)';
      ctx.font = 'italic 400 28px Georgia, serif';
      for (const row of wrap(ctx, k.note, W - 220)) { ctx.fillText(row, 130, y); y += 40; }
      ctx.font = '400 32px Georgia, serif';
    }
    y += 14;
    if (y > H - 180) break;
  }

  ctx.font = '400 26px Georgia, serif';
  ctx.fillStyle = 'rgba(245,233,220,0.55)';
  ctx.fillText(lines.footer, 90, H - 90);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('render failed'))), 'image/png'));
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width > maxW && cur) { lines.push(cur); cur = w; }
    else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled';

/** Share via the native sheet when files are shareable; else download. A
 *  deliberate cancel (AbortError) is final — never fall through to download. */
export async function shareRecapPng(lines: RecapLines): Promise<ShareOutcome> {
  const blob = await renderRecapPng(lines);
  const file = new File([blob], 'ember-record.png', { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ title: 'Ember — the record', text: lines.footer, files: [file] });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // fall through to download on any other failure
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'ember-record.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
