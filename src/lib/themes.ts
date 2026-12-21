/**
 * D1 theme record — per-category split/agree COUNTS only.
 *
 * Spec: C:/tmp/design-d1d2-coherence.md (D1, Fred #8033 YES-themes).
 * The load-bearing rule: this module never sees, stores, or returns answer
 * text — only category names and two numbers per category. A compatibility
 * percentage or verdict derived from these counts would break the blueprint
 * rails (§2 exposure-not-compatibility, §7 themes-not-verdicts); surfaces
 * render counted sentences with denominators instead.
 *
 * Scope (Fred line 3, assumed device-only v1): localStorage beside the night
 * record family. Export rides Privacy's ember.* dump automatically; the
 * room store has no copy (store parity waits on the host decision).
 */
import type { CascadeState, Category } from './minigames/cascade.ts';
import { noteStorageWrite } from './storage-health.ts';

/**
 * The six Cascade category ids, mirrored from cascade.ts's CATEGORIES so this
 * eager module does not drag the whole minigame engine into the first-paint
 * chunk (only Cascade screens need it, and they are all lazy screens).
 * Parity is pinned by tests/themes.test.mjs: every category from
 * cascade.ts's CATEGORIES must survive sanitizeNames/recordRun.
 */
const CATEGORIES: Category[] = ['money', 'family', 'time', 'mess', 'play', 'work'];

export const THEMES_KEY = 'ember.themes';

export interface ThemeCounts {
  split: number;
  agreed: number;
}

export type ThemeRecord = Partial<Record<Category, ThemeCounts>>;

const empty = (): ThemeCounts => ({ split: 0, agreed: 0 });

export function sanitizeNames(raw: unknown): ThemeRecord {
  const out: ThemeRecord = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const cat of CATEGORIES) {
    const v = (raw as Record<string, unknown>)[cat] as ThemeCounts | undefined;
    if (v && typeof v.split === 'number' && typeof v.agreed === 'number') {
      out[cat] = { split: Math.max(0, v.split), agreed: Math.max(0, v.agreed) };
    }
  }
  return out;
}

export function loadThemes(): ThemeRecord {
  try {
    const raw = localStorage.getItem(THEMES_KEY);
    return raw ? sanitizeNames(JSON.parse(raw)) : {};
  } catch {
    return {}; // loadThemes graceful degradation: returns empty record on storage failure;
  }
}

export function saveThemes(record: ThemeRecord): void {
  try {
    localStorage.setItem(THEMES_KEY, JSON.stringify(sanitizeNames(record)));
    noteStorageWrite(true);
  } catch {
    noteStorageWrite(false);
  }
}

/** Fold one finished Cascade run into the record (counts only, by construction). */
export function recordRun(record: ThemeRecord, run: Pick<CascadeState, 'split' | 'agreed'>): ThemeRecord {
  const next: ThemeRecord = { ...record };
  for (const cat of CATEGORIES) {
    const s = run.split[cat] ?? 0;
    const a = run.agreed[cat] ?? 0;
    if (s === 0 && a === 0) continue;
    const cur = next[cat] ?? empty();
    next[cat] = { split: cur.split + s, agreed: cur.agreed + a };
  }
  return next;
}

export function recordFinishedRun(run: Pick<CascadeState, 'split' | 'agreed'>): ThemeRecord {
  const next = recordRun(loadThemes(), run);
  saveThemes(next);
  return next;
}

export function clearThemes(): void {
  try {
    localStorage.removeItem(THEMES_KEY);
    noteStorageWrite(true);
  } catch {
    /* nothing to clear — but a failed clear is still a failed write */
    noteStorageWrite(false);
  }
}

/** Counted-sentence lines for surfaces: 'You split 3× and agreed 1× on family (4 moments)'. */
export function themeLines(record: ThemeRecord): string[] {
  const lines: string[] = [];
  for (const cat of CATEGORIES) {
    const v = record[cat];
    if (!v || (v.split === 0 && v.agreed === 0)) continue;
    const total = v.split + v.agreed;
    lines.push(
      v.split > v.agreed
        ? `You split more than you agreed on ${cat} (${v.split} of ${total})`
        : v.agreed > v.split
          ? `You agreed more than you split on ${cat} (${v.agreed} of ${total})`
          : `You split and agreed evenly on ${cat} (${v.split} of ${total})`,
    );
  }
  return lines;
}
