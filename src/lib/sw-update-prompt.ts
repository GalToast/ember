/**
 * The "new version is ready" prompt, kept OUT of the initial bundle: main.ts
 * imports this module lazily, so its DOM-building code does not count against
 * the first-paint chunk budget.
 */
export function showUpdatePrompt(reg: { waiting?: { postMessage: (m: unknown) => void } | null } | null): void {
  if (document.querySelector('[data-testid="sw-update"]')) return;
  const el = document.createElement('div');
  el.className = 'sw-update';
  el.setAttribute('data-testid', 'sw-update');
  el.setAttribute('role', 'status');
  // fix300 #53: a modal dialog's inert sweep must not kill this toast.
  el.setAttribute('data-dialog-exempt', '');
  const text = document.createElement('span');
  text.textContent = 'A new version is ready - reload';
  const reload = document.createElement('button');
  reload.type = 'button';
  reload.setAttribute('data-testid', 'sw-update-reload');
  reload.textContent = 'Reload';
  reload.addEventListener('click', () => {
    reg?.waiting?.postMessage ? reg.waiting.postMessage({ type: 'skipWaiting' }) : undefined;
    location.reload();
  });
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.setAttribute('data-testid', 'sw-update-dismiss');
  dismiss.setAttribute('aria-label', 'Dismiss update notice');
  dismiss.textContent = '✕';
  dismiss.addEventListener('click', () => el.remove());
  el.append(text, reload, dismiss);
  document.body.appendChild(el);
  // Sit ABOVE the bottom nav instead of over it: measure it (the dock wraps to two rows
  // at phone widths), so Reload never covers Prev/Next or the dock's own buttons.
  const nav = document.querySelector('nav');
  el.style.bottom = `${Math.round(nav?.getBoundingClientRect().height ?? 64) + 16}px`;
}

