/**
 * Pure decision logic for "new version ready" prompts.
 * DOM-free: takes registration shape and controller flag, returns boolean.
 * Extracted from watchServiceWorkerUpdate so it can be unit-tested without a browser.
 *
 * Returns true when the UI should show "A new version is ready - reload".
 * Never returns true on a first-ever install (hadController === false).
 */
export function shouldShowUpdatePrompt(
  reg: { installing: any; waiting: any; addEventListener: any; removeEventListener: any },
  hadController: boolean,
): boolean {
  // First-ever install: no older version to move away from
  if (!hadController) return false;

  const waiting = reg.waiting;
  if (!waiting) return false;

  // A worker is already waiting at registration time (previous session installed,
  // page was closed before activation). Show the prompt.
  if (waiting.state === 'installed') return true;

  // If there's an installing worker, the watcher will track its statechange.
  // The decision boundary is: installed + waiting = show.
  return false;
}

/**
 * Checks if a worker state transition means "update is live, reload to adopt".
 * Used by the watcher to decide when to fire the prompt.
 *
 * Transitions that mean "update is live, reload to adopt":
 *  - worker reaches 'activated' (sw.js install calls skipWaiting, so this is
 *    the normal path when a page stays open across a deploy);
 *  - worker reaches 'installed' AND reg.waiting is set (path without skipWaiting).
 * A first-ever install (hadController false) must never show: no older version to move away from.
 *
 * Note: this function evaluates a single state transition snapshot,
 * not an ongoing watcher. The watcher's watchWorker handles the event binding.
 */
export function isUpdateTransition(workerState: string, regWaiting: any, hadController: boolean): boolean {
  if (!hadController) return false;
  if (workerState === 'activated') return true;
  if (workerState === 'installed' && !!regWaiting) return true;
  return false;
}