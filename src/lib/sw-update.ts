/**
 * Service-worker update watcher (50-shittiest 2026-12-14, Tier-1 #6).
 *
 * Returning couples silently stayed on old builds: sw.js calls skipWaiting()
 * and clients.claim(), so a newly deployed worker takes over while the PAGE
 * that is already open keeps running the old bundle — with no signal that a
 * reload would pick up the new version. This module is the pure decision:
 * given a registration + whether a controller already existed, when should
 * the UI say "new version ready — reload"?
 *
 * Deliberately DOM-free (fakes in tests/sw-update.test.mjs): main.ts owns
 * the registration and the banner element.
 * Pure decision helpers live in sw-update-decision.ts.
 */

import { shouldShowUpdatePrompt, isUpdateTransition } from './sw-update-decision.ts';
export { shouldShowUpdatePrompt, isUpdateTransition };

export interface SwWorkerLike {
  state: string;
  addEventListener(type: 'statechange', fn: () => void): void;
}

export interface SwRegistrationLike {
  installing: SwWorkerLike | null;
  waiting: SwWorkerLike | null;
  addEventListener(type: 'updatefound', fn: () => void): void;
}

/**
 * Watch `reg` and call `show` at most once when a NEW worker takes over while
 * this page already had a controller (`hadController`).
 *
 * Transitions that mean "update is live, reload to adopt":
 *  - worker reaches 'activated' (sw.js install calls skipWaiting, so this is
 *    the normal path when a page stays open across a deploy);
 *  - worker reaches 'installed' AND reg.waiting is set (path without skipWaiting).
 * A first-ever install (hadController false) must never show a prompt: there
 * is no older version to move away from.
 */
export function watchServiceWorkerUpdate(
  reg: SwRegistrationLike,
  hadController: boolean,
  show: () => void,
): () => void {
  let shown = false;
  const fire = () => {
    if (shown || !hadController) return;
    shown = true;
    show();
  };
  const watchWorker = (w: SwWorkerLike | null) => {
    if (!w) return;
    w.addEventListener('statechange', () => {
      // 'activated' transition: always prompt if hadController
      if (w.state === 'activated') {
        fire();
        return;
      }
      // 'installed' transition with waiting worker: prompt
      if (w.state === 'installed' && !!reg.waiting) {
        fire();
      }
    });
  };

  // A worker already waiting at registration time (e.g. a previous session
  // installed it but the page was closed before activation).
  if (reg.waiting) fire();
  watchWorker(reg.installing);
  reg.addEventListener('updatefound', () => watchWorker(reg.installing));
  return () => {
    shown = true;
  };
}