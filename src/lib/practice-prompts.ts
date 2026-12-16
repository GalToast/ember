/**
 * Partner-left practice prompts (solo spec §3) — the async inversion:
 * a partner plants a prompt (consented, expiring), the solo player draws it
 * in a Practice Tower session bound 1:1 to a repair-skill drill.
 *
 * Fail-closed discipline (spec §3.2): a prompt without explicit partner
 * opt-in is never stored or drawn. storage is counts-adjacent only in the
 * sense that text lives in the prompt itself — the partner WROTE it for the
 * solo player; nothing the solo player answers is stored here.
 */

export const SKILL_IDS = [
  'name-the-tension',
  'ask-for-a-steadying-hand',
  'tolerate-partners-pace',
  'admit-your-move-shook',
  'collapse-without-blame',
  'rebuild-turn-by-turn',
  'end-warm-after-collapse',
] as const;

export type SkillId = (typeof SKILL_IDS)[number];

export interface PracticePrompt {
  id: string;
  from: 'partner';
  skill: SkillId;
  text: string;
  at: number;
  expiresAt: number;
  /** placements the drill needs (heat-ceiling validation, spec §3.4) */
  needsPlacements: number;
  consent: { from: 'partner'; optedIn: true };
}

export const PROMPT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const PROMPT_TEXT_MAX = 280;
export const PROMPTS_KEY = 'ember.practice.v1';

export type CreateResult =
  | { ok: true; prompt: PracticePrompt }
  | { ok: false; reason: 'no-consent' | 'bad-skill' | 'empty-text' | 'text-too-long' | 'over-ceiling' };

export function createPrompt(
  input: {
    id: string;
    skill: string;
    text: string;
    needsPlacements?: number;
    consent?: { from: string; optedIn?: boolean } | null;
    expiresAt?: number;
  },
  opts: { now?: number; ceiling?: number } = {},
): CreateResult {
  const now = opts.now ?? Date.now();
  if (!input.consent || input.consent.from !== 'partner' || input.consent.optedIn !== true) {
    return { ok: false, reason: 'no-consent' };
  }
  if (!(SKILL_IDS as readonly string[]).includes(input.skill)) {
    return { ok: false, reason: 'bad-skill' };
  }
  const text = input.text.trim();
  if (!text) return { ok: false, reason: 'empty-text' };
  if (text.length > PROMPT_TEXT_MAX) return { ok: false, reason: 'text-too-long' };
  const needsPlacements = Math.max(0, Math.floor(input.needsPlacements ?? 0));
  const ceiling = opts.ceiling ?? Number.POSITIVE_INFINITY;
  if (needsPlacements > ceiling) return { ok: false, reason: 'over-ceiling' };
  return {
    ok: true,
    prompt: {
      id: input.id,
      from: 'partner',
      skill: input.skill as SkillId,
      text,
      at: now,
      expiresAt: input.expiresAt ?? now + PROMPT_TTL_MS,
      needsPlacements,
      consent: { from: 'partner', optedIn: true },
    },
  };
}

function isPrompt(x: unknown): x is PracticePrompt {
  if (!x || typeof x !== 'object') return false;
  const p = x as Record<string, unknown>;
  const c = p.consent as { from?: unknown; optedIn?: unknown } | null;
  return (
    typeof p.id === 'string' &&
    p.from === 'partner' &&
    typeof p.skill === 'string' &&
    (SKILL_IDS as readonly string[]).includes(p.skill) &&
    typeof p.text === 'string' && p.text.trim().length > 0 && p.text.length <= PROMPT_TEXT_MAX &&
    typeof p.at === 'number' && Number.isFinite(p.at) &&
    typeof p.expiresAt === 'number' && Number.isFinite(p.expiresAt) &&
    typeof p.needsPlacements === 'number' &&
    !!c && c.from === 'partner' && c.optedIn === true
  );
}

/** Parse; corrupt or consent-less entries are dropped (fail closed). */
export function parsePrompts(raw: string | null): PracticePrompt[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as { version?: number; prompts?: unknown };
    if (parsed.version !== 1 || !Array.isArray(parsed.prompts)) return [];
    return parsed.prompts.filter(isPrompt);
  } catch {
    return [];
  }
}

export function serializePrompts(prompts: PracticePrompt[]): string {
  return JSON.stringify({ version: 1, prompts });
}

/** Drawable = unexpired at `now` (spec §3.3), oldest first. */
export function drawablePrompts(prompts: PracticePrompt[], now: number = Date.now()): PracticePrompt[] {
  return prompts.filter((p) => p.expiresAt > now).sort((a, b) => a.at - b.at);
}

/** Drop expired prompts (purge on write paths). */
export function pruneExpired(prompts: PracticePrompt[], now: number = Date.now()): PracticePrompt[] {
  return prompts.filter((p) => p.expiresAt > now);
}

// ---- thin storage glue (guarded; pure functions above are the contract) ----

export function loadPromptsFromStorage(): PracticePrompt[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    return parsePrompts(localStorage.getItem(PROMPTS_KEY));
  } catch {
    return [];
  }
}

export function savePromptsToStorage(prompts: PracticePrompt[]): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(PROMPTS_KEY, serializePrompts(prompts));
    return true;
  } catch {
    return false;
  }
}
