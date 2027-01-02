/**
 * Modal focus-trap action (#17 slice 2, hardened): a real modal, not just a
 * Tab cycler. Inerts everything outside the dialog, moves focus inside,
 * traps Tab and stray focusin, closes on Escape, and on destroy un-inerts
 * and restores focus to the opener — including button/Back closes, which
 * used to leak focus to <body>. Traps stack; only the topmost is live.
 */
type Opts = { close: () => void; restore?: () => void; initial?: string };
type Trap = { node: HTMLElement; opts: Opts; prev: HTMLElement | null };
const stack: Trap[] = [];
const inerted = new Map<Element, boolean>();

const FOCUSABLE = 'button,input,select,textarea,summary,a[href],[tabindex],[contenteditable]';
const focusables = (node: HTMLElement) =>
  [...node.querySelectorAll<HTMLElement>(FOCUSABLE)]
    .filter((el) => !(el as HTMLButtonElement).disabled && el.tabIndex >= 0 && !el.closest('[inert]')
      && getComputedStyle(el).visibility !== 'hidden' && el.getClientRects().length > 0);

function focusFirst(t: Trap, last = false) {
  const items = focusables(t.node);
  const initial = !last && t.opts.initial ? t.node.querySelector<HTMLElement>(t.opts.initial) : null;
  // fix300 #58: an initial target may be a tabindex="-1" heading (AgeGate
  // lands on its title, not the confirm button, so a stray Enter cannot
  // confirm). It is not in the Tab cycle, but it is a legal focus landing.
  const target = (initial && (items.includes(initial) || initial.tabIndex === -1) ? initial : last ? items.at(-1) : items[0]);
  if (target) target.focus();
  else { t.node.tabIndex = -1; t.node.focus(); }
}

/**
 * fix300 #53: some siblings must stay live under a dialog. The dock sheet's
 * tap-outside scrim is a stage sibling of the dock — inerting it made
 * tap-outside dead. Live regions (the card announcer) inerted = announcements
 * silently killed. The SW update toast (body sibling, role=status with
 * buttons) was unclickable. Opt-outs: [data-dialog-exempt] for interactive
 * surfaces that belong to the dialog's own dismissal (scrim, toast), and
 * non-interactive live regions, which carry no focus/click risk.
 */
/** Inert everything outside the topmost dialog; restore prior state first. */
function applyInert() {
  for (const [el, prev] of inerted) (el as HTMLElement).inert = prev;
  inerted.clear();
  let el: Element | null = stack.at(-1)?.node ?? null;
  while (el && el !== document.body && el.parentElement) {
    for (const sib of el.parentElement.children) {
      const staysLive = sib.hasAttribute('data-dialog-exempt')
        || (sib.matches('[aria-live],[role=status],[role=alert]') && !sib.querySelector(FOCUSABLE));
      if (sib !== el && !inerted.has(sib) && !staysLive) {
        inerted.set(sib, (sib as HTMLElement).inert ?? false);
        (sib as HTMLElement).inert = true;
      }
    }
    el = el.parentElement;
  }
}

/**
 * fix300 late siblings: the one-shot walk only sees what is mounted when the
 * dialog action runs. Svelte mounts siblings in template order in the same
 * flush, so a dialog created BEFORE a sibling (the safeword gate precedes the
 * dock nav in the play screen) leaves the sibling live under an open modal
 * forever — no later applyInert ever ran. Svelte can also clobber a node's
 * inert attribute with its own `inert={…}` binding flush AFTER the trap set
 * it (measured: t=3313 trap wins, t=3319 topbar/dock bindings set
 * inert=false again). While any trap is live, observe childList + inert
 * attribute changes and re-apply: newly added siblings get inert'd, exempt
 * surfaces stay exempt, restore-then-rewalk keeps it idempotent. Self-made
 * records always end with managed nodes inert, so the callback cannot loop.
 * The observer is never disconnected; it no-ops when the stack is empty.
 */
let lateSiblingObserver: MutationObserver | null = null;
function watchLateSiblings() {
  if (lateSiblingObserver) return;
  lateSiblingObserver = new MutationObserver((records) => {
    if (!stack.length) return;
    for (const r of records) {
      const clobbered = r.type === 'attributes' && inerted.has(r.target as Element) && !(r.target as HTMLElement).inert;
      if (r.type === 'childList' || clobbered) { applyInert(); return; }
    }
  });
  lateSiblingObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['inert'] });
}

function onKeydown(e: KeyboardEvent) {
  const top = stack.at(-1);
  if (!top) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); top.opts.close(); return; }
  if (e.key !== 'Tab') return;
  const items = focusables(top.node);
  const i = items.indexOf(document.activeElement as HTMLElement);
  if (!items.length || i === -1) { e.preventDefault(); if (items.length) focusFirst(top, e.shiftKey); }
  else if (e.shiftKey && i === 0) { e.preventDefault(); items.at(-1)?.focus(); }
  else if (!e.shiftKey && i === items.length - 1) { e.preventDefault(); items[0].focus(); }
}

function onFocusin(e: FocusEvent) {
  const top = stack.at(-1);
  // Exempt surfaces (scrim, SW toast) stay clickable/readable under a dialog
  // (fix300 #53), but focus still belongs to the modal while it is open.
  if (top && !top.node.contains(e.target as Node)) focusFirst(top);
}

export function dialogFocus(node: HTMLElement, opts: Opts = { close: () => {} }) {
  const trap: Trap = { node, opts, prev: document.activeElement instanceof HTMLElement ? document.activeElement : null };
  if (!stack.length) {
    document.addEventListener('keydown', onKeydown, true);
    document.addEventListener('focusin', onFocusin, true);
  }
  stack.push(trap);
  watchLateSiblings();
  applyInert();
  focusFirst(trap);
  return {
    update(next: Opts) { trap.opts = next; },
    destroy() {
      stack.splice(stack.indexOf(trap), 1);
      if (!stack.length) {
        document.removeEventListener('keydown', onKeydown, true);
        document.removeEventListener('focusin', onFocusin, true);
      }
      applyInert();
      // Restore only if focus was inside this dialog (or lost to body);
      // never steal it from where the close action deliberately put it.
      const active = document.activeElement;
      if (active && active !== document.body && !node.contains(active)) return;
      const beneath = stack.at(-1);
      if (trap.opts.restore) trap.opts.restore();
      else if (trap.prev?.isConnected && (!beneath || beneath.node.contains(trap.prev))) trap.prev.focus();
      else if (beneath) focusFirst(beneath);
    },
  };
}
